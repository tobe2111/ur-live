/**
 * 🏦 은행 일괄이체에 실을 정산 건 고르기 — 어드민 "이체 파일 받기"(`/admin/payouts/transfer-csv`)와
 *   정산일 아침 준비 알림(`cron/payout-transfer-ready.ts`)이 **같은 판정**을 쓰도록 한 곳으로 뺐다(2026-12-05).
 *   두 곳이 따로 고르면 "알림엔 10건이라더니 파일엔 8건" 이 된다.
 *
 * 규칙(라우트에 있던 그대로): 계좌 3종(은행·번호·예금주)이 다 있어야 하고(없으면 지금 계좌로 채워 본 뒤),
 *   계좌 미재확인·옛 계좌 스냅샷(`checkPayeeAccountCurrent`)과 받을 돈을 넘는 건(`checkPayoutWithinReceivable`)은 싣지 않는다.
 */
import { isTransferable, checkPayeeAccountCurrent, checkPayoutWithinReceivable, fillMissingPayoutAccount, type PayoutRow } from './payout-sent'

export interface TransferBatch {
  /** 파일에 싣는 건 */
  rows: PayoutRow[]
  /** 그 합계(원) */
  total: number
  /** 같은 상태의 전체 건수 */
  allCount: number
  /** 계좌 3종이 비어 못 싣는 건 */
  missingAccount: Array<{ id: number; amount: number }>
  /** 계좌 재확인 필요 · 받을 돈 초과로 막힌 건 — 사람이 볼 이유와 함께 */
  blocked: Array<{ id: number; amount: number; error: string }>
}

export async function buildTransferBatch(DB: D1Database, status: 'approved' | 'pending'): Promise<TransferBatch> {
  const { results } = await DB.prepare(
    `SELECT id, status, payee_type, payee_id, amount, bank_name, account_number, account_holder,
            period_start, period_end, kind
       FROM payouts WHERE status = ? ORDER BY id ASC LIMIT 1000`,
  ).bind(status).all<PayoutRow>().catch(() => ({ results: [] as PayoutRow[] }))
  const all = results || []
  for (const r of all) await fillMissingPayoutAccount(DB, r) // 🏦 계좌 없이 만들어진 건 — 지금 계좌로 채운 뒤 싣는다
  const rows: PayoutRow[] = []
  const missingAccount: TransferBatch['missingAccount'] = []
  const blocked: TransferBatch['blocked'] = []
  for (const r of all) {
    if (!isTransferable(r)) { missingAccount.push({ id: r.id, amount: Number(r.amount) || 0 }); continue }
    const acct = await checkPayeeAccountCurrent(DB, r)
    if (!acct.ok) { blocked.push({ id: r.id, amount: Number(r.amount) || 0, error: acct.error }); continue }
    const within = await checkPayoutWithinReceivable(DB, r)
    if (!within.ok) { blocked.push({ id: r.id, amount: Number(r.amount) || 0, error: within.error }); continue }
    rows.push(r)
  }
  return { rows, total: rows.reduce((s, r) => s + (Number(r.amount) || 0), 0), allCount: all.length, missingAccount, blocked }
}
