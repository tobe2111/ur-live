/**
 * 🧹 **가짜 정산 없애기** — 대표의 시험 매장 둘(14 홍대돈까스 · 26 달빛한스푼)에 쌓인 "받을 돈"을 0 으로 (2026-12-14).
 *
 * 결재 `docs/decisions/2026-12-14-void-test-store-settlements.md` — 대표 *"정산 건은 다 가짜야 없애줘. 달빛한스푼, 홍대돈까스 모두."*
 *
 * ## 왜 가짜인가 (실측 근거)
 * - 매장 14 = 대표가 운영자인 가상 매장(`docs/VERIFICATION_DAY.md`: "실매출 영향 0"). 지급 대기 15,200원은
 *   대표의 10-12 시험 주문(89~92)에서 생겼다. 매장 26 의 매출도 대표 자기 거래다(`2026-11-16-operator-recruited-stores-direct.md`).
 *
 * ## 어떻게 (지우지 않는다)
 * - 원장은 지우지 않고 **장부 조정**(`postLedgerAdjustment`, `seller:N → platform:escrow`)으로 반대 줄을 적는다.
 *   `payouts/:id/cancel` 만 하면 취소분이 다음 `payouts-generate` 때 되살아나므로 그것만으로는 안 된다.
 * - 지급 대기(pending) 행은 같은 조정으로 0 까지 줄인 뒤 `cancelled` 로 닫는다.
 * - 매장·상품·주문·이용권 등 다른 데이터는 **건드리지 않는다.**
 *
 * ## 안전장치
 * - 매장 이름이 기대와 다르면(번호가 다른 가게면) 아무것도 안 한다.
 * - 승인(approved)·송금(sent)된 지급 행이 있으면 그 매장은 **건드리지 않고 보고만** 한다 — 돈이 이미 움직였을 수 있다.
 * - 멱등: 조정 키가 고정(`void-test-store{N}-…`)이라 두 번째 실행부터는 아무것도 안 한다. 나중에 이 매장에 진짜
 *   매출이 생겨도 이 파일이 다시 0 으로 만들지 않는다.
 */
import type { D1Database } from '@cloudflare/workers-types'
import { postLedgerAdjustment, ADJUSTMENT_MAX } from '../../utils/ledger-correction'
import { getLedgerReceivable } from '../../utils/ledger'

export const TEST_STORES: ReadonlyArray<{ id: number; name: string }> = [
  { id: 14, name: '홍대돈까스' },
  { id: 26, name: '달빛한스푼' },
]

/** 비교용 — 글자·숫자만 남긴다(한글 포함). */
export const normName = (v: unknown): string => String(v ?? '').replace(/[^\p{L}\p{N}]/gu, '')

const REASON = '대표 시험 매장의 가짜 정산 없애기 (2026-12-14 대표 지시)'

export interface VoidResult {
  store: number
  status: 'done' | 'nothing' | 'skipped'
  voided: number
  note?: string
}

export async function voidTestStoreSettlements(DB: D1Database): Promise<VoidResult[]> {
  const out: VoidResult[] = []
  for (const s of TEST_STORES) {
    // 이름은 `name` 또는 `business_name` 어느 쪽에든 있을 수 있고, 운영 메일엔 '홍대(돈까스)' 처럼 괄호가 섞여 나온다
    //   → 공백·괄호·기호를 뺀 글자끼리 비교한다.
    const seller = await DB.prepare('SELECT name, business_name FROM sellers WHERE id = ?').bind(s.id)
      .first<{ name: string | null; business_name: string | null }>()
    const want = normName(s.name)
    if (!seller || ![seller.name, seller.business_name].some((n) => normName(n).includes(want))) {
      out.push({ store: s.id, status: 'skipped', voided: 0, note: `매장 이름이 '${s.name}' 가 아님` })
      continue
    }
    const rows = (await DB.prepare(
      `SELECT id, amount, status FROM payouts
        WHERE payee_type IN ('seller','store_owner') AND payee_id = ? AND status IN ('pending','approved','sent')`,
    ).bind(String(s.id)).all<{ id: number; amount: number; status: string }>()).results || []
    if (rows.some((r) => r.status !== 'pending')) {
      out.push({ store: s.id, status: 'skipped', voided: 0, note: '승인·송금된 지급 행이 있어 사람이 봐야 함' })
      continue
    }
    // 한 번만: 이 매장의 조정 줄이 이미 있으면 끝난 것 — 뒤에 생긴 지급 대기는 건드리지 않는다.
    const key = `void-test-store${s.id}-all`
    const done = await DB.prepare(`SELECT id FROM ledger_entries WHERE reference_id = ? AND event_type = 'admin_adjustment'`)
      .bind(`adj:${key}`).first<{ id: number }>()
    if (done) { out.push({ store: s.id, status: 'nothing', voided: 0 }); continue }
    // ① 지급 대기 행을 먼저 취소로 닫는다. (payouts.amount 는 CHECK amount > 0 이라 0 까지 줄일 수 없다 —
    //    2026-12-14 첫 배포가 그 제약에 걸려 아무것도 바꾸지 못했다.) 취소만 하면 다음 생성 때 되살아나므로 ② 가 필요하다.
    for (const p of rows) {
      await DB.prepare(
        `UPDATE payouts SET status = 'cancelled', admin_memo = TRIM(COALESCE(admin_memo, '') || ' [가짜 정산 없앰 2026-12-14]')
          WHERE id = ? AND status = 'pending'`,
      ).bind(p.id).run()
    }
    // ② 원장 순액을 0 으로 — 반대 방향 한 줄. 이게 실패하면 다음 실행(배포·매일)이 다시 시도한다(키가 아직 없으므로).
    let voided = 0
    let problem: string | undefined
    const rest = await getLedgerReceivable(DB, `seller:${s.id}`)
    if (rest > ADJUSTMENT_MAX) problem = '남은 금액이 너무 큼'
    else if (rest > 0) {
      const r = await postLedgerAdjustment(DB, {
        debitAccount: `seller:${s.id}`, creditAccount: 'platform:escrow', amount: rest,
        reason: REASON, key, adminId: null,
      })
      if (!r.ok) problem = r.error
      else if (!r.duplicate) voided = rest
    }
    out.push({ store: s.id, status: problem ? 'skipped' : voided > 0 ? 'done' : 'nothing', voided, note: problem })
  }
  return out
}
