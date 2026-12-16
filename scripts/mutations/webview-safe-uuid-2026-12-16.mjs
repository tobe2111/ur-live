export default [
  {
    name: '[webview-uuid] 토스트가 다시 crypto.randomUUID 를 맨손으로 부른다',
    file: 'src/hooks/useToast.ts',
    find: '  const id = safeRandomUUID()\n',
    replace: '  const id = crypto.randomUUID()\n',
    test: 'src/tests/unit/webview-safe-uuid-2026-12-16.test.ts',
    why: '옛 WebView 앱에서 알림을 띄우는 순간 에러가 나 동작이 멈춘다.',
  },
  {
    name: '[webview-uuid] randomUUID 가 없을 때 대신 만드는 길이 사라진다',
    file: 'src/lib/safe-uuid.ts',
    find: '  const bytes = new Uint8Array(16)\n',
    replace: "  throw new TypeError('crypto.randomUUID is not a function')\n  const bytes = new Uint8Array(16)\n",
    test: 'src/tests/unit/webview-safe-uuid-2026-12-16.test.ts',
    why: 'randomUUID 없는 폰에서 그대로 에러가 난다.',
  },
  {
    name: '[webview-uuid] 키보드 플러그인 확인 없이 리스너를 붙인다',
    file: 'src/lib/native.ts',
    find: "    if (Capacitor.isPluginAvailable('Keyboard')) {\n",
    replace: '    {\n',
    test: 'src/tests/unit/webview-safe-uuid-2026-12-16.test.ts',
    why: '키보드 플러그인 없는 앱에서 에러가 Sentry 로 계속 올라온다.',
  },
]
