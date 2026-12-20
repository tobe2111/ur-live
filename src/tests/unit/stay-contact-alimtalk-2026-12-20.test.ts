/**
 * 📣📞 숙소 예약 연락 흐름 (2026-12-20 플레이가비 — 현정 질문, 대표 "알림톡이랑 전화 버튼 둘 다 고쳐줘")
 *
 * ① 숙소 결제 확정 때 사장님께는 대시보드 벨만 갔다 — 이용권과 같은 판매 알림톡(`notifySellerVoucherSale`)을 붙인다.
 * ② **날짜 지정 예약**엔 손님 화면(내 숙소 예약)에 매장 연락 버튼이 아예 없었다(먼저 판매 숙박권 전용이었다).
 *    확정·체크인 상태에서 체크아웃 날까지 전화·문자 버튼을 그린다 — 바베큐 같은 추가 요청용.
 *
 * ## 못 막는 것
 * - 알림톡이 실제로 도착하는지(SENS·카카오 쪽) · 매장 번호가 유선이면 알림톡은 건너뛴다(`pickNotifyPhone`).
 */
import { describe, it, expect } from 'vitest'
import { stayBookingContactOpen, kakaoChatHref } from '@/pages/my-stays/StayVoucherContact'
import { readCode } from '../helpers/source-text'

describe('숙소 예약 연락 흐름', () => {
  it('① 숙소 결제 확정이 판매 알림톡을 부른다(날짜를 상품명 칸에)', () => {
    const s = readCode('src/features/group-buy/api/stays-public.routes.ts')
    expect(s).toContain("(await import('./seller-sale-notify')).notifySellerVoucherSale(c.env, c.env.DB, { sellerId: sellerRow.seller_id, productName: `${pn?.name || '숙소'} (${periodText})`")
  })

  it('② 날짜 예약: 확정·체크인이고 체크아웃 날까지만 연락 버튼', () => {
    const at = (iso: string) => Date.parse(iso)
    expect(stayBookingContactOpen('confirmed', '2026-12-26', at('2026-12-20T00:00:00+09:00'))).toBe(true)
    expect(stayBookingContactOpen('checked_in', '2026-12-26', at('2026-12-26T23:00:00+09:00'))).toBe(true)
    expect(stayBookingContactOpen('checked_in', '2026-12-26', at('2026-12-27T00:00:01+09:00'))).toBe(false)
    expect(stayBookingContactOpen('cancelled', '2026-12-26', at('2026-12-20T00:00:00+09:00'))).toBe(false)
    expect(stayBookingContactOpen('checked_out', '2026-12-26', at('2026-12-20T00:00:00+09:00'))).toBe(false)
  })

  it('③ 내 숙소 예약의 날짜 예약 줄에 연락 버튼이 붙어 있다', () => {
    const s = readCode('src/pages/MyStaysPage.tsx')
    expect(s).toContain('{stayBookingContactOpen(b.status, b.check_out_date) && <StayBookingContact phone={b.store_phone}')
  })
  it('④ 카카오톡 채널·오픈채팅 링크는 카카오 주소만 버튼이 된다', () => {
    expect(kakaoChatHref('http://pf.kakao.com/_abc')).toBe('http://pf.kakao.com/_abc')
    expect(kakaoChatHref('https://open.kakao.com/o/sXyZ')).toBe('https://open.kakao.com/o/sXyZ')
    expect(kakaoChatHref('https://evil.example.com/kakao.com')).toBe('')
    expect(kakaoChatHref('javascript:alert(1)')).toBe('')
    expect(kakaoChatHref(null)).toBe('')
    expect(readCode('src/features/group-buy/api/stays-public.routes.ts')).toContain('(SELECT s.kakao_chat_url FROM sellers s WHERE s.id = p.seller_id) as store_kakao_chat')
    expect(readCode('src/pages/MyStaysPage.tsx')).toContain('checkIn={b.check_in_date} kakao={b.store_kakao_chat} />')
  })
})
