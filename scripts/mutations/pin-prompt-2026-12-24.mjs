export default [
  {
    name: '[PIN 창] 틀린 까닭을 그 자리에 안 적는다',
    file: 'src/components/auth/SellerPinPrompt.tsx',
    find: '{ setError(message); setPin(',
    replace: '{ setPin(',
    test: 'src/tests/unit/pin-prompt-one-field-2026-12-24.test.tsx',
    why: '칸만 비워져 왜 안 되는지 알 수 없다.',
  },
]
