/**
 * 🎟️ 2026-12-21 대표 "화면 전체 더 쉽게" 6번 — 사장님 '이용권 등록'은 가입 때의 한 화면으로.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const R = (p: string) => readFileSync(resolve(__dirname, '../../', p), 'utf8')

describe('이용권 등록 한 화면 (2026-12-21)', () => {
  it('마이는 ?again=1 한 화면으로, 에이전시로 들어오면 종전 위저드', () => {
    const s = R('pages/user-profile/SellerSection.tsx')
    expect(s).toContain("export const SIMPLE_VOUCHER_NEW_PATH = '/store/first-voucher?again=1'")
    expect(s).toMatch(/function openVoucherNew\(from: Tool \| null\) \{\s*\n\s*if \(work\.agencyScoped\)/)
  })
  it('두 번째부터는 "새 이용권", 올리면 마이 이용권 관리로, 자세히 등록 링크', () => {
    const f = R('pages/store-new/FirstVoucherPage.tsx')
    expect(f).toContain("new URLSearchParams(location.search).get('again') === '1'")
    expect(f).toContain('· 새 이용권')
    expect(f).toContain("navigate(`${MY_PATH}?tool=${encodeURIComponent('/seller/group-buy')}`, { replace: true })")
    expect(f).toContain('data-testid="voucher-more-settings"')
    // 저장 API 는 그대로 — 같은 POST
    expect(f).toContain("api.post('/api/seller/products'")
  })
  it('위저드의 "맛집 이름" → "가게 이름"', () => {
    const ko = JSON.parse(R('../public/locales/ko/translation.json'))
    expect(ko.seller.mealVoucher.restaurantNameLabel).toBe('가게 이름')
  })
})
