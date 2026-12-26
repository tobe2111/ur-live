/**
 * 🧭 세 역할 화면 정리 (2026-12-23 대표 *"가게 사장님, 인플루언서, 에이전시가 헷갈릴만한 부분들 개선이 필요해. 심플하게 보여야하고, 세련되게"*
 *   + *"그리고 잘 동작하는지 봐줘야 해"*).
 * ⚠️ 못 보는 것: 실제 모양과 눌러 본 결과(렌더·라이브 점검 몫).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { render, screen } from '@testing-library/react'
import { stripComments } from '../helpers/source-text'
import { dayTimes, newSlots } from '@/pages/seller-booking-slots/model'
import { earnStep } from '@/pages/influencer-settlement/DealsAndCodesSection'
import EarnPath from '@/pages/influencer-settlement/EarnPath'

const code = (p: string) => stripComments(readFileSync(p, 'utf8'))

describe('예약 시간 — 요일·시각·간격만 고르면 시간이 만들어진다', () => {
  it('10시부터 13시까지 1시간씩은 셋, 넘치는 칸은 안 만든다', () => {
    expect(dayTimes('10:00', '13:00', 60).map((t) => t[0])).toEqual(['10:00', '11:00', '12:00'])
    expect(dayTimes('10:00', '12:30', 90)).toEqual([['10:00', '11:30']])
    expect(dayTimes('19:00', '10:00', 60)).toEqual([])
    expect(dayTimes('', '10:00', 60)).toEqual([])
  })
  it('🔴 이미 있는 시간은 다시 만들지 않는다(화면 + 서버)', () => {
    const saved = [{ id: 1, day_of_week: 1, start_time: '10:00', end_time: '11:00', capacity: 1 }]
    expect(newSlots([1, 2], [['10:00', '11:00']], 2, saved)).toEqual([{ day_of_week: 2, start_time: '10:00', end_time: '11:00', capacity: 2 }])
    expect(code('src/features/appointments/api/appointments.routes.ts')).toMatch(/WHERE NOT EXISTS \(SELECT 1 FROM product_booking_slots WHERE product_id = \?1 AND day_of_week = \?3 AND start_time = \?4 AND end_time = \?5\)/)
  })
})

describe('소개비 — 화면 하나, 지금 할 일 하나', () => {
  it('걸음은 실제 협업 상태로만 정한다 · 첫 판매가 나면 감춘다', () => {
    expect(earnStep([])).toBe(0)
    expect(earnStep([{ status: 'proposed', orders_count: 0 }])).toBe(1)
    expect(earnStep([{ status: 'active', orders_count: 0 }])).toBe(2)
    expect(earnStep([{ status: 'active', orders_count: 3 }])).toBeNull()
  })
  it('네 걸음이 다 보이고 지금 자리는 하나다', () => {
    render(<EarnPath step={1} payDay="매월 10일" />)
    for (const w of ['매장 찾기', '소개비 정하기', '링크 공유', '입금', '매월 10일']) expect(screen.getByText(w)).toBeTruthy()
    expect(document.querySelectorAll('[aria-current="step"]').length).toBe(1)
  })
  it('🔴 옛 화면 셋은 소개비로, 팔로잉은 단골로 간다', () => {
    const app = code('src/App.tsx')
    for (const p of ['/creator', '/u/me/earnings', '/user/affiliate']) expect(app, p).toContain(`<Route path="${p}" element={<Navigate to="/influencer/settlement" replace />} />`)
    expect(app).toContain('<Route path="/following" element={<Navigate to="/my/follows" replace />} />')
    for (const f of ['CuratorEarningsPage', 'AffiliatePage', 'FollowingPage']) expect(existsSync(`src/pages/${f}.tsx`), f).toBe(false)
  })
  it('🔴 매장 찾기는 요청을 받을 사장님이 있는 이용권만 낸다', () => {
    const s = code('src/features/group-buy/api/marketing/discovery.ts')
    expect(s).toContain("JOIN sellers s ON s.id = p.seller_id AND s.status = 'approved'")
    expect(s).toContain("NOT (${demoSlugSql('p')})")
  })
})

describe('이용권 담기 — 매장 이용권이 먼저, 안 파는 것은 빼고', () => {
  const s = code('src/pages/curator-page/LinkshopPinPicker.tsx')
  it('꺼진 제도(어필리에이트)의 비율은 읽지도 않는다 — 소개비는 매장과 정한 딜뿐', () => {
    expect(s).not.toMatch(/referral_commission_rate|referral_enabled|affiliateRate/)
    expect(s).toContain('p?.my_deal_pct != null ?')
  })
  it('매장 이용권이 교환권보다 앞이고, 교환권은 일부만 편다', () => {
    expect(s.indexOf('data-testid="pick-stores"')).toBeGreaterThan(0)
    expect(s.indexOf('data-testid="pick-stores"')).toBeLessThan(s.indexOf('data-testid="pick-gifts"'))
    expect(s).toContain('gifts.slice(0, GIFT_FIRST)')
  })
  it('오픈 알림만 받는 것은 빼되 이미 담은 것은 남긴다', () => expect(s).toContain('(!it.fcfs?.alert || pinMap.has(it.id))'))
})

describe('사장님 — 버튼은 눈에 보이는 곳에, 말은 사장님 말로', () => {
  it('🔴 머리줄 자리(headerRight)는 없다 — 거기 둔 버튼은 아무도 못 봤다', () => {
    expect(code('src/components/SellerLayout.tsx')).not.toContain('headerRight')
    expect(code('src/pages/SellerProspectsPage.tsx')).toContain('data-testid="prospect-add"')
    expect(code('src/pages/SellerStaysPage.tsx')).toContain('data-testid="stay-add"')
  })
  it('없어진 영입 보너스를 약속하지 않는다', () => expect(code('src/pages/SellerProspectsPage.tsx')).not.toContain('보너스'))
  it('정산 안의 판매와 사용에 만든 사람의 말이 없다', () => {
    expect(code('src/pages/user-profile/seller-section/SalesLog.tsx')).not.toMatch(/원장|entries \(|TX ID|source of truth|바우처/)
  })
  it('빠른 공구는 공구 가게가 연결된 매장에만', () => expect(code('src/pages/SellerProductsPage.tsx')).toMatch(/hasMall \? \[\{ label: '빠른 공구'/))
  it('상품 등록 — 끝난 라이브 칸이 없고 엑셀 올리기는 접혀 있다', () => {
    const s = code('src/pages/SellerProductNewPage.tsx')
    expect(s).not.toContain('seller.liveOnlyProduct')
    expect(s).toContain('!LIVE_COMMERCE_SUSPENDED && (')
    expect(s).toMatch(/<Fold title="엑셀로 한 번에 올리기"[^>]*><BulkUploadTools \/><\/Fold>/)
  })
})
