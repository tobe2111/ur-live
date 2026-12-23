/**
 * 🖥️ PC 홈 상단 네비 서버 렌더 (2026-11-12 대표 PC 캡처 "아직 느리네" — 맨 위 줄이 1초 남짓 빈 흰 줄).
 *   서버가 로고·검색창·둘째 줄 메뉴 글자를 그린다. 앱이 켜지면 `DesktopTopNav` 가 통째로 바꾸므로
 *   **같은 클래스·같은 순서·같은 라벨**이어야 그 순간 글자가 옆으로 튀지 않는다.
 *   고정: ① 클래스 SSOT 가 DesktopTopNav 소스와 글자 그대로 같다 ② 서비스 5 + 딜 카테고리 전부(생활 포함 → /life)
 *   ③ 홈·전체 두 개만 켜짐 점 ④ 아이콘 자리 w-4 h-4 ⑤ 로고는 UrDealLogo 20 비율 ⑥ 첫 화면이 실제로 그 두 줄을 담는다.
 *   못 보는 것: 픽셀 폭(아이콘 칸은 같은 크기라 같다고 본다 — 라이브 CLS 로 잰다) · 우측 아이콘(장바구니·계정)은 안 그린다.
 */
import { describe, it, expect } from 'vitest'
import { readRaw } from '../helpers/source-text'
import { PC_TOPNAV_CLS, PC_TOPNAV_SERVICES, PC_TOPNAV_SEARCH_PLACEHOLDER } from '@/shared/pc-topnav-first'
import { buildPcHomeFirstScreen } from '@/worker/utils/pc-home-first-screen'
import { pcTopNavRowsHtml } from '@/worker/utils/pc-topnav-first-screen'
import { DEAL_CAT_LABELS } from '@/shared/deal-cats'

const NAV = readRaw('src/components/main/DesktopTopNav.tsx')
const [row1, row2] = pcTopNavRowsHtml('/').split('\u0000')

describe('① 클래스가 앱 헤더와 같다', () => {
  for (const [k, v] of Object.entries(PC_TOPNAV_CLS)) it(k, () => expect(NAV).toContain(v))
  it('검색 문구도 같다', () => expect(NAV).toContain(PC_TOPNAV_SEARCH_PLACEHOLDER))
})

describe('② 항목 · ③ 켜짐 · ④ 아이콘 자리', () => {
  const d = document.createElement('div'); d.innerHTML = row2
  const links = Array.from(d.querySelectorAll('nav a'))
  // 🔎 2026-12-24 시안 1 — 홈 '전체' 는 찾기 창 바로 밑에 같은 종류 버튼이 크게 있어 이 줄에서 뺀다. 다른 주소에는 그대로 있다.
  const o = document.createElement('div'); o.innerHTML = pcTopNavRowsHtml('/blog').split('\u0000')[1]
  const other = Array.from(o.querySelectorAll('nav a'))
  it('홈은 서비스만 · 다른 화면은 서비스 + 딜 카테고리 전부, 앱과 같은 순서', () => {
    expect(links.map((a) => a.textContent)).toEqual(PC_TOPNAV_SERVICES.map((x) => x.label))
    expect(other.map((a) => a.textContent)).toEqual([...PC_TOPNAV_SERVICES.map((x) => x.label), ...DEAL_CAT_LABELS.map((x) => x.label)])
    expect(NAV).toContain("const hideCatRow = hideDealCats || activeDealCat === 'all'")
  })
  it('서비스 라벨이 앱 소스에 있다', () => { for (const x of PC_TOPNAV_SERVICES) expect(NAV).toContain(`'${x.label}'`) })
  it('전체는 / · 나머지는 /?category= · 생활(열려 있으면)은 /life', () => {
    const href = (t: string) => other.find((a) => a.textContent === t)!.getAttribute('href')
    // 생활은 2026-11-12 #2342 로 닫힐 수 있다(life-closed.ts) — 있으면 /life, 없으면 서버도 안 그린다(DEAL_CAT_LABELS 를 같이 쓴다).
    if (other.some((a) => a.textContent === '생활')) expect(href('생활')).toBe('/life')
    expect(href('전체')).toBe('/'); expect(href('식사')).toBe('/?category=meal_voucher')
  })
  it('켜짐 점은 홈 하나뿐', () => {
    const on = links.filter((a) => a.querySelector('span[class*="bg-brand"]')).map((a) => a.textContent)
    expect(on).toEqual(['홈'])
  })
  it('모든 항목에 w-4 h-4 아이콘 자리', () => { for (const a of other) expect(a.firstElementChild!.getAttribute('class')).toBe('w-4 h-4') })
  it('구분선 — 홈 0 · 다른 화면 1', () => { expect(d.querySelectorAll(`span.w-px`).length).toBe(0); expect(o.querySelectorAll(`span.w-px`).length).toBe(1) })
})

describe('⑤ 로고 · ⑥ 첫 화면에 실린다', () => {
  it('로고 20px · 점 3.6px', () => { expect(row1).toContain('font-size:20px'); expect(row1).toContain('width:3.6px;height:3.6px') })
  it('검색창이 있다', () => expect(row1).toContain(`placeholder="${PC_TOPNAV_SEARCH_PLACEHOLDER}"`))
  it('첫 화면 HTML 이 두 줄을 담는다', () => {
    const html = buildPcHomeFirstScreen('<i>l</i>')
    expect(html).toContain(row1); expect(html).toContain(row2)
  })
})
