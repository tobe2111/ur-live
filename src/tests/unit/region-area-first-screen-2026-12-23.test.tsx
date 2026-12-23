/**
 * 🗺️📊 지역 목록과 상권 리포트를 서버가 먼저 그린다 (2026-12-23 대표 "응 모두 해줘").
 *   앱을 진짜로 렌더해 서버가 그린 것과 글자·모양을 맞대 본다.
 * 못 보는 것: 라이브의 첫 글자 시각과 밀림(배포 뒤 `measure-live-vitals /region /area-report/서울`).
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, cleanup, act } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { readFileSync } from 'node:fs'

const get = vi.hoisted(() => vi.fn())
vi.mock('@/lib/api', () => ({ default: { get } }))
vi.mock('@/components/SEO', () => ({ default: () => null, breadcrumbJsonLd: () => ({}) }))
vi.mock('@/components/main/SiteFooter', () => ({ default: () => null }))
import RegionIndexPage from '@/pages/region/RegionIndexPage'
import AreaReportPage from '@/pages/AreaReportPage'
import { buildRegionHubFirstScreen } from '@/worker/utils/region-hub-first-screen'
import { buildAreaReportFirstScreen } from '@/worker/utils/area-report-first-screen'
import { areaOf, areaSeedPath } from '@/shared/area-report-page'
import { criticalSurfaceOf, firstScreenApplies } from '@/worker/utils/css-first-boot'
import { buildStaticSurfaceNoscript } from '@/worker/utils/crawler-noscript'

const LOADER = '<div style="min-height:100dvh">L</div>'
const REGIONS = { success: true, data: [
  { sido: '서울', count: 12, sigungu: [{ sigungu: '중구', count: 7, indexable: true }, { sigungu: '<b>구</b>', count: 5, indexable: true }, { sigungu: '작은구', count: 1, indexable: false }] },
  { sido: '제주', count: 2, sigungu: [] },
] }
const AREA = { success: true, region: '서울', regions: [{ k: '서울', n: 1300 }, { k: '제주', n: 4 }], totals: { opened_90d: 1300 },
  byCategory: [{ k: '일반음식점', opened_90d: 1000 }, { k: '휴게음식점', opened_90d: 300 }],
  recent: [{ biz_name: '<b>새집</b>', category: '일반음식점', uptae: '한식', addr_road: null, apv_perm_ymd: '20261222' }, { biz_name: '둘째', category: '휴게음식점', uptae: null, addr_road: null, apv_perm_ymd: null }] }
const seed = (id: string, v: unknown) => { const s = document.createElement('script'); s.id = id; s.type = 'application/json'; s.textContent = JSON.stringify(v); document.head.appendChild(s) }
const dom = (html: string) => { const d = document.createElement('div'); d.innerHTML = html; return d }
/** 글자가 있는 요소마다 [모양 | 자기 글자]. 자식 요소의 글자는 뺀다. */
const skin = (root: Element) => [...root.querySelectorAll('*')].map((e) => [e.getAttribute('class') || '', [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('')] as const).filter(([, t]) => t.trim()).map((x) => x.join('|'))
afterEach(() => { cleanup(); document.getElementById('__SSR_INITIAL_REGIONS__')?.remove(); document.getElementById('__SSR_INITIAL_AREA__')?.remove(); get.mockReset() })

const hub = () => render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><RegionIndexPage /></MemoryRouter></QueryClientProvider>).container
const area = (p: string) => render(<MemoryRouter initialEntries={[p]}><Routes><Route path="/area-report" element={<AreaReportPage />} /><Route path="/area-report/:region" element={<AreaReportPage />} /></Routes></MemoryRouter>)

describe('지역 목록', () => {
  it('서버가 그린 것 = 앱의 첫 렌더, 숫자를 다시 세거나 떠오르게 하지 않는다', () => {
    seed('__SSR_INITIAL_REGIONS__', REGIONS); get.mockReturnValue(new Promise(() => {}))
    const app = hub(), fs = dom(buildRegionHubFirstScreen(JSON.stringify(REGIONS), LOADER)).querySelector('#ur-first-screen')!
    expect(skin(fs).length).toBeGreaterThan(10); expect(skin(app)).toEqual(skin(fs))
    expect(app.textContent).toContain('전국 14개'); expect(app.querySelector('.ur-ri-grid')).toBeNull(); expect(fs.querySelector('ul b')).toBeNull()
  })
  it.each([null, '{깨진'])('시드 없음(%s): 머리만 그리고 로더를 둔다', (bad) => {
    const h = buildRegionHubFirstScreen(bad, LOADER); expect(h).toContain('지역별 이용권·동네딜</h1>'); expect(h).toContain('min-height:34dvh'); expect(h).not.toContain('<section')
  })
})

