/**
 * 🏡 2026-12-21 숙소 소개 탭 — 현정 *"위치 / 객실구성 / 편의시설 / 반려견 / 추가옵션 전부 다 각자 탭이 있으면 좋겠습니다"*.
 * 지키는 것: 머리줄(`[위치]`)이 둘 이상이면 탭으로 나눈다 · 하나 이하면 종전 글 한 덩어리 · 안 고른 탭 글도 DOM 에 남는다 · 상세 페이지 배선.
 *
 * ## 이 시험이 못 막는 것
 * - 폰에서 칩 줄이 보기 좋은지(라이브 측정 — 플레이가비 3126).
 */
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { splitStayIntro } from '@/pages/stay-detail/stay-intro-sections'
import StayIntroTabs from '@/pages/stay-detail/StayIntroTabs'
import { readCode } from '../helpers/source-text'

const PLAYGABI = `부산 영도, 흰여울문화마을에서 차로 10분 거리에 있는
반려견과 함께 묵는 독채예요.

[위치]
· 흰여울문화마을·태종대 차로 10분
· 부산역에서 택시 15분

[객실 구성]
· 침실 2개

[편의시설]
· 주방 가전 일체

[반려견]
· 15kg 이하 최대 2마리

[추가 옵션]
· 가든 바베큐 50,000원 (최소 2일 전 신청)`

describe('splitStayIntro', () => {
  it('플레이가비 글 → 소개 + 다섯 탭', () => {
    const s = splitStayIntro(PLAYGABI)!
    expect(s.map((x) => x.title)).toEqual(['소개', '위치', '객실 구성', '편의시설', '반려견', '추가 옵션'])
    expect(s[0].body).toMatch(/^부산 영도/)
    expect(s[1].body).toBe('· 흰여울문화마을·태종대 차로 10분\n· 부산역에서 택시 15분')
    expect(s[5].body).toMatch(/가든 바베큐 50,000원/)
  })
  it('머리줄 앞 글이 없으면 소개 탭을 안 만든다', () => {
    expect(splitStayIntro('[위치]\n가\n[객실]\n나')!.map((x) => x.title)).toEqual(['위치', '객실'])
  })
  it('머리줄이 하나 이하면 null — 종전처럼 글 한 덩어리', () => {
    expect(splitStayIntro('그냥 소개 글')).toBeNull()
    expect(splitStayIntro('소개\n[위치]\n가')).toBeNull()
    expect(splitStayIntro(null)).toBeNull()
  })
  it('문장 속 대괄호는 머리줄이 아니다', () => {
    expect(splitStayIntro('[위치] 근처 바다\n[객실] 두 개')).toBeNull()
  })
})

describe('StayIntroTabs', () => {
  const panelOf = (re: RegExp) => screen.getByText(re).closest('[role="tabpanel"]') as HTMLElement
  it('탭을 누르면 그 글이 보이고, 나머지 글도 DOM 에 남는다', () => {
    render(<StayIntroTabs sections={splitStayIntro(PLAYGABI)!} />)
    const tabs = screen.getAllByRole('tab')
    expect(tabs).toHaveLength(6)
    expect(tabs[0].getAttribute('aria-selected')).toBe('true')
    expect(panelOf(/가든 바베큐/).hidden).toBe(true)
    fireEvent.click(screen.getByRole('tab', { name: '추가 옵션' }))
    expect(panelOf(/가든 바베큐/).hidden).toBe(false)
    expect(panelOf(/흰여울문화마을·태종대/).hidden).toBe(true)
  })
  it('· 줄은 점 목록(앞 기호는 떼고 브랜드 점), 나머지는 문단', () => {
    render(<StayIntroTabs sections={splitStayIntro(PLAYGABI)!} />)
    const line = screen.getByText('흰여울문화마을·태종대 차로 10분')
    expect(line.previousElementSibling?.className).toMatch(/ur-intro-dot[^"]*bg-brand/)
  })
  it('옆으로 밀면 다음 탭, 반대로 밀면 이전 탭 — 세로 스크롤은 무시', () => {
    render(<StayIntroTabs sections={splitStayIntro(PLAYGABI)!} />)
    const area = panelOf(/부산 영도/).parentElement as HTMLElement
    const swipe = (x0: number, x1: number, y1 = 0) => {
      fireEvent.touchStart(area, { touches: [{ clientX: x0, clientY: 0 }] })
      fireEvent.touchEnd(area, { changedTouches: [{ clientX: x1, clientY: y1 }] })
    }
    const sel = () => screen.getAllByRole('tab').findIndex((t) => t.getAttribute('aria-selected') === 'true')
    swipe(300, 100); expect(sel()).toBe(1); expect(area.getAttribute('data-dir')).toBe('1')
    swipe(100, 300); expect(sel()).toBe(0); expect(area.getAttribute('data-dir')).toBe('-1')
    swipe(300, 100, 400); expect(sel()).toBe(0)
  })
  it('움직임은 줄이기 설정이면 끈다', () => {
    const src = readCode('src/pages/stay-detail/StayIntroTabs.tsx')
    expect(src).toMatch(/prefers-reduced-motion:reduce\)\{\.ur-intro-pill,\.ur-intro-tab\{transition:none!important\}\.ur-intro-panel,\.ur-intro-line,\.ur-intro-dot\{animation:none!important\}/)
  })
})

describe('상세 페이지 배선', () => {
  it('나뉘면 탭, 아니면 종전 글', () => {
    const page = readCode('src/pages/StayDetailPage.tsx')
    expect(page).toMatch(/const introSections = splitStayIntro\(stay\?\.description_full\)/)
    expect(page).toMatch(/\{introSections \? \(\s*<Suspense fallback=[\s\S]*?<StayIntroTabs sections=\{introSections\} \/>\s*<\/Suspense>\s*\) : <p [^>]*>\{stay\.description_full\}<\/p>\}/)
  })
  it('부품은 lazy — 숙소 상세 첫 화면 무게에 안 들어간다(소개는 화면 아래쪽)', () => {
    const page = readCode('src/pages/StayDetailPage.tsx')
    expect(page).toMatch(/const StayIntroTabs = lazy\(\(\) => import\('\.\/stay-detail\/StayIntroTabs'\)\)/)
    expect(page).not.toMatch(/import StayIntroTabs from/)
  })
})
