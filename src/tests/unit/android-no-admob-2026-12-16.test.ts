/**
 * 📱 2026-12-16 — 구글플레이 출시 전: 안드로이드 앱 빌드에서 AdMob 을 뺀다 (대표 결정 "광고 빼고 출시").
 *
 * AndroidManifest 에 AdMob 앱 ID(com.google.android.gms.ads.APPLICATION_ID)가 없는데 AdMob SDK 가 실리면
 * 앱이 켜자마자 죽는다. 연결된 AdMob 계정도 비활성이라 광고는 나오지 않는다.
 *
 * 이 시험이 지키는 것:
 *  ① capacitor.config.ts 의 android.includePlugins 가 AdMob 을 빼고, 나머지 플러그인은 빠짐없이 넣는다
 *  ② 앱 ID 없이 AdMob 을 다시 넣으면 걸린다
 *  ③ 보상 광고 카드는 AdMob 플러그인이 실린 앱에서만 보인다
 *
 * ⚠️ 못 막는 것: 실제 기기에서의 크래시(실기기·사전 출시 보고서로만 보인다).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { hasAdMobPlugin } from '@/lib/native-platform'

const capConfig = readFileSync('capacitor.config.ts', 'utf8')
const manifest = readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8')
const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> }
const card = readFileSync('src/components/my-page/reward-ad-card.tsx', 'utf8')

const androidBlock = capConfig.slice(capConfig.indexOf('android: {'), capConfig.indexOf('ios: {'))
const listMatch = androidBlock.match(/includePlugins:\s*\[([\s\S]*?)\]/)
const included = listMatch ? [...listMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]) : []
const NOT_PLUGINS = new Set(['@capacitor/cli', '@capacitor/core', '@capacitor/android', '@capacitor/ios'])
const allPlugins = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })
  .filter((n) => (n.startsWith('@capacitor/') || n.startsWith('@capacitor-community/')) && !NOT_PLUGINS.has(n))

describe('안드로이드 앱 빌드에 AdMob 을 싣지 않는다 (2026-12-16)', () => {
  it('① android.includePlugins 가 있고 비어 있지 않다', () => {
    expect(listMatch).not.toBeNull()
    expect(included.length).toBeGreaterThan(3)
  })

  it('① AdMob 말고는 package.json 의 네이티브 플러그인이 빠짐없이 들어 있다', () => {
    const missing = allPlugins.filter((n) => n !== '@capacitor-community/admob' && !included.includes(n))
    expect(missing).toEqual([])
  })

  it('② AdMob 은 매니페스트에 앱 ID 가 있을 때만 넣는다', () => {
    const hasAppId = manifest.includes('com.google.android.gms.ads.APPLICATION_ID')
    if (!hasAppId) expect(included).not.toContain('@capacitor-community/admob')
  })

  it('③ 카드는 AdMob 플러그인이 실린 앱에서만 렌더한다', () => {
    expect(card).toMatch(/const adsReady = isNative && hasAdMobPlugin\(\)/)
    expect(card).toMatch(/if \(!adsReady\) return null/)
  })

  it('③ 플러그인 판정: 브리지 목록에 AdMob 이 있을 때만 참', () => {
    expect(hasAdMobPlugin(undefined)).toBe(false)
    expect(hasAdMobPlugin({})).toBe(false)
    expect(hasAdMobPlugin({ Capacitor: { PluginHeaders: [{ name: 'App' }, { name: 'Share' }] } })).toBe(false)
    expect(hasAdMobPlugin({ Capacitor: { PluginHeaders: [{ name: 'App' }, { name: 'AdMob' }] } })).toBe(true)
    expect(hasAdMobPlugin({ Capacitor: { isPluginAvailable: (n: string) => n === 'AdMob' } })).toBe(true)
  })
})
