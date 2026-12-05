/**
 * 🏦 정산일 아침 "이체 준비" 알림 (2026-12-05 대표 *"2번 자동화도 해줘"* — 결재 `2026-11-25-direct-payout-after-dec17` 자동화 범위
 *   "은행 일괄이체 파일: 정산일에 자동 생성 + 대표에게 알림").
 *
 * 매장 정산일(`shared/store-payout-day.ts` — 지금 목요일) 한국시간 아침 8시에, 은행에 올릴 이체 건을 **파일과 같은 규칙**
 * (`buildTransferBatch`)으로 골라 건수·합계·막힌 건을 대표에게 보낸다(어드민 벨 + 디스코드 + `ops_digest_email`).
 * 대표가 할 일은 링크를 눌러 [이체 파일 받기] → 은행에 올리고 승인 → [일괄 송금완료] 셋이다.
 *
 * ⚠️ 이 작업은 **돈을 움직이지 않는다** — 승인·송금·장부를 바꾸지 않고 읽기만 한다(그래서 몇 번 돌아도 무해하다).
 *   은행 이체 자체는 은행 이체 API 계약 전까지 사람이 한다(지급대행 미사용 — 2026-11-25 결재).
 * ⚠️ 계좌번호는 알림에 싣지 않는다 — 이메일·디스코드는 우리 밖으로 나가는 통로다. 파일은 어드민 로그인 뒤에만 받는다.
 */
import type { Env } from '../types/env'
import { buildTransferBatch } from '../utils/payout-transfer-batch'
import { SETTLE_DAYS_AFTER_WEEK_SUNDAY } from '../../shared/store-payout-day'

/** 이 작업이 도는 UTC 요일·시 — 정산일 한국시간 08:05 = 그 전날 UTC 23:05. 정산 요일 상수에서 뽑는다. */
export function transferReadySlot(): { dow: number; hour: number; minute: number } {
  const payDowKst = SETTLE_DAYS_AFTER_WEEK_SUNDAY % 7 // 일=0 — 4 = 목요일
  return { dow: (payDowKst + 6) % 7, hour: 23, minute: 5 }
}

export interface TransferReadyReport { approved: number; total: number; blocked: number; missing: number; pending: number; title: string; body: string }

export async function buildTransferReadyReport(DB: D1Database): Promise<TransferReadyReport> {
  const batch = await buildTransferBatch(DB, 'approved')
  const pendingRow = await DB.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(amount), 0) AS s FROM payouts WHERE status = 'pending'")
    .first<{ n: number; s: number }>().catch(() => null)
  const pending = Number(pendingRow?.n) || 0
  const won = (n: number) => `${n.toLocaleString('ko-KR')}원`
  const lines: string[] = []
  if (batch.rows.length > 0) {
    lines.push(`이체할 것: ${batch.rows.length}건 · 합계 ${won(batch.total)}`)
    lines.push('할 일: 정산 화면 → [이체 파일 받기] → 은행 대량이체에 올리고 승인 → [일괄 송금완료]')
  } else {
    lines.push('오늘 은행에 보낼 이체 건이 없어요.')
  }
  if (batch.blocked.length > 0) {
    lines.push(`파일에서 뺀 것(먼저 확인): ${batch.blocked.length}건 · ${won(batch.blocked.reduce((s, b) => s + b.amount, 0))}`)
    for (const b of batch.blocked.slice(0, 5)) lines.push(`  · 정산 #${b.id} ${won(b.amount)} — ${b.error}`)
  }
  if (batch.missingAccount.length > 0) lines.push(`계좌가 없어 뺀 것: ${batch.missingAccount.length}건 — 매장이 계좌를 등록해야 보낼 수 있어요`)
  if (pending > 0) lines.push(`아직 승인 전: ${pending}건 · ${won(Number(pendingRow?.s) || 0)} — 승인하면 다음 파일에 실려요`)
  const title = batch.rows.length > 0
    ? `💸 오늘 정산일 — 이체할 ${batch.rows.length}건 · ${won(batch.total)}`
    : '💸 오늘 정산일 — 보낼 이체 없음'
  return { approved: batch.rows.length, total: batch.total, blocked: batch.blocked.length, missing: batch.missingAccount.length, pending, title, body: lines.join('\n') }
}

export async function handlePayoutTransferReady(env: Env): Promise<string> {
  const r = await buildTransferReadyReport(env.DB)
  // 보낼 것도, 막힌 것도, 승인 대기도 없으면 조용히 기록만 남긴다(매주 빈 알림이 쌓이면 진짜 알림이 묻힌다).
  if (r.approved === 0 && r.blocked === 0 && r.pending === 0 && r.missing === 0) return 'nothing to transfer'
  const { deliverAdminOpsReport } = await import('../utils/ops-report')
  await deliverAdminOpsReport(env, { type: 'payout_transfer_ready', title: r.title, body: r.body, link: '/admin/payouts' })
  return `approved=${r.approved} total=${r.total} blocked=${r.blocked} missing=${r.missing} pending=${r.pending}`
}
