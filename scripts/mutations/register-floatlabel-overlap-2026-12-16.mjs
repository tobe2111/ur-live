export default [
  {
    name: '[register-floatlabel] 예시 글자 숨김 규칙이 다시 우선순위에서 진다',
    file: 'src/pages/RegisterPage.tsx',
    find: '.ur-fl input:not(:focus)::placeholder { color: transparent !important; }',
    replace: '.ur-fl input:not(:focus)::placeholder { color: transparent; }',
    test: 'src/tests/unit/register-floatlabel-overlap-2026-12-16.test.ts',
    why: '다크 모드 회원가입 칸에서 라벨과 예시 글자가 겹쳐 보인다.',
  },
]
