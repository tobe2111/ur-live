/**
 * 💬 2026-12-21 숙소 손님 취소 — 누르기 전에 환불액을 보여 준다(대표 *"더 검사해야할 것이나 개선할 것은 없어?"*).
 * 전엔 확인창이 사유만 물었다. 체크인 임박이면 환불 0원인데 손님은 취소한 뒤에야 알았다(취소는 되돌릴 수 없다).
 * 고정하는 것: 화면 금액과 실제 환불이 **같은 함수**(`stayCancelQuote`)에서 나온다 · 누르는 순간 다시 받는다 · 문장.
 *
 * ## 이 시험이 못 막는 것
 * - 확인창이 실제로 보기 좋은지 · 손님이 그 문장을 읽는지(로그인 화면이라 라이브 측정 불가 — 대표 폰 확인).
 */
import { describe, it, expect } from 'vitest'
import { readCode } from '../helpers/source-text'
import { stayCancelQuote, stayCancelRefundRate } from '@/features/group-buy/api/stay-cancel-amount'
import { cancelQuoteLine } from '@/pages/my-stays/cancel-quote'

const NOW = Date.parse('2026-12-21T05:00:00Z')

describe('stayCancelQuote — 취소 라우트의 옛 계산과 같은 값', () => {
  const cases: Array<[string, string | null, number]> = [
    ['2026-12-30', 'standard', 100000], ['2026-12-22', 'standard', 100000], ['2026-12-21', 'flexible', 77777],
    ['2027-01-10', 'pension', 144000], ['2026-12-28', 'pension', 207000], ['2026-12-24', 'strict', 50000], ['2026-12-30', null, 1000],
  ]
  for (const [ci, pol, total] of cases) {
    it(`${ci} · ${pol}`, () => {
      const b = { total_amount: total, check_in_date: ci, sale_mode: 'date' }
      const hours = (new Date(ci).getTime() - NOW) / 3600000
      const rate = stayCancelRefundRate(b, pol || 'standard', hours, NOW)
      const q = stayCancelQuote(b, pol, NOW)
      expect(q.rate).toBe(rate)
      expect(q.amount).toBe(Math.floor(total * rate))
      expect(q.policy).toBe(pol || 'standard')
      expect(q.expired).toBe(false)
    })
  }
  it('홀수 금액 × 50% 는 내림 — 화면이 보여 준 금액이 곧 토스로 돌려주는 금액', () => {
    const q = stayCancelQuote({ total_amount: 77777, check_in_date: '2026-12-23', sale_mode: 'date' }, 'standard', NOW)
    expect(q.rate).toBe(0.5)
    expect(q.amount).toBe(38888)
  })
  it('유효기간 지난 안 쓴 숙박권은 expired', () => {
    expect(stayCancelQuote({ total_amount: 1, check_in_date: null, sale_mode: 'voucher', voucher_expires_at: '2026-12-01 00:00:00' }, null, NOW).expired).toBe(true)
  })
})

describe('배선 — 화면 금액 = 실제 환불 금액', () => {
  const route = readCode('src/features/group-buy/api/stays-public.routes.ts')
  const page = readCode('src/pages/MyStaysPage.tsx')
  it('취소 라우트가 stayCancelQuote 로 환불액을 정한다', () => {
    expect(route).toMatch(/amount: refundAmount \} = sca\.stayCancelQuote\(booking, booking\.cancellation_policy\)/)
    expect(route).not.toMatch(/Math\.floor\(booking\.total_amount \* refundRate\)/)
  })
  it('내 숙소 목록이 같은 함수로 cancel_quote 를 싣는다', () => {
    expect(route).toMatch(/b\.cancel_quote = stayCancelQuote\(/)
    expect(route).toMatch(/LEFT JOIN product_stay_info psi ON psi\.product_id = b\.product_id\s+WHERE b\.user_id = \?/)
  })
  it('취소 버튼이 누르는 순간 목록을 다시 받아 그 금액을 확인창에 쓴다', () => {
    const i = page.indexOf('async function cancel(')
    const body = page.slice(i, page.indexOf('api.patch(', i))
    expect(body).toMatch(/await refetch\(\)/)
    expect(body).toMatch(/cancelQuoteLine\(fresh\.cancel_quote\)/)
    expect(body).toMatch(/message: \[quoteLine,/)
    expect(body).toMatch(/cancel_quote\?\.expired\) \{ toast\.error/)
  })
})

describe('cancelQuoteLine — 문장', () => {
  it('0원이면 환불금이 없다고 먼저 말한다', () => expect(cancelQuoteLine({ rate: 0, amount: 0, expired: false })).toMatch(/환불금이 없어요/))
  it('전액', () => expect(cancelQuoteLine({ rate: 1, amount: 144000, expired: false })).toBe('지금 취소하면 ₩144,000 전액 환불돼요.'))
  it('일부', () => expect(cancelQuoteLine({ rate: 0.5, amount: 72000, expired: false })).toMatch(/50%인 ₩72,000이 환불돼요/))
  it('옛 응답(금액 없음)이면 null — 종전 문구만', () => {
    expect(cancelQuoteLine(undefined)).toBeNull()
    expect(cancelQuoteLine({ rate: NaN, amount: 0, expired: false })).toBeNull()
  })
})
