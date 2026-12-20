/**
 * 📣📞 숙소 예약 연락 흐름 (2026-12-20 플레이가비) — 주입 매니페스트.
 * 가드: src/tests/unit/stay-contact-alimtalk-2026-12-20.test.ts
 */
const TEST = 'src/tests/unit/stay-contact-alimtalk-2026-12-20.test.ts'

export default [
  {
    name: '[숙소 연락] 결제 확정이 알림톡을 안 부른다',
    file: 'src/features/group-buy/api/stays-public.routes.ts',
    find: "await (await import('./seller-sale-notify')).notifySellerVoucherSale(",
    replace: "void (async (..._a: unknown[]) => null)(",
    test: TEST,
    why: '사장님이 숙소 예약을 대시보드를 열어야만 안다.',
  },
  {
    name: '[숙소 연락] 체크인 뒤엔 연락 버튼이 사라진다',
    file: 'src/pages/my-stays/StayVoucherContact.tsx',
    find: "if (status !== 'confirmed' && status !== 'checked_in') return false",
    replace: "if (status !== 'confirmed') return false",
    test: TEST,
    why: '숙박 중 바베큐 같은 추가 요청을 할 때 버튼이 없다.',
  },
  {
    name: '[숙소 연락] 날짜 예약에 연락 버튼을 안 붙인다',
    file: 'src/pages/MyStaysPage.tsx',
    find: '{stayBookingContactOpen(b.status, b.check_out_date) && <StayBookingContact',
    replace: '{false && <StayBookingContact',
    test: TEST,
    why: '날짜 지정 예약 손님이 숙소에 연락할 버튼이 다시 없어진다.',
  },
  {
    name: '[숙소 연락] 아무 주소나 카톡 버튼이 된다',
    file: 'src/pages/my-stays/StayVoucherContact.tsx',
    find: "return /(^|\\.)kakao\\.com$|(^|\\.)kakaocorp\\.com$/i.test(u.hostname) ? u.toString() : ''",
    replace: "return u.toString()",
    test: TEST,
    why: '사장님이 넣은 아무 링크(피싱 포함)가 손님 화면 버튼이 된다.',
  },
]
