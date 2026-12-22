/**
 * 📱 폰 하단 고정 버튼은 본문의 같은 버튼이 보이는 동안 숨는다 (2026-12-22 대표 "응 겹친 버튼이랑 … 모두 고쳐줘").
 */
import { describe, it, expect, afterEach, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { StickyCta } from '@/pages/landing/StickyCta'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('하단 고정 버튼', () => {
  it('본문 버튼이 보이면 숨고, 전부 지나가면 나타나고, 다시 보이면 숨는다', () => {
    let fire: (e: Array<{ target: Element; isIntersecting: boolean }>) => void = () => {}
    vi.stubGlobal('IntersectionObserver', class { constructor(cb: typeof fire) { fire = cb } observe() {} disconnect() {} })
    const { container } = render(<><div data-landing-cta id="a" /><div data-landing-cta id="b" /><StickyCta>등록</StickyCta></>)
    const bar = container.querySelector('[data-shown]')!
    const [a, b] = [container.querySelector('#a')!, container.querySelector('#b')!]
    expect(bar.getAttribute('data-shown')).toBe('false')
    act(() => fire([{ target: a, isIntersecting: true }, { target: b, isIntersecting: false }]))
    expect(bar.getAttribute('data-shown')).toBe('false')
    act(() => fire([{ target: a, isIntersecting: false }]))
    expect(bar.getAttribute('data-shown')).toBe('true')
    act(() => fire([{ target: b, isIntersecting: true }]))
    expect(bar.getAttribute('data-shown')).toBe('false')
  })
  it('숨은 동안에는 눌리지도 초점이 가지도 않는다', () => {
    expect(readFileSync('src/pages/landing/StickyCta.tsx', 'utf8')).toMatch(/data-\[shown=false\]:invisible/)
  })
  it('세 화면의 첫 버튼과 마지막 버튼에 표식이 있다', () => {
    const n = (p: string) => (readFileSync(p, 'utf8').match(/<div data-landing-cta/g) || []).length
    expect(n('src/pages/partners/PartnerHero.tsx') + n('src/pages/PartnersPage.tsx')).toBe(2)
    expect(n('src/pages/CreatorsPage.tsx')).toBe(2)
    expect(n('src/pages/AboutServicePage.tsx')).toBe(2)
  })
})
