/**
 * 📸 마이는 마지막에 본 내 화면부터 (2026-12-23) — 배경은 `shared/my-snapshot.ts`.
 *
 * 못 막는 것: 실제 첫 그림 시각·밀림(라이브 실측 몫) · 워커가 응답에 스크립트를 싣는 순간(배선 문자열만 본다).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { useRef } from 'react'
import { agencyMyTarget, mySnapshotBootScript, ownerMyTarget } from '@/worker/utils/my-snapshot-boot'
import { MY_SNAP_KEY, MY_SNAP_MAX_AGE_MS, mySnapOwner, type MySnap } from '@/shared/my-snapshot'
import { sellerEntryRedirect } from '@/lib/seller-deep-link'
import { agencyMyPath, clearAgencySession } from '@/pages/agency-console/agency-api'
import { clearAuthData } from '@/utils/auth'
import { useMySnapshot, HOLD_MAX_MS, TOOL_Z } from '@/pages/user-profile/useMySnapshot'
import { buildSnapshotHtml, saveMySnapshot } from '@/pages/user-profile/my-snapshot-save'
import { Z } from '@/constants/z-index'
import { captureBootFirstScreen } from '@/lib/boot-first-screen'
import { readCode } from '../helpers/source-text'

const jwt = (claims: object) => `h.${btoa(JSON.stringify(claims)).replace(/=+$/, '')}.s`
const OWNER = { user_id: '60', seller_token: jwt({ seller_id: 35 }) }
const AGENCY = { agency_console_token: 'aaa.bbb.0123456789abcdefXYZ' }
const put = (o: Record<string, string>) => { for (const k in o) localStorage.setItem(k, o[k]) }
const snap = (o: Partial<MySnap> = {}): MySnap => ({ w: mySnapOwner('60', ''), t: Date.now(), h: 700, html: '<p>내 화면</p>', ...o })

/** 서버가 그린 문서에서 스크립트를 돌린다. */
function boot(url: string, opts: Parameters<typeof mySnapshotBootScript>[1] = {}, root = '<div id="ur-first-screen">반가워요!</div><div style="min-height:100dvh">로더</div>') {
  window.history.replaceState(null, '', url)
  document.head.innerHTML = ''
  document.body.innerHTML = `<div id="root">${root}</div>`
  const src = mySnapshotBootScript('n', opts).replace(/^<script nonce="n">|<\/script>$/g, '')
  new Function('location', src)(loc)
  return document.getElementById('root')!
}

// 시험 준비 파일이 `window.location` 을 고정 객체로 바꿔 둔다 — 주소 이동이 실제로 반영되는 것으로 갈아 끼운다.
const loc = { pathname: '/', search: '', hash: '', href: '', origin: 'https://urdeal.kr' }
beforeEach(() => {
  Object.defineProperty(window, 'location', { value: loc, writable: true, configurable: true })
  vi.spyOn(window.history, 'replaceState').mockImplementation((_a, _b, u) => {
    const [p, q] = String(u).split('?'); loc.pathname = p; loc.search = q ? `?${q}` : ''
  })
  window.history.replaceState(null, '', '/')
  localStorage.clear(); sessionStorage.clear(); cleanup(); document.body.innerHTML = ''
  Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true })
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('① 로그인 전 화면이 로그인한 사람에게 안 보인다', () => {
  it('에이전시 이메일 로그인 — 저장된 화면이 없어도 "반가워요" 는 걷힌다', () => {
    put(AGENCY)
    expect(boot('/user/profile').textContent).toBe('로더')
  })
  it('이번 탭에서만 로그인한 에이전시도', () => {
    sessionStorage.setItem('agency_console_token', AGENCY.agency_console_token)
    expect(boot('/user/profile').textContent).toBe('로더')
  })
  it('로그인 흔적이 없으면 서버 화면을 그대로 둔다', () => {
    localStorage.setItem(MY_SNAP_KEY, JSON.stringify(snap()))
    expect(boot('/user/profile').textContent).toContain('반가워요!')
  })
})

