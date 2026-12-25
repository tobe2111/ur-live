/** 🧬 주입: 빈 화면 한 조각 · 닿는 범위 (2026-12-25) */
const test = 'src/tests/unit/list-empty-2026-12-25.test.tsx'
export default [
  { name: '[빈목록] 다음에 할 일 버튼이 사라진다', file: 'src/components/ui/list-empty.tsx', find: '{cta && <Link', replace: '{!cta && <Link', test, why: '빈 화면이 막다른 길이 된다.' },
  { name: '[빈목록] 검색어 지우기가 16px 로 돌아간다', file: 'src/components/search/SearchHeader.tsx', find: '-translate-y-1/2 w-10 h-10 grid', replace: '-translate-y-1/2 grid', test, why: '손가락으로 못 누른다.' },
]
