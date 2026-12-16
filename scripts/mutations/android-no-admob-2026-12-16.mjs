export default [
  {
    name: '[android-admob] 앱 ID 없이 AdMob 을 안드로이드 빌드에 다시 싣는다',
    file: 'capacitor.config.ts',
    find: "      '@capacitor/app',\n      '@capacitor/browser',",
    replace: "      '@capacitor-community/admob',\n      '@capacitor/app',\n      '@capacitor/browser',",
    test: 'src/tests/unit/android-no-admob-2026-12-16.test.ts',
    why: '매니페스트에 AdMob 앱 ID 가 없어 앱이 켜자마자 죽는다.',
  },
  {
    name: '[android-admob] 플러그인 목록에서 푸시가 빠진다',
    file: 'capacitor.config.ts',
    find: "      '@capacitor/push-notifications',\n",
    replace: '',
    test: 'src/tests/unit/android-no-admob-2026-12-16.test.ts',
    why: '앱에서 푸시 플러그인이 조용히 사라진다.',
  },
  {
    name: '[android-admob] 보상 광고 카드가 AdMob 없는 앱에서도 보인다',
    file: 'src/components/my-page/reward-ad-card.tsx',
    find: '  if (!adsReady) return null\n',
    replace: '',
    test: 'src/tests/unit/android-no-admob-2026-12-16.test.ts',
    why: '광고가 없는 앱에서 카드를 누르면 실패 안내만 뜬다.',
  },
]
