/**
 * 🖥️ PC 홈 서버 첫 화면 (2026-11-09 처음 · 2026-12-24 대표 "시안 1로 하고" 로 다시 조준).
 *   두 벌(워커 HTML ↔ React `PcHomeFinder`)이 갈리면 앱이 켜질 때 화면이 튄다.
 *   고정하는 것: ① 그림·찾기 판·종류 줄의 클래스와 글자가 같다 ② 바탕·본문 상자가 `PcHomePage` 와 같다
 *   ③ 지역 이름은 쿠키 이름표, 없으면 전국 ④ 워커는 데스크톱 UA·쿼리 없음일 때만, 배너 시드가 없어도 그린다.
 *   못 보는 것: 픽셀(jsdom 레이아웃 없음) · 프로모 바가 켜진 날의 밀림(라이브로 잰다).
 */
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import PcHomeFinder from '@/pages/pc-home/PcHomeFinder'
import { buildPcHomeFirstScreen } from '@/worker/utils/pc-home-first-screen'
import { PC_HOME_FS, PC_HOME_CATS, PC_FINDER_COPY } from '@/shared/pc-home-first-screen'
import { regionHeroFor } from '@/shared/home-region-hero'
import { readRaw } from '../helpers/source-text'

const LOADER = '<div class="ur-loader" style="min-height:100dvh">loader</div>'
const NATIONAL = regionHeroFor({})
const html = buildPcHomeFirstScreen(LOADER, null, '', NATIONAL)
const server = document.createElement('div'); server.innerHTML = html
const react = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } })}><MemoryRouter><PcHomeFinder region={{}} onRegionChange={() => {}} onLocate={() => {}} located={false} userLoc={null} nearKey="" price={null} onSearch={() => {}} /></MemoryRouter></QueryClientProvider>).container
const byCls = (root: Element, cls: string) => Array.from(root.querySelectorAll('*')).filter((e) => e.getAttribute('class') === cls)

describe('① 그림 · 찾기 판 · 종류 줄이 화면과 같다', () => {
  it('상자 클래스가 양쪽에 똑같이 있다', () => {
    const r = react()
    for (const k of ['top', 'scene', 'sceneImg', 'topInner', 'finder', 'finderTitle', 'finderSub', 'finderRow', 'cats'] as const) {
      expect(byCls(server, PC_HOME_FS[k]).length, `서버 ${k}`).toBe(1)
      expect(byCls(r, PC_HOME_FS[k]).length, `화면 ${k}`).toBe(1)
    }
    expect(byCls(server, PC_HOME_FS.finderCell).length).toBe(2)
    expect(byCls(r, PC_HOME_FS.finderCell).length).toBe(2)
  })
  it('그림 주소가 같다 — 고른 지역이면 제목도 그 지역을 말한다', () => {
    const src = (r: Element) => byCls(r, PC_HOME_FS.sceneImg).map((e) => e.getAttribute('src'))
    expect(src(server)).toEqual([NATIONAL!.src]); expect(src(react())).toEqual(src(server))
    expect(buildPcHomeFirstScreen(LOADER, null, '', regionHeroFor({ regionKey: '서울' }))).toContain('>서울에서 오늘 어디 갈까요?</p>')
    expect(html).toContain('>오늘 어디 갈까요?</p>')
  })
  it('제목·이름표·종류의 글자와 목적지가 같다', () => {
    const r = react()
    const txt = (root: Element, cls: string) => byCls(root, cls).map((e) => e.textContent)
    expect(txt(server, PC_HOME_FS.finderTitle)).toEqual(txt(r, PC_HOME_FS.finderTitle))
    expect(txt(server, PC_HOME_FS.finderLabel)).toEqual([PC_FINDER_COPY.region, PC_FINDER_COPY.cat, PC_FINDER_COPY.price])
    expect(txt(r, PC_HOME_FS.finderLabel)).toEqual(txt(server, PC_HOME_FS.finderLabel))
    const links = (root: Element) => byCls(root, PC_HOME_FS.cat).map((a) => [a.getAttribute('href'), a.textContent])
    expect(links(server)).toEqual(PC_HOME_CATS.map((c) => [c.to, c.label]))
    expect(links(r)).toEqual(links(server))
  })
  it('고르기 전 값도 같다 — 전국 · 전체 · 상관없어요', () => {
    for (const v of ['전국', '전체', PC_FINDER_COPY.anyPrice]) { expect(server.textContent).toContain(v); expect(react().textContent).toContain(v) }
  })
})

describe('② 바탕 · ③ 지역 이름 · ④ 워커', () => {
  it('바탕과 본문 상자가 PcHomePage 와 같다 · 로더는 아래에만', () => {
    const page = readRaw('src/pages/pc-home/PcHomePage.tsx')
    expect(page).toContain(`className="${PC_HOME_FS.field}"`)
    expect(page).toContain(PC_HOME_FS.container)
    expect(html).toContain(`<div class="${PC_HOME_FS.topnav}"><div class="${PC_HOME_FS.topnavRow1}">`)
    expect(html.startsWith('<div id="ur-first-screen"><div class="hidden md:block">')).toBe(true) // HomeRoute 의 md 분기와 같은 경계
    expect(html).toContain('min-height:34dvh')
  })
  it('쿠키 이름표가 있으면 그 동네, 글자는 이스케이프', () => {
    expect(buildPcHomeFirstScreen(LOADER, null, '동탄5동')).toContain('>동탄5동</span>')
    expect(buildPcHomeFirstScreen(LOADER, null, '<b>x')).not.toContain('<b>x')
  })
  it('워커: 데스크톱 UA · 쿼리 없음이면 언제나 — 배너 시드를 기다리지 않는다', () => {
    const w = readRaw('src/worker/index.ts')
    expect(w).toMatch(/else if \(ssrSlot === 'MAIN' && isMainPage && !url\.search && !shouldRenderMobileFirstScreen\(c\.req\.header\('user-agent'\)\)\) \{ const pcScene = regionHeroFromCookieHeader\(c\.req\.header\('cookie'\)\); const pcFirst = buildPcHomeFirstScreen\(urdealLoaderHtml, ssrExtraPayload, nearLabelFromCookieHeader\(c\.req\.header\('cookie'\)\), pcScene\)/)
  })
})
