/**
 * 🏡 2026-12-21 숙소 한 바퀴 점검 — 이용권에는 있고 숙소에는 빠져 있던 것.
 * (설명: src/features/group-buy/api/stay-sale-effects.ts 머리말)
 *
 * 이 시험이 못 막는 것: 실제 토스 결제·알림톡 발송·에이전시 몫 금액 계산(그건 creditBrokerShare 쪽 시험).
 * 여기서는 "숙소 길이 그 함수들을 부르는가"와 순수 계산만 고정한다.
 */
import { describe, it, expect } from 'vitest'
import { readCode } from '../helpers/source-text'
import { stayCancelKeptAmount } from '@/features/group-buy/api/stay-sale-effects'

const effects = readCode('src/features/group-buy/api/stay-sale-effects.ts')
const routes = readCode('src/features/group-buy/api/stays-public.routes.ts')
const referral = readCode('src/features/group-buy/api/stay-referral.ts')
const qr = readCode('src/pages/my-vouchers/QRModal.tsx')
const gift = readCode('src/features/group-buy/api/voucher-gift.routes.ts')
const detail = readCode('src/pages/StayDetailPage.tsx')

describe('결제 확정 뒤 — 이용권과 같은 처리', () => {
  it('숙소 결제 확정이 afterStayPaid 를 부른다', () => {
    expect(routes).toMatch(/afterStayPaid\(/)
  })
  it('에이전시 몫 · 손님 알림톡 · 어드민 벨 · 판매 수', () => {
    expect(effects).toMatch(/creditBrokerShare\(DB,/)
    expect(effects).toMatch(/sendBuyerVoucherIssuedAlimtalk\(/)
    expect(effects).toMatch(/notifyAdminPurchase\(/)
    expect(effects).toMatch(/group_buy_current = COALESCE\(group_buy_current, 0\) \+ \?/)
    // 목표 달성으로 상태를 바꾸면 숙소가 목록에서 빠진다
    expect(effects).not.toMatch(/achieved/)
  })
})

describe('취소 뒤', () => {
  it('취소 수수료가 매장 정산 원장으로 간다', () => {
    expect(routes).toMatch(/runStayRefund\(c\.env\.DB, \{\s*bookingId: id, actor: 'user'/) // 2026-12-21 손님 취소도 공용 뼈대
    expect(readCode('src/features/group-buy/api/stay-refund-core.ts')).toMatch(/afterStayCancelled\(DB, \{/)
    expect(effects).toMatch(/recordVoucherUsedLedger\(DB, \{ voucher_id: v\.id, order_amount: kept/)
  })
  it('남는 금액 계산', () => {
    expect(stayCancelKeptAmount(200000, 100000)).toBe(100000)
    expect(stayCancelKeptAmount(200000, 0)).toBe(200000)
    expect(stayCancelKeptAmount(200000, 200000)).toBe(0)
    expect(stayCancelKeptAmount(200000, 250000)).toBe(0)
    expect(stayCancelKeptAmount(null, 1000)).toBe(0)
  })
  it('사장님 벨', () => {
    expect(effects).toMatch(/createDashboardNotification\(DB, 'seller'/)
  })
  it('회수는 환불 즉시 성공 여부와 상관없이 환불액이 있으면 한다', () => {
    expect(readCode('src/features/group-buy/api/stay-refund-core.ts')).toMatch(/if \(refundAmount > 0 && orderId\) \{\s*await \(await import\('\.\/stay-referral'\)\)\.clawbackStayReferral/)
  })
  it('에이전시 몫도 같은 비율로 회수(머니 룰 ②)', () => {
    expect(referral).toMatch(/clawbackAgencyShare\(DB,/)
  })
})

describe('손님 화면', () => {
  it('지갑의 숙소 이용권은 실패만 하는 버튼(사용·취소·환불요청·선물)을 숨긴다', () => {
    expect(qr).toMatch(/const isStay = !!voucher\.stay_booking_id/)
    expect(qr).toMatch(/canGift = [^\n]*!isStay/)
    expect(qr).toMatch(/canSelfCancel = [^\n]*!isStay/)
    expect(qr).toMatch(/canRequestRefund = [^\n]*!isStay/)
    expect(qr).toMatch(/isStay \? \(/)
  })
  it('서버도 숙소 이용권 선물을 막는다', () => {
    expect(gift).toMatch(/v\.category === 'stay_voucher'/)
  })
  it('지난 날짜 링크는 오늘로', () => {
    expect(detail).toMatch(/const pastLink = /)
  })
})