describe('② 마지막 화면은 그 사람 것일 때만', () => {
  it('같은 사람이면 바로 뜬다', () => {
    put(OWNER); localStorage.setItem(MY_SNAP_KEY, JSON.stringify(snap()))
    const n = boot('/user/profile').querySelector<HTMLElement>('#ur-first-screen')!
    expect(n.textContent).toBe('내 화면')
    expect(n.dataset.snap).toBe('700')
  })
  it.each([
    ['다른 손님', snap({ w: mySnapOwner('61', '') })],
    ['에이전시 로그인이 달라짐', snap({ w: mySnapOwner('60', 'x'.repeat(20)) })],
    ['오래됨', snap({ t: Date.now() - MY_SNAP_MAX_AGE_MS - 1000 })],
  ])('%s 이면 안 뜬다', (_n, s) => {
    put(OWNER); localStorage.setItem(MY_SNAP_KEY, JSON.stringify(s))
    expect(boot('/user/profile').textContent).toBe('로더')
  })
  it('PC 폭이면 안 뜬다', () => {
    Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true })
    put(OWNER); localStorage.setItem(MY_SNAP_KEY, JSON.stringify(snap()))
    expect(boot('/user/profile').textContent).toBe('로더')
  })
  it('앱 CSS 가 아직이면 기다렸다가 띄운다', () => {
    put(OWNER); localStorage.setItem(MY_SNAP_KEY, JSON.stringify(snap()))
    const real = document.querySelector.bind(document)
    const link = document.createElement('link'); link.media = 'print'
    vi.spyOn(document, 'querySelector').mockImplementation((s: string) => (s.includes('/assets/index-') ? link : real(s)))
    const root = boot('/user/profile')
    expect(root.textContent).toBe('로더')
    Object.defineProperty(link, 'sheet', { value: {} }); link.media = 'all'
    document.dispatchEvent(new Event('load'))
    expect(root.textContent).toBe('내 화면')
  })
  it('로그아웃하면 지운다 — 손님·사장님·에이전시 어느 쪽이든', () => {
    for (const out of [() => clearAuthData('user'), () => clearAuthData('seller'), clearAgencySession]) {
      localStorage.setItem(MY_SNAP_KEY, 'x'); out()
      expect(localStorage.getItem(MY_SNAP_KEY)).toBeNull()
    }
  })
})

describe('③ 저장하는 것', () => {
  const page = (html: string) => { const d = document.createElement('div'); d.innerHTML = html; document.body.appendChild(d); return d }
  const shownText = (html: string) => {
    const d = document.createElement('div'); d.innerHTML = html
    d.querySelectorAll('style').forEach((x) => x.remove())
    d.querySelectorAll<HTMLElement>('*').forEach((x) => { if (x.style.visibility === 'hidden') x.remove() })
    return d.textContent
  }
  it('숫자가 든 값은 안 보인다 — 단위만 남지도 않고, 이름은 남는다', () => {
    const d = page('<button><span>오늘 매출</span><span><b>12,300</b>원</span></button><button><span>내 이용권</span><span>3장</span></button><p>가게 이름</p>')
    expect(shownText(buildSnapshotHtml(d, null))).toBe('오늘 매출내 이용권가게 이름')
  })
  it('스크립트·id·이벤트·열린 창은 안 담는다', () => {
    const d = page('<i id="a" onclick="x()">가</i><script>x()</scr' + 'ipt><div role="dialog">창</div>')
    const h = buildSnapshotHtml(d, null)
    expect(h).not.toMatch(/<script|onclick|id="a"|창/)
  })
  it('저장한 것을 그대로 다시 띄운다(누구 것인지 적는 법이 양쪽 같다)', () => {
    put({ ...OWNER, ...AGENCY }); window.history.replaceState(null, '', '/user/profile')
    expect(saveMySnapshot(page('<p>우리 가게</p>'))).toBe(true)
    expect(boot('/user/profile').textContent).toContain('우리 가게')
  })
  it('마이가 아닌 주소 · 창이 열린 채 · 로그인 없음 이면 저장하지 않는다', () => {
    const d = page('<p>가</p>')
    window.history.replaceState(null, '', '/user/profile'); expect(saveMySnapshot(d)).toBe(false)
    put(OWNER); window.history.replaceState(null, '', '/map'); expect(saveMySnapshot(d)).toBe(false)
    window.history.replaceState(null, '', '/user/profile')
    const w = page('<div role="dialog"></div>'); expect(saveMySnapshot(d)).toBe(false); w.remove()
    expect(saveMySnapshot(d)).toBe(true)
  })
})

