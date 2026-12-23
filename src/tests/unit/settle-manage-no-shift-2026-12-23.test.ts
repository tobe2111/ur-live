/** 📏 소개비·유어샵 관리 — 늦게 온 내용이 읽던 줄을 밀지 않는다 (2026-12-23 라이브 실측 0.052 · 0.014, 기준 0.005) */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const read = (p: string) => readFileSync(p, 'utf8')

describe('📏 늦게 온 내용이 아래를 밀지 않는다', () => {
  it('소개비: 협업 목록이 정해진 뒤에 아래 구역을 그린다(실패해도 그린다)', () => {
    const page = read('src/pages/InfluencerSettlementPage.tsx')
    expect(page.indexOf('{dealsReady && <>')).toBeGreaterThan(0)
    expect(page.indexOf('{dealsReady && <>')).toBeLessThan(page.indexOf('<SectionTitle>받는 곳</SectionTitle>'))
    const deals = read('src/pages/influencer-settlement/DealsAndCodesSection.tsx')
    expect(deals).toContain("if (state !== 'loading') onReady?.()")
  })
  it('유어샵 관리: 판매 안내가 올 자리를 먼저 잡는다', () => {
    expect(read('src/pages/curator-page/SellOwnProductsCTA.tsx')).toMatch(/if \(loading\) return <div className="h-24"/)
    expect(read('src/pages/UShopManagePage.tsx')).toContain('<Suspense fallback={<div className="h-24"')
  })
})
