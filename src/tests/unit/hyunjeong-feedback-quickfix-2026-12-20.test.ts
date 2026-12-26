/**
 * 🧾 현정(에이전시 직원) 첫 사용 피드백 보고서의 바로 고칠 6건 (2026-12-20 대표 "응")
 *
 * ① 폰에는 우클릭이 없어 숙소 달력에서 날짜를 막을 수 없었다 → 눌러 고르고 버튼으로 막기·풀기·가격·남은 수.
 * ② 숙소 수정 화면에서 본론(객실·달력·정책)이 맨 아래였고, 쇼핑용 색상·사이즈 옵션이 숙소에도 떴다.
 * ③ 숙소 이용 방법 "프런트에 보여주기" 가 프런트 없는 펜션·무인 숙소에 안 맞았다.
 * ④ 손님이 취소를 *어디서* 하는지 숙소 페이지에 없었다(셀프 취소·자동 환불은 이미 있다).
 * ⑤ 에이전시 좌석의 '업체 정보' 가 고장처럼 "불러오지 못했습니다" — 실제로는 서버가 일부러 막는 사장님 몫이다.
 * ⑥ 마이의 "목록을 불러오지 못했습니다" — 에이전시 좌석은 매장 전체 주문이 일부러 닫혀 있는데 실패로 보였고,
 *    진짜 실패에도 누를 것이 없었다.
 *
 * ## 못 막는 것
 * - 화면 배치가 보기 좋은지(렌더해서 눈으로 봐야 한다).
 * - ⑤⑥ 의 전제(서버가 그 두 API 를 에이전시 좌석에 닫는다)가 바뀌면 문구가 거짓이 된다 — ⑤⑥ 시험이 그 전제를 같이 고정한다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { agencyScopeDecision, AGENCY_SCOPE_DENIED } from '@/worker/utils/agency-product-scope'
import { STAY_STEPS, STAY_REDEEM_FALLBACK } from '@/pages/stay-detail/stay-howto'
import { readCode } from '../helpers/source-text'

const read = (p: string) => readFileSync(p, 'utf8')

describe('현정 피드백 바로 고칠 6건', () => {
  it('① 달력: 우클릭이 아니라 눌러 고르고 버튼으로 막는다', () => {
    const s = readCode('src/pages/seller-product-edit/StayCalendarTab.tsx')
    expect(s).not.toContain('onContextMenu')
    expect(s).not.toContain('우클릭')
    expect(s).toContain('setSelected((cur) => cur.includes(eff.ds) ? cur.filter((d) => d !== eff.ds) : [...cur, eff.ds])')
    expect(s).toContain('onClick={blockSelected}')
    expect(s).toContain('onClick={unblockSelected}')
    expect(s).toContain("selected.forEach((ds) => updateDay(ds, { is_blocked: true }))")
    // 객실·달을 바꾸면 고른 날짜는 버린다(다른 객실 날짜를 막는 사고 방지).
    expect(s).toContain('setActiveRoomId(r.id); setEdits({}); setSelected([])')
  })

  it('② 숙소 관리가 폼보다 먼저, 이용권엔 색상·사이즈 옵션이 없다', () => {
    const s = read('src/pages/SellerProductEditPage.tsx')
    const stay = s.indexOf("{formData.category === 'stay_voucher' && <Suspense fallback={null}><StayManagePanel")
    const form = s.indexOf('<form id={EDIT_FORM_ID}')
    expect(stay).toBeGreaterThan(0)
    expect(stay).toBeLessThan(form)
    expect(s).toContain('{(!isVoucherCategory(formData.category) || productOptions.length > 0) && <div')
  })

  it('③ 숙소 이용 방법이 프런트를 전제하지 않는다', () => {
    expect(STAY_STEPS.map((x) => x.t + x.d).join()).not.toContain('프런트')
    expect(STAY_REDEEM_FALLBACK).toContain('예약자 이름')
    expect(read('src/pages/group-buy/PaymentCompleteTicket.tsx')).not.toContain('프런트에 QR')
  })

  it('④ 숙소 페이지가 취소하는 곳을 알려 준다', () => {
    const s = read('src/pages/stay-detail/StayInfoSections.tsx')
    expect(s).toContain('data-stay-cancel-howto>취소는 내 이용권 → 숙소 예약에서 직접 할 수 있고')
    // 그 말이 거짓이 아니게 — 셀프 취소 화면과 환불 경로가 실제로 있다.
    expect(read('src/pages/MyStaysPage.tsx')).toContain('/api/group-buy/stays/bookings/${b.id}/cancel')
    expect(read('src/features/group-buy/api/stays-public.routes.ts')).toContain('sca.stayCancelQuote(booking, booking.cancellation_policy)')
  })

  it('⑤ 에이전시 좌석은 업체 정보를 부르지 않고 이유를 말한다', () => {
    // 전제: 서버가 두 API 를 에이전시 좌석에 닫는다.
    expect(agencyScopeDecision('GET', '/api/seller/stores/34/profile').allow).toBe(false)
    expect(agencyScopeDecision('GET', '/api/seller/profile').allow).toBe(false)
    const s = read('src/pages/SellerStoreInfoPage.tsx')
    expect(s).toContain('useStoreInfo(agencySeat ? null : sellerId)')
    expect(s).toContain('업체 정보는 사장님 계정에서 바꿀 수 있어요')
  })

  it('⑥ 에이전시 좌석의 주문 차단은 실패가 아니고, 진짜 실패엔 다시 불러오기가 있다', () => {
    expect(agencyScopeDecision('GET', '/api/seller/orders').allow).toBe(false)
    expect(AGENCY_SCOPE_DENIED).toBe('AGENCY_SCOPE')
    const h = read('src/pages/user-profile/seller-section/useSellerWork.ts')
    expect(h).toContain("?.data?.code === 'AGENCY_SCOPE'")
    expect(h).toContain('if (isAgencyScope(oRes)) { setAgencyScoped(true); setOrders([]); setFailed(false)')
    const s = readCode('src/pages/user-profile/SellerSection.tsx')
    expect(s).toContain(') : work.agencyScoped ? (')
    expect(s).toContain('onClick={work.refetch}')
    expect(s).not.toContain('잠시 후 다시 열어 주세요')
  })
})