describe('④ 사장님·에이전시 주소는 처음부터 그 화면이다', () => {
  const PATHS = ['/seller', '/seller/dashboard', '/seller/more', '/seller/orders', '/seller/analytics', '/seller/business-info?tab=bank', '/seller/meal-voucher/new', '/seller/scan', '/seller/youtube/callback']
  it.each(PATHS)('%s — 서버 판정이 앱의 이동과 같다', (p) => {
    put(OWNER)
    const [path, q] = p.split('?'); const search = q ? `?${q}` : ''
    const app = sellerEntryRedirect(path, search)
    const mine = ownerMyTarget(path, search, true)
    if (app?.startsWith('/user/profile')) expect(mine).toBe(app)
    else expect(mine).toBeNull()
  })
  it('로그인·가입 화면과 비로그인은 손대지 않는다', () => {
    for (const p of ['/seller/login', '/seller/register', '/seller/register/supplier', '/seller/signup', '/seller/forgot-password', '/seller/reset-password', '/seller/waiting']) expect(ownerMyTarget(p, '', true), p).toBeNull()
    expect(ownerMyTarget('/seller/orders', '', false)).toBeNull()
  })
  it.each([[''], ['?tool=%2Fseller%2Forders']])('/agency%s — 앱과 같은 도착지', (s) => {
    expect(agencyMyTarget('/agency', s)).toBe(agencyMyPath(new URLSearchParams(s).get('tool')))
    expect(agencyMyTarget('/agency/login', s)).toBeNull()
  })
  it('열 화면이 있으면 마이가 아니라 그 화면의 틀(←)이 뜬다', () => {
    put(OWNER); localStorage.setItem(MY_SNAP_KEY, JSON.stringify(snap()))
    const target = ownerMyTarget('/seller/orders', '', true)
    const root = boot('/seller/orders', { target })
    expect(window.location.pathname + window.location.search).toBe(target)
    expect(root.querySelector('#ur-first-screen[data-snap="tool"] header svg')).toBeTruthy()
    expect(root.textContent).toBe('로더')
  })
  it('에이전시 직원 좌석이면 주소를 안 바꾼다(콘솔로 간다)', () => {
    put({ ...OWNER, seller_token: jwt({ seller_id: 35, agency_staff_id: 4 }) })
    boot('/seller/orders', { target: '/user/profile?tool=x' })
    expect(window.location.pathname).toBe('/seller/orders')
  })
  it('에이전시 로그인이 없으면 /agency 를 안 바꾼다(로그인 화면으로 간다)', () => {
    put(OWNER); boot('/agency', { agencyTarget: '/user/profile' })
    expect(window.location.pathname).toBe('/agency')
  })
  it('화면 코드는 그 사람 것만 미리 받는다', () => {
    const o = { owner: ['/o.js'], agency: ['/a.js'] }
    const got = () => [...document.head.querySelectorAll('link')].map((l) => l.getAttribute('href'))
    put(OWNER); boot('/user/profile', o); expect(got()).toEqual(['/o.js'])
    localStorage.clear(); put(AGENCY); boot('/user/profile', o); expect(got()).toEqual(['/a.js'])
    localStorage.clear(); put({ user_id: '9' }); boot('/user/profile', o); expect(got()).toEqual([])
  })
})

