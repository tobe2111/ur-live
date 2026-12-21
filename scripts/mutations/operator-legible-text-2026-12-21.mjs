/**
 * 🔍 운영 화면 글씨 크기·대비 + 이용권 상세 사장님 글 정리 (2026-12-21) — 주입 매니페스트.
 * 가드: src/tests/unit/operator-legible-text-2026-12-21.test.tsx
 */
const TEST = 'src/tests/unit/operator-legible-text-2026-12-21.test.tsx'

export default [
  {
    name: '[운영 글씨] 숙소 예약 화면에 10px 글씨가 돌아온다',
    file: 'src/pages/SellerStaysBookingsPage.tsx',
    find: '<div className="flex-1 text-xs">',
    replace: '<div className="flex-1 text-[10px]">',
    test: TEST,
    why: '사장님이 폰에서 예약 날짜·인원 같은 글씨를 못 읽는다.',
  },
  {
    name: '[운영 글씨] 에이전시 콘솔 글자에 흐린 회색이 돌아온다',
    file: 'src/pages/agency-console/AgencySection.tsx',
    find: '<p className="mb-3 text-[13px] text-gray-500 dark:text-gray-400">',
    replace: '<p className="mb-3 text-[13px] text-gray-400 dark:text-gray-400">',
    test: TEST,
    why: '흰 바탕 위 대비 2.5:1 — 햇빛 아래 폰에서 안 보인다.',
  },
  {
    name: '[사장님 글] 이름: 값 을 쪼개지 않는다',
    file: 'src/pages/group-buy/seller-text.tsx',
    find: 'const m = LABEL.exec(body)',
    replace: 'const m = null as RegExpExecArray | null',
    test: TEST,
    why: '휴일도 상품 구성의 "사용 기간"·"정기휴무" 같은 항목 이름이 문장 속에 묻힌다.',
  },
  {
    name: '[사장님 글] 제목을 두 번 읽힌다',
    file: 'src/pages/group-buy/seller-text.tsx',
    find: 'if (heading && first >= 0',
    replace: 'if (false && heading && first >= 0',
    test: TEST,
    why: '"상품 구성" 제목 바로 아래 "상품 구성" 줄이 또 나온다.',
  },
]
