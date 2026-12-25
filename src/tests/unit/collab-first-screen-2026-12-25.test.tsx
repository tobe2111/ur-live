/**
 * 🤝 소개비 제안 · 협업 코드 — 서버 첫 화면 = 앱 첫 렌더 (2026-12-25).
 *   앱을 진짜로 렌더해 태그·클래스·글자를 통째로 맞대 본다.
 * 못 보는 것: 라이브의 첫 글자 시각과 밀림(배포 뒤 `measure-live-vitals /i/join/<코드>`).
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import { readCode } from '../helpers/source-text'

const seedOf = vi.hoisted(() => ({ value: null as unknown, logged: false }))
vi.mock('@/lib/api', () => ({ default: { get: () => new Promise(() => {}), post: () => new Promise(() => {}) } }))
vi.mock('@/pages/link-landing/collab-seed', () => ({ readCollabSeed: () => seedOf.value }))
vi.mock('@/utils/auth', async (o) => ({ ...(await o<Record<string, unknown>>()), isLoggedInSync: () => seedOf.logged }))
import InfluencerJoinPage from '@/pages/InfluencerJoinPage'
import InfluencerOfferAcceptPage from '@/pages/InfluencerOfferAcceptPage'
import { buildCollabFirstScreen } from '@/worker/utils/collab-first-screen'
import { criticalSurfaceOf, firstScreenApplies } from '@/worker/utils/css-first-boot'

const JOIN = { code: 'AB3K', seller_id: 1, seller_name: '해운대 <b>고깃집</b>', address: '부산 해운대구', commission_pct: 7, requires_approval: true, label: null }
const OFFER = { seller_name: '서면 네일', commission_pct: 7, product_name: '젤네일 & 케어', product_price: 16500, product_support: 'free', channels: '["인스타그램","블로그"]', message: '안녕하세요\n반가워요', status: 'pending' }
const LOADER = '<div style="min-height:100dvh">L</div>'
const json = (d: unknown) => JSON.stringify({ success: true, data: d }).replace(/</g, '\\u003c')

/** 태그·클래스·글자. 버튼은 로그인 전이면 서버가 링크로 그리므로 태그를 맞춘다. 움직임 클래스와 출발 자리는 뺀다. */
const shape = (e: Element): string => {
  const cls = (e.getAttribute('class') || '').split(/\s+/).filter((c) => c && !c.startsWith('ur-ll')).join(' ')
  const tag = cls.includes('ur-btn') ? 'cta' : e.tagName.toLowerCase()
  const kids = [...e.childNodes].map((n) => (n.nodeType === 3 ? n.textContent : n.nodeType === 1 ? shape(n as Element) : '')).join('')
  return `<${tag} ${cls}>${kids}</${tag}>`
}
const app = (path: string) => render(<HelmetProvider><MemoryRouter initialEntries={[path]}><Routes>
  <Route path="/i/join/:code" element={<InfluencerJoinPage />} /><Route path="/i/offer/:token" element={<InfluencerOfferAcceptPage />} />
</Routes></MemoryRouter></HelmetProvider>).container
const srv = (d: unknown, path: string, authed = false) => { const x = document.createElement('div'); x.innerHTML = buildCollabFirstScreen(json(d), path, LOADER, authed); return x }

beforeEach(() => { seedOf.logged = false })
afterEach(() => cleanup())

describe('서버 첫 화면 = 앱 첫 렌더', () => {
  it.each([
    ['협업 코드', '/i/join/AB3K', JOIN, false],
    ['협업 코드 · 로그인 · 주소 없음', '/i/join/AB3K', { ...JOIN, address: null, requires_approval: false }, true],
    ['제안', '/i/offer/ff', OFFER, false],
    ['제안 · 로그인 · 가격 모름 · 말 없음', '/i/offer/ff', { ...OFFER, product_price: null, channels: null, message: null, product_support: 'buy' }, true],
    ['소개비 0', '/i/join/AB3K', { ...JOIN, commission_pct: 0 }, false],
  ])('%s', (_n, path, d, authed) => {
    seedOf.value = d; seedOf.logged = authed
    const a = shape(app(path).firstElementChild!)
    const s = shape(srv(d, path, authed).querySelector('#ur-first-screen')!.firstElementChild!)
    expect(s).toBe(a)
  })
  it('이어받을 때 다시 떠오르지 않는다(깜빡임) · 이용권 그림은 움직임의 출발 자리', () => {
    seedOf.value = JOIN
    expect(app('/i/join/AB3K').querySelector('.ur-ll-in')).toBeNull()
    expect(readCode('src/pages/link-landing/LinkLanding.tsx')).toContain('@keyframes ur-ll-trip { 0% { transform: translateX(-216px); }')
    expect(srv(JOIN, '/i/join/AB3K').querySelector('svg g[style]')!.getAttribute('style')).toBe('transform:translateX(-216px)')
  })
  it('매장 이름의 꺾쇠는 글자로만', () => { expect(srv(JOIN, '/i/join/AB3K').querySelector('b')).toBeNull() })
  it('앱이 켜지기 전에 눌러도 로그인으로 간다', () => {
    expect(srv(JOIN, '/i/join/AB3K').querySelector('a.ur-btn')!.getAttribute('href')).toBe(`/login?returnUrl=${encodeURIComponent('/i/join/AB3K?auto=1')}`)
    expect(srv(OFFER, '/i/offer/ff').querySelector('a.ur-btn')!.getAttribute('href')).toBe(`/login?returnUrl=${encodeURIComponent('/i/offer/ff')}`)
  })
  it.each([[{ ...OFFER, status: 'expired' }], [{ ...OFFER, status: 'accepted' }], [null], [{ ...OFFER, seller_name: '' }]])('그릴 수 없으면 빈 값(→ 로더) %#', (d) => {
    expect(buildCollabFirstScreen(json(d), '/i/offer/ff', LOADER, false)).toBe('')
  })
})

describe('배선', () => {
  it('폰에서만 그리고 첫 화면 CSS 를 싣는다', () => {
    const PC = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36'
    const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'
    for (const p of ['/i/join/AB', '/i/offer/ff']) { expect(firstScreenApplies(p, PHONE)).toBe(true); expect(firstScreenApplies(p, PC)).toBe(false); expect(criticalSurfaceOf(p)).toBe('collab') }
    expect(readCode('src/worker/index.ts')).toContain('buildCollabFirstScreen(ssrPayload, url.pathname, urdealLoaderHtml, authed) || urdealLoaderHtml')
    expect(readCode('scripts/generate-critical-css.mjs')).toContain("collab: ['src/worker/utils/collab-first-screen.ts']")
  })
})
