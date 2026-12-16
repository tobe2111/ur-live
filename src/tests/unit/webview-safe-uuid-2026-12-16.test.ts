/**
 * 🛡️ 2026-12-16 — 앱 첫 실행에서 Sentry 경보 2건.
 *   ① `crypto.randomUUID is not a function` — 옛 안드로이드 WebView 엔 randomUUID 가 없다.
 *      토스트(알림) 하나 띄우는 순간 에러가 나므로 safeRandomUUID 로 대신 만든다.
 *   ② `"Keyboard" plugin is not implemented on android` — 키보드 플러그인이 없는 옛 앱에서
 *      addListener 가 비동기로 거절돼 try/catch 를 빠져나갔다. 플러그인이 있을 때만 붙인다.
 */
import { describe, it, expect, afterEach, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { safeRandomUUID } from '@/lib/safe-uuid'

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8')
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe('safeRandomUUID — randomUUID 없는 WebView 에서도 동작', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('randomUUID 가 있으면 그것을 쓴다', () => {
    vi.stubGlobal('crypto', { randomUUID: () => 'fixed-id', getRandomValues: (a: Uint8Array) => a })
    expect(safeRandomUUID()).toBe('fixed-id')
  })

  it('randomUUID 가 없으면 getRandomValues 로 v4 형식을 만든다', () => {
    vi.stubGlobal('crypto', { getRandomValues: (a: Uint8Array) => { a.fill(0xab); return a } })
    expect(safeRandomUUID()).toMatch(UUID_V4)
  })

  it('crypto 자체가 없어도 v4 형식을 만든다', () => {
    vi.stubGlobal('crypto', undefined)
    const a = safeRandomUUID()
    const b = safeRandomUUID()
    expect(a).toMatch(UUID_V4)
    expect(a).not.toBe(b)
  })
})

describe('웹 화면 코드가 crypto.randomUUID 를 맨손으로 부르지 않는다', () => {
  it('토스트와 공용 generateId 는 safeRandomUUID 를 쓴다', () => {
    expect(read('src/hooks/useToast.ts')).not.toMatch(/crypto\.randomUUID\(/)
    expect(read('src/hooks/useToast.ts')).toContain('safeRandomUUID()')
    expect(read('src/shared/utils/index.ts')).not.toMatch(/crypto\.randomUUID\(/)
  })
})

describe('키보드 플러그인 — 있을 때만 붙이고 거절을 받는다', () => {
  const src = read('src/lib/native.ts')
  it("isPluginAvailable('Keyboard') 로 먼저 확인한다", () => {
    expect(src).toContain("Capacitor.isPluginAvailable('Keyboard')")
  })
  it('addListener 거절을 받아 둔다', () => {
    const block = src.slice(src.indexOf("import('@capacitor/keyboard')"), src.indexOf('상태바 스타일 변경'))
    expect(block.match(/\.catch\(swallow\('native:keyboard-listener'\)\)/g)?.length).toBe(2)
  })
})
