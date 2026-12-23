export default [
  {
    name: '[시험 번역] 빈 번역 묶음을 뺀다',
    file: 'vitest.config.ts',
    find: 'plugins: [emptyLocales, react()]',
    replace: 'plugins: [react()]',
    test: 'src/tests/unit/i18n-todo-marker.test.ts',
    why: '번역 파일을 받다 실패한 로그가 시험이 끝난 뒤 찍혀, 전부 통과하고도 검사가 가끔 빨개진다.',
  },
]
