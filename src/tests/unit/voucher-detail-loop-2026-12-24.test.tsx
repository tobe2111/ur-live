// @vitest-environment jsdom
/**
 * 🔁 간단 등록 ↔ 마이 고리 (2026-12-21 ~ 12-24 라이브)
 *   '숙박 이용권 만들기'·'더 자세히 등록하기' → 마이 → 다시 간단 등록. 숙박·생활 이용권을 올릴 길이 없었다. 에러 0건이라 아무도 몰랐다.
 *   ⚠️ 못 막는 것: 자세한 화면 안의 저장 실패(그건 위저드 시험의 일).
 */
import { describe, it, expect } from 'vitest'
import { readCode } from '../helpers/source-text'
import { wantsDetailedVoucher, readToolParam, sellerEntryRedirect } from '@/lib/seller-deep-link'

/** 화면이 거는 주소가 마이에 도착했을 때 읽는 값 — 실제 이동 두 번을 그대로 따라간다. */
const arrive = (href: string) => {
  const [p, q] = href.split('?')
  localStorage.setItem('user_id', '1')
  const my = sellerEntryRedirect(p, q ? `?${q}` : '')!
  return readToolParam(my.slice(my.indexOf('?')))!
}

describe('자세한 등록 화면에 실제로 닿는다', () => {
  it('🔴 간단 등록이 거는 링크는 전부 자세한 화면으로 — 되돌아오지 않는다', () => {
    const links = [...readCode('src/pages/store-new/FirstVoucherPage.tsx').matchAll(/to=\{`(\/seller\/meal-voucher\/new[^`]*)`\}/g)].map((m) => m[1])
    expect(links.length).toBe(2)
    for (const kind of ['stay_voucher', 'home_voucher', 'meal_voucher']) {
      for (const l of links) expect(wantsDetailedVoucher(arrive(l.replace('${kind}', kind))), `${l} (${kind})`).toBe(true)
    }
  })
  it('재발행(copyFrom)도 자세한 화면 · 맨 주소는 간단 등록 그대로 · 다른 화면은 상관없다', () => {
    expect(wantsDetailedVoucher(arrive('/seller/meal-voucher/new?copyFrom=3'))).toBe(true)
    expect(wantsDetailedVoucher(arrive('/seller/meal-voucher/new'))).toBe(false)
    expect(wantsDetailedVoucher(arrive('/seller/meal-voucher/new?from=my'))).toBe(false)
    expect(wantsDetailedVoucher('/seller/orders?category=x')).toBe(false)
  })
  it('마이와 에이전시 콘솔이 둘 다 이 판정을 쓴다', () => {
    expect(readCode('src/pages/user-profile/SellerSection.tsx')).toContain("own === 'voucherNew' && !wantsDetailedVoucher(p)")
    expect(readCode('src/pages/agency-console/AgencyStorePlate.tsx')).toContain('initialPath && !wantsDetailedVoucher(initialPath) ? ownPathFor(initialPath) : null')
  })
})
