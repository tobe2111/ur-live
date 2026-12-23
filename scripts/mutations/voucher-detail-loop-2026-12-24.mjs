export default [
  {
    name: '[등록 고리] 종류를 들고 온 등록 주소를 간단 화면으로 돌려보낸다',
    file: 'src/lib/seller-deep-link.ts',
    find: "(q.has('category') || q.has('copyFrom'))",
    replace: "q.has('copyFrom')",
    test: 'src/tests/unit/voucher-detail-loop-2026-12-24.test.tsx',
    why: '숙박·생활 이용권을 올릴 길이 없어진다. 눌러도 같은 화면으로 돌아온다(에러 0건).',
  },
]
