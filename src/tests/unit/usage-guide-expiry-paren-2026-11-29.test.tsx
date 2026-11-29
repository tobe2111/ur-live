/**
 * 📅 이용 안내 유효기간 괄호 (2026-11-29 — 에이전시 *"유효기간을 12/31로 정해 둔 상품이라 손님이 보시면 12개월 동안 쓸 수
 *   있는 걸로 헷갈리실 것 같아요"*).
 *   - 매장이 정한 날짜가 12개월 안 → "12월 31일까지 사용" 만(그 날짜가 실제 기한 — `resolveVoucherExpiresAt`)
 *   - 12개월보다 먼 날짜 → "(최대 구매일로부터 12개월)" 을 남긴다(실제로는 12개월에서 끝난다)
 *   - 날짜 없음 → "유효기간 구매일로부터 12개월" 그대로(토스 PG 심사 2026-11-17)
 */
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import UsageGuide from '@/pages/group-buy/UsageGuide'
import { VOUCHER_VALIDITY_LABEL, resolveVoucherExpiresAt } from '@/shared/voucher-validity'

const ymd = (d: Date) => d.toISOString().slice(0, 10)
const plusDays = (n: number) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + n); return ymd(d) }

describe('이용 안내 — 유효기간 괄호', () => {
  it('정한 날짜가 12개월 안이면 괄호가 없다', () => {
    const exp = plusDays(30)
    const { container } = render(<UsageGuide voucherExpiry={exp} />)
    expect(container.textContent).toContain('까지 사용')
    expect(container.textContent).not.toContain(VOUCHER_VALIDITY_LABEL)
    // 그 날짜가 실제로 발급될 기한과 같다(괄호를 뺀 근거)
    expect(resolveVoucherExpiresAt(exp).slice(0, 10)).toBe(exp)
  })
  it('12개월보다 먼 날짜면 괄호를 남긴다', () => {
    const { container } = render(<UsageGuide voucherExpiry={plusDays(500)} />)
    expect(container.textContent).toContain(`최대 ${VOUCHER_VALIDITY_LABEL}`)
  })
  it('날짜가 없으면 12개월 문구 그대로', () => {
    const { container } = render(<UsageGuide voucherExpiry={null} />)
    expect(container.textContent).toContain(VOUCHER_VALIDITY_LABEL)
  })
})
