/** 👤 마이에서 들어가는 화면은 PC 에서 전부 같은 틀(상단 네비 + 넓은 화면) (2026-12-25 "계속 개선"). */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import { isFullBleedPcPath } from '@/shared/pc-fullbleed'
import { consumerChromeHiddenByPath } from '@/lib/consumer-chrome'
import { MY_SUB_PAGES } from '@/shared/my-sub-pages'
import { stayTabs } from '@/pages/stay-detail/stay-tabs'
import { stripComments } from '../helpers/source-text'

const code = (p: string) => stripComments(fs.readFileSync(p, 'utf8'))
const PAGES: Record<string, string> = {
  '/my-orders': 'MyOrdersPage', '/my-coupons': 'MyCouponsPage', '/my-reviews': 'MyReviewsPage', '/my-stays': 'MyStaysPage',
  '/my-deal-history': 'MyDealHistoryPage', '/my/follows': 'MyFollowsPage', '/my-returns': 'MyReturnsPage', '/my-appointments': 'MyAppointmentsPage',
  '/mypage/addresses': 'AddressManagementPage', '/my/digital': 'MyDigitalLibraryPage', '/account/delete-warning': 'AccountDeleteWarningPage',
}

describe('마이 하위 화면의 PC 틀', () => {
  it.each([...new Set(['/user/profile', '/mypage', '/mypage/wishlist', ...Object.keys(MY_SUB_PAGES), ...Object.keys(PAGES)])].map((p) => [p]))('%s: 폰 액자가 아니고 상단 네비가 뜬다', (p) => {
    expect(isFullBleedPcPath(p)).toBe(true)
    expect(consumerChromeHiddenByPath(p)).toBe(false)
  })
  it.each(Object.entries(PAGES))('%s: 풀어도 안 퍼지고(가운데 정렬) 사라지는 하단 바가 없다', (_p, f) => {
    const s = code(`src/pages/${f}.tsx`)
    expect(s).toContain('ur-content-narrow') // 머리줄 제목과 같은 폭
    expect(s, '본문이 제목보다 넓으면 왼쪽 줄이 어긋난다').not.toMatch(/ur-content-(medium|wide)|max-w-3xl/)
    expect(s).not.toContain('app-frame-bar')
  })
})

it('배송지가 0곳이면 추가 버튼은 하나 · 빈 화면은 공용 조각', () => {
  const s = code('src/pages/AddressManagementPage.tsx')
  expect(s).toContain('{addresses.length > 0 && <div')
  expect(s).toContain("<ListEmpty title={t('address.empty')}")
  expect(s).toContain("<SubPageHeader title={t('address.title')}")
})
it('숙소 상세 탭은 두 글자씩(320px 폰에서 옆 탭과 붙지 않게)', () => {
  for (const t of stayTabs({ intro: true, map: true })) expect(t.label.length, t.label).toBeLessThanOrEqual(2)
})
