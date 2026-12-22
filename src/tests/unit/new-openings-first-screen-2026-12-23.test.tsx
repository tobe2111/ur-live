/**
 * 🎉 새 가게 화면을 서버가 먼저 그린다 (2026-12-23 대표 "새 가게 화면도 서버가 먼저 그리게 고쳐줘").
 *   앱을 진짜로 렌더해 서버가 그린 것과 글자·모양을 맞대 본다.
 * 못 보는 것: 라이브의 첫 글자 시각과 밀림(배포 뒤 `measure-live-vitals /new-openings`).
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, cleanup, act } from '@testing-library/react'
import { readFileSync } from 'node:fs'

const get = vi.hoisted(() => vi.fn())
vi.mock('@/lib/api', () => ({ default: { get } }))
vi.mock('@/components/SEO', () => ({ default: () => null }))
import NewOpeningsPage from '@/pages/NewOpeningsPage'
import { buildNewOpeningsFirstScreen, OPENINGS_FS_CARDS } from '@/worker/utils/new-openings-first-screen'
import { OPENINGS_SEED_PATH } from '@/shared/new-openings-page'
import { firstScreenApplies, criticalSurfaceOf } from '@/worker/utils/css-first-boot'

const ymd = (ago: number) => new Date(Date.now() - ago * 86400_000).toISOString().slice(0, 10).replace(/-/g, '')
const SEED = {
  success: true, days: 30, regions: [{ k: '전남·광주', n: 89 }, { k: '제주', n: 48 }],
  openings: Array.from({ length: 20 }, (_, i) => ({ biz_name: i === 1 ? '<b>가게</b> & 빵' : `가게${i}`, category: '일반음식점', uptae: i % 2 ? '한식' : null, region: '제주', addr_road: i === 2 ? null : `제주시 ${i}길`, apv_perm_ymd: i === 3 ? null : ymd(i) })),
}
const json = JSON.stringify(SEED).replace(/</g, '\\u003c')
const LOADER = '<div style="min-height:100dvh">L</div>'
const dom = (html: string) => { const d = document.createElement('div'); d.innerHTML = html; return d }
const skin = (root: Element) => [...root.querySelectorAll('h1,p,button,span,div')].filter((e) => !e.querySelector('*') && e.textContent).map((e) => `${e.className}|${e.textContent}`)

afterEach(() => { cleanup(); document.getElementById('__SSR_INITIAL_OPENINGS__')?.remove(); get.mockReset() })
const seedDoc = () => { const s = document.createElement('script'); s.id = '__SSR_INITIAL_OPENINGS__'; s.type = 'application/json'; s.textContent = json; document.head.appendChild(s) }

describe('서버 첫 화면 = 앱 첫 렌더', () => {
  it('글자와 모양이 같다(처음 열두 곳까지) · 요청을 또 안 한다', () => {
    seedDoc()
    const app = skin(render(<NewOpeningsPage />).container)
    const fs = dom(buildNewOpeningsFirstScreen(json, LOADER)).querySelector('#ur-first-screen')!
    const srv = skin(fs)
    expect(srv.length).toBeGreaterThan(40)
    expect(app.slice(0, srv.length)).toEqual(srv)
    expect(fs.textContent).toContain(`가게${OPENINGS_FS_CARDS - 1}`); expect(fs.textContent).not.toContain(`${OPENINGS_FS_CARDS}길`)
    expect(get).not.toHaveBeenCalled()
  })
  it('가게 이름의 꺾쇠가 글자로만 나온다', () => {
    expect(dom(buildNewOpeningsFirstScreen(json, LOADER)).querySelector('b')).toBeNull()
  })
  it.each([null, '{깨진', '{"success":false}'])('시드 없음(%s): 제목 · 소개 · 칩 자리만 그리고 로더를 둔다', (bad) => {
    const html = buildNewOpeningsFirstScreen(bad, LOADER)
    expect(html).toContain('우리 동네 새 가게</h1>'); expect(html).toContain('mt-5 h-10'); expect(html).toContain('min-height:34dvh')
  })
  it('시드가 없으면 앱이 같은 주소로 요청하고, 지역을 누르면 그 지역을 받는다', async () => {
    get.mockResolvedValue({ data: SEED })
    const r = render(<NewOpeningsPage />)
    await act(async () => {})
    expect(get.mock.calls[0][0]).toBe(OPENINGS_SEED_PATH)
    await act(async () => { r.getByText('제주 48').click() })
    expect(get.mock.calls[1][0]).toBe(`${OPENINGS_SEED_PATH}&region=${encodeURIComponent('제주')}`)
  })
})

describe('배선', () => {
  const W = readFileSync('src/worker/index.ts', 'utf8')
  it('워커가 시드를 받아 그린다 · 차가운 응답은 마감에서 놓는다', () => {
    expect(W).toContain("ssrTarget = { slot: 'OPENINGS', path: OPENINGS_SEED_PATH }")
    expect(W).toContain("ssrTarget.slot === 'OPENINGS' ? withSeedDeadline(seedP, OPENINGS_SEED_DEADLINE_MS)")
    expect(W).toContain('buildNewOpeningsFirstScreen(ssrPayload, urdealLoaderHtml')
  })
  it('폰 · PC 모두 첫 화면 CSS 를 싣는다', () => {
    const PC = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36'
    const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'
    expect(firstScreenApplies('/new-openings', PHONE)).toBe(true); expect(firstScreenApplies('/new-openings', PC)).toBe(true)
    expect(criticalSurfaceOf('/new-openings')).toBe('newOpenings')
  })
})