describe('⑤ 앱으로 바뀌는 순간', () => {
  function Page({ settled }: { settled: boolean }) {
    const ref = useRef<HTMLDivElement | null>(null)
    useMySnapshot(ref, settled)
    return <div ref={ref}>새 화면</div>
  }
  const start = (url: string, opts = {}) => {
    put(OWNER); localStorage.setItem(MY_SNAP_KEY, JSON.stringify(snap({ h: 0 })))
    boot(url, opts); captureBootFirstScreen()
  }
  const left = () => document.getElementById('ur-first-screen')
  it('다 올 때까지 덮고 있다가, 다 오면 걷는다', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout'] })
    start('/user/profile')
    const { rerender } = render(<Page settled={false} />)
    act(() => { vi.advanceTimersByTime(300) }); expect(left(), '덜 온 화면이 드러났다').toBeTruthy()
    rerender(<Page settled />)
    act(() => { vi.advanceTimersByTime(100) }); expect(left()).toBeNull()
  })
  it('안 와도 정해진 시간 뒤엔 걷는다', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout'] })
    start('/user/profile'); render(<Page settled={false} />)
    act(() => { vi.advanceTimersByTime(HOLD_MAX_MS + 100) }); expect(left()).toBeNull()
  })
  it('열 화면이 뜨는 순간 틀을 걷는다 — 그 전엔 주소가 지워져도 붙든다', async () => {
    start('/seller/orders', { target: '/user/profile?tool=%2Fseller%2Forders' })
    render(<Page settled />)
    window.history.replaceState(null, '', '/user/profile')
    await new Promise((r) => setTimeout(r, 900)); expect(left(), '마이가 스쳐 지나간다').toBeTruthy()
    const p = document.createElement('div'); p.setAttribute('data-full-page', ''); document.body.appendChild(p)
    await new Promise((r) => setTimeout(r, 20)); expect(left()).toBeNull()
    expect(p.style.animation).toContain('none')
  })
})

describe('⑤-2 켜지는 동안 바탕색이 안 바뀐다', () => {
  const paint = async (pc: boolean, dark: boolean) => {
    localStorage.setItem('ur_theme_mode_v1', dark ? 'dark' : 'light')
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('min-width: 1024px') ? pc : false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }))
    vi.resetModules(); await import('@/shared/stores/useTheme')
    vi.unstubAllGlobals()
    return document.body.style.backgroundColor
  }
  it('폰은 화면과 같은 색 · PC 만 액자 바깥 회색', async () => {
    expect(await paint(false, false)).toBe('var(--bg)')
    expect(await paint(false, true)).toBe('var(--bg)')
    expect(await paint(true, false)).toBe('rgb(233, 235, 239)')
    expect(await paint(true, true)).toBe('rgb(12, 13, 16)')
  })
})

describe('⑥ 배선', () => {
  it('사장님은 가게 칸 코드까지 온 뒤에 마이를 그린다', () => {
    expect(readCode('src/App.tsx')).toMatch(/import\('\.\/pages\/UserProfilePage'\)\.then\(\(m\) => m\.sellerSectionReady\(\)\.then\(\(\) => m\)\)/)
  })
  it('틀은 열린 화면 바로 아래에 선다', () => { expect(Number(TOOL_Z)).toBe(Z.SHEET_BODY - 1) })
  const w = readCode('src/worker/index.ts')
  it('워커 세 갈래 — 로그인한 마이(+사장님 주소) · 로그인 전 마이 · /agency', () => {
    expect(w).toMatch(/authed && viewPath === MY_PATHNAME\) \{ const mySnap = mySnapshotBootScript\(nonce, \{ target: myTarget, owner: MY_DEVICE_CHUNKS\.owner, agency: MY_DEVICE_CHUNKS\.agency \}\)/)
    expect(w).toMatch(/viewPath === MY_PATHNAME \? mySnapshotBootScript\(nonce, \{ agency: MY_DEVICE_CHUNKS\.agency \}\)/)
    expect(w).toMatch(/url\.pathname === '\/agency' \? mySnapshotBootScript\(nonce, \{ agencyTarget:/)
  })
  it('두 화면이 저장하고, 아래 탭도 함께 담긴다', () => {
    expect(readCode('src/pages/UserProfilePage.tsx')).toMatch(/useMySnapshot\(pageRef, !sellerSeats\.loading/)
    expect(readCode('src/pages/agency-console/AgencyMyPage.tsx')).toContain('useMySnapshot(pageRef, storesReady)')
    expect(readCode('src/components/main/BottomNav.tsx')).toContain('data-bottom-nav')
  })
})