describe('상권 리포트', () => {
  it.each(['/area-report/서울', '/area-report'])('서버가 그린 것 = 앱의 첫 렌더, 요청을 또 안 한다 (%s)', (p) => {
    const data = p === '/area-report' ? { success: true, regions: AREA.regions } : AREA
    seed('__SSR_INITIAL_AREA__', data)
    const app = skin(area(p).container), fs = dom(buildAreaReportFirstScreen(encodeURI(p), JSON.stringify(data), LOADER)).querySelector('#ur-first-screen')!, srv = skin(fs)
    expect(srv.length).toBeGreaterThan(4); expect(app.slice(0, srv.length)).toEqual(srv); expect(fs.querySelector('b')).toBeNull(); expect(get).not.toHaveBeenCalled()
    if (p !== '/area-report') expect(fs.textContent).toContain('1,300곳')
    if (p !== '/area-report') expect(fs.textContent).toMatch(/\d{4}\.\d\d\.\d\d까지 모은 자료예요/)
  })
  it('다른 지역의 응답은 쓰지 않고 다시 받는다. 주소는 서버와 같은 글자다', async () => {
    seed('__SSR_INITIAL_AREA__', AREA); get.mockResolvedValue({ data: { ...AREA, region: '제주' } })
    area('/area-report/제주'); await act(async () => {})
    expect(get.mock.calls[0][0]).toBe(areaSeedPath('제주'))
    expect(buildAreaReportFirstScreen(encodeURI('/area-report/제주'), JSON.stringify(AREA), LOADER)).not.toContain('새집')
  })
  it('칩을 누르면 그 지역을 받는다', async () => {
    seed('__SSR_INITIAL_AREA__', AREA); get.mockResolvedValue({ data: { ...AREA, region: '제주' } })
    const r = area('/area-report/서울'); await act(async () => { r.getByText('제주').click() })
    expect(get.mock.calls.map((c) => c[0])).toEqual([areaSeedPath('제주')]); expect(r.container.querySelector('h1')!.textContent).toBe('제주 상권 리포트')
  })
  it('주소 읽기: 목록 · 지역 · 깨진 글자 · 남의 주소', () => {
    expect([areaOf('/area-report'), areaOf('/area-report/'), areaOf(encodeURI('/area-report/서울')), areaOf('/area-report/%E0%A4%A'), areaOf('/area-reports'), areaOf('/area-report/a/b')]).toEqual(['', '', '서울', null, null, null])
  })
})

describe('배선', () => {
  const W = readFileSync('src/worker/index.ts', 'utf8')
  it('워커가 시드를 받아 그리고, 차가운 응답은 마감에서 놓는다', () => {
    expect(W).toContain("ssrTarget = { slot: 'REGIONS', path: REGION_HUB_SEED_PATH }"); expect(W).toContain("ssrTarget = { slot: 'AREA', path: areaSeedPath(areaOf(url.pathname)!) }")
    expect(W).toContain("ssrTarget.slot === 'AREA' || ssrTarget.slot === 'OPENINGS' ? withSeedDeadline(")
    expect(W).toMatch(/buildAreaReportFirstScreen\(url\.pathname, ssrPayload,.+buildRegionHubFirstScreen\(ssrPayload,/)
  })
  it('폰 · PC 모두 첫 화면 CSS 를 싣는다', () => {
    const PC = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36', PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'
    for (const [p, s] of [['/region', 'regionHub'], ['/area-report', 'areaReport'], [encodeURI('/area-report/서울'), 'areaReport']] as const) {
      expect(firstScreenApplies(p, PHONE)).toBe(true); expect(firstScreenApplies(p, PC)).toBe(true); expect(criticalSurfaceOf(p)).toBe(s)
    }
  })
  it('시드가 생겨도 검색 로봇용 문장은 종전과 같다', () => {
    expect(buildStaticSurfaceNoscript('/region', null)).toContain('지역별 이용권')
    expect(buildStaticSurfaceNoscript('/region', JSON.stringify(REGIONS))).toBe(buildStaticSurfaceNoscript('/region', null))
    expect(buildStaticSurfaceNoscript('/area-report', JSON.stringify(AREA))).toBe(buildStaticSurfaceNoscript('/area-report', null))
  })
})
