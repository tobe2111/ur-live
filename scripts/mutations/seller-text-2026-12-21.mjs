/**
 * 📝 이용권 상세 사장님 글 정리 (2026-12-21) — 주입 매니페스트.
 * 가드: src/tests/unit/seller-text-2026-12-21.test.tsx
 */
const TEST = 'src/tests/unit/seller-text-2026-12-21.test.tsx'

export default [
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
