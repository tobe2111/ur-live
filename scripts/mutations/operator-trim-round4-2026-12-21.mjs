/**
 * ✂️ 운영 화면 군더더기 정리 4차 (2026-12-21) — 주입 매니페스트.
 * 가드: src/tests/unit/operator-trim-round4-2026-12-21.test.ts
 */
const TEST = 'src/tests/unit/operator-trim-round4-2026-12-21.test.ts'

export default [
  {
    name: '[운영 화면 4차] 시트 머리에 묶음 이름이 다시 붙는다',
    file: 'src/pages/user-profile/seller-section/ToolPageSheet.tsx',
    find: 'const shownTitle = tabOnly(moved !== UNKNOWN_TITLE ? moved : title || titleForPath(names, path))',
    replace: 'const shownTitle = moved !== UNKNOWN_TITLE ? moved : title || titleForPath(names, path)',
    test: TEST,
    why: "리뷰 시트 머리가 '주문 관리 · 리뷰 관리' 로 나온다.",
  },
  {
    name: '[운영 화면 4차] 협업 목록 이름이 영어 섞인 말로 돌아간다',
    file: 'public/locales/ko/translation.json',
    find: '"listTitle": "함께하는 사람",',
    replace: '"listTitle": "협업 deal",',
    test: TEST,
    why: "사장님 화면에 '협업 deal (2)' 가 보인다.",
  },
  {
    name: '[운영 화면 4차] 인플루언서 정산에 우리 회계 줄이 돌아온다',
    file: 'src/pages/influencer-settlement/DealsAndCodesSection.tsx',
    find: '      {deals.length > 0 && (\n        <ul>',
    replace: '        <p className="text-[12px]">우대 커미션은 매장 promo(매장 몫) 재원에서 지급됩니다 — 유어딜 5%(인프라비)와 무관.</p>\n      {deals.length > 0 && (\n        <ul>',
    test: TEST,
    why: '소개하는 사람에게 폐기된 재원 원칙과 우리 수수료 구조가 보인다.',
  },
]
