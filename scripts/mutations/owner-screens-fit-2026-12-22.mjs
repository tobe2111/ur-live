const T = 'src/tests/unit/owner-screens-fit-2026-12-22.test.ts'
export default [
  {
    name: '[사장님 화면 맞춤] 배너 사진 버튼이 다시 옆으로 간다',
    file: 'src/pages/seller-store-info/ImageField.tsx',
    find: "'flex flex-col items-start gap-2'",
    replace: "'flex items-center gap-3 '",
    test: T,
    why: '사진 칸이 폭을 다 써서 [사진 올리기] 가 폰 화면 밖으로 나간다 — 사장님이 배너를 올릴 수 없다.',
  },
  {
    name: '[사장님 화면 맞춤] 체험단 화면 이름이 사라진다',
    file: 'src/pages/user-profile/seller-section/ToolPageSheet.tsx',
    find: "  { path: '/seller/experience-campaigns', label: '체험단' },\n",
    replace: '',
    test: T,
    why: "머리가 '판매 도구' 로 떨어져 지금 어느 화면인지 알 수 없다.",
  },
]
