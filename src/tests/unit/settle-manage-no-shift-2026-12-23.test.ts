/** 📏 소개비·유어샵 관리 — 늦게 온 내용이 읽던 줄을 밀지 않는다 (2026-12-23 라이브 실측 0.052 · 0.014, 기준 0.005) */
import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'

const read = (p: string) => readFileSync(p, 'utf8')

describe('📏 늦게 온 내용이 아래를 밀지 않는다', () => {
  it('소개비: 협업 목록이 정해진 뒤에 아래 구역을 그린다(실패해도 그린다)', () => {
    const page = read('src/pages/InfluencerSettlementPage.tsx')
    expect(page.indexOf('{dealsReady && <>')).toBeGreaterThan(0)
    expect(page.indexOf('{dealsReady && <>')).toBeLessThan(page.indexOf('<SectionTitle>받는 곳</SectionTitle>'))
    const deals = read('src/pages/influencer-settlement/DealsAndCodesSection.tsx')
    expect(deals).toContain("if (state !== 'loading') onReady?.()")
  })
  it('유어샵 관리: 늦게 끼어들던 판매 안내가 없다(2026-12-26 — 마이의 내 가게와 같은 일이라 뺐다)', () => {
    expect(read('src/pages/UShopManagePage.tsx')).not.toContain('SellOwnProductsCTA')
    expect(existsSync('src/pages/curator-page/SellOwnProductsCTA.tsx')).toBe(false)
  })
})
