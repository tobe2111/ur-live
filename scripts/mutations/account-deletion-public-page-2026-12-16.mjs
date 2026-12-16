export default [
  {
    name: '[account-deletion] 공개 안내 라우트가 사라진다',
    file: 'src/App.tsx',
    find: '<Route path="/account-deletion" element={<AccountDeletionInfoPage />} />',
    replace: '',
    test: 'src/tests/unit/account-deletion-public-page-2026-12-16.test.ts',
    why: '구글플레이 계정 삭제 URL 이 404 가 되어 데이터 보안 선언이 거절된다.',
  },
]
