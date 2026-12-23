// @vitest-environment jsdom
/**
 * 🧭 `/introduce` 첫 화면을 서버가 그린다 (2026-12-23). 라이브 실측(폰 4G · CPU 4배): 첫 글자 1.6~2.7초.
 * 못 보는 것: 라이브의 실제 시각. 배포 뒤 `measure-live-vitals /introduce` 로 잰다.
 */
import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
vi.mock('@/lib/api', () => ({ default: { get: vi.fn().mockResolvedValue({ data: { success: false } }) } }))
vi.mock('@/components/SEO', () => ({ default: () => null }))
import IntroducePage from '@/pages/IntroducePage'
import { buildLandingFirstScreen } from '@/worker/utils/landing-first-screen'
import { criticalSurfaceOf, firstScreenApplies } from '@/worker/utils/css-first-boot'

const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'
const shape = (el: Element | null) => el && [el.className, el.textContent?.trim()]

describe('/introduce 서버 첫 화면', () => {
  it('제목·문장·버튼·머리줄이 앱과 글자·모양까지 같다', () => {
    const app = render(<MemoryRouter><IntroducePage /></MemoryRouter>).container
    const srv = document.createElement('div'); srv.innerHTML = buildLandingFirstScreen('/introduce', '<div style="min-height:100dvh"></div>')
    for (const q of ['h1', '.ur-photo-hero-copy p', '.ur-photo-hero-copy button']) { expect(shape(srv.querySelector(q)), q).toBeTruthy(); expect(shape(srv.querySelector(q)), q).toEqual(shape(app.querySelector(q))) }
    expect(srv.querySelector('header')!.className).toBe(app.querySelector('header')!.className)
    const words = (r: Element) => [...r.querySelectorAll('header > div > div > *')].map(shape)
    expect(words(srv)).toEqual(words(app)); expect(words(srv)).toHaveLength(4)
  })
  it('첫 화면 CSS 를 받는 자격이 있다', () => { expect(firstScreenApplies('/introduce', PHONE)).toBe(true); expect(criticalSurfaceOf('/introduce')).toBe('landing') })
  it('다른 안내 화면에는 제목을 그리지 않는다(글이 움직이며 나타나 깜빡인다)', () => { expect(buildLandingFirstScreen('/about', '')).not.toContain('<h1') })
})
