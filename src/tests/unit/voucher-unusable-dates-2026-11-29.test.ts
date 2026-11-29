/**
 * 🚫📅 이용권 사용 불가 날짜 + 🏪 에이전시가 맡으면 에이전시 운영(5%) — 2026-11-29
 *
 * 신고(에이전시 wangja_ppoya): ① "12월 25일만 사용처리가 안 되게 막는 기능" ③ "마진 계산기에 유어딜 10% + 에이전시 5%"
 * (휴일도 부산점이 초대 링크로 맡겼는데 채널이 direct 로 남아 있었다).
 *
 * 이 시험이 못 막는 것: 실제 D1 에서의 사용처리 흐름(배선만 본다) · 화면의 날짜 입력 UX.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  normalizeUnusableDates, serializeUnusableDates, isUnusableOn, kstDateOf,
  unusableDateLabel, upcomingUnusableDates, unusableTodayMessage, UNUSABLE_DATES_MAX,
} from '@/shared/voucher-unusable-dates'
import { channelForAgencyLink } from '@/worker/utils/agency-link-channel'
import { PLATFORM_OPERATOR_AGENCY_IDS } from '@/worker/utils/ledger-commission-policy'

const read = (p: string) => readFileSync(p, 'utf8')
// 2026-12-25 00:30 KST = 2026-12-24 15:30 UTC
const XMAS_KST_EARLY = Date.UTC(2026, 11, 24, 15, 30)
// 2026-12-24 23:59 KST = 2026-12-24 14:59 UTC
const XMAS_EVE_LATE = Date.UTC(2026, 11, 24, 14, 59)

describe('사용 불가 날짜 — 순수 규칙', () => {
  it('진짜 날짜만, 중복 없이, 오름차순', () => {
    expect(normalizeUnusableDates(['2026-12-25', 'x', '2026-02-30', '2026-12-01', '2026-12-25'])).toEqual(['2026-12-01', '2026-12-25'])
    expect(normalizeUnusableDates('2026-12-25,2026-12-24')).toEqual(['2026-12-24', '2026-12-25'])
    expect(normalizeUnusableDates(null)).toEqual([])
    expect(serializeUnusableDates(['2026-12-25', '2026-12-24'])).toBe('2026-12-24,2026-12-25')
  })
  it('개수 상한', () => {
    const many = Array.from({ length: 100 }, (_, i) => `2027-01-${String((i % 28) + 1).padStart(2, '0')}`)
    expect(normalizeUnusableDates(many).length).toBeLessThanOrEqual(UNUSABLE_DATES_MAX)
  })
  it('한국 날짜로 판정한다 — UTC 로 읽으면 크리스마스 새벽이 24일로 빠진다', () => {
    expect(kstDateOf(XMAS_KST_EARLY)).toBe('2026-12-25')
    expect(isUnusableOn(['2026-12-25'], XMAS_KST_EARLY)).toBe(true)
    expect(isUnusableOn(['2026-12-25'], XMAS_EVE_LATE)).toBe(false)
  })
  it('표시 문구', () => {
    expect(unusableDateLabel('2026-12-25', XMAS_EVE_LATE)).toBe('12월 25일')
    expect(unusableDateLabel('2027-01-01', XMAS_EVE_LATE)).toBe('2027년 1월 1일')
    expect(upcomingUnusableDates(['2026-12-01', '2026-12-25'], XMAS_EVE_LATE)).toEqual(['2026-12-25'])
    expect(unusableTodayMessage(XMAS_KST_EARLY)).toContain('12월 25일')
  })
})

describe('사용 불가 날짜 — 사용처리 문 네 곳이 모두 판정을 부른다', () => {
  it('사장님 스캔·카카오 챗봇(checkVoucherForStore)', () => {
    const src = read('src/worker/utils/voucher-seller-redeem.ts')
    const check = src.slice(src.indexOf('export async function checkVoucherForStore'), src.indexOf('export async function redeemVoucherForStore'))
    expect(check).toMatch(/unusableDateBlock\(DB, \{ productId: voucher\.product_id \}\)/)
  })
  it('손님 확인코드 셀프 사용 · 부분 사용', () => {
    const src = read('src/features/group-buy/api/group-buy-voucher.routes.ts')
    expect(src).toMatch(/unusableDateBlock\(DB, \{ code \}\)/)
    expect(src).toMatch(/unusableDateBlock\(DB, \{ productId: voucher\.product_id \}\)/)
  })
  it('사장님 설정 API 가 마운트돼 있고 소유를 본다', () => {
    expect(read('src/worker/index.ts')).toMatch(/app\.route\('\/api\/seller', sellerUnusableDatesRoutes\)/)
    const r = read('src/features/seller/api/seller-unusable-dates.routes.ts')
    expect(r).toMatch(/Number\(row\.seller_id\) !== Number\(sellerId\)/)
  })
  it('손님 상세에 날짜가 실린다(서버 → 화면)', () => {
    expect(read('src/features/group-buy/api/detail-meta-enrich.ts')).toMatch(/unusable_dates: normalizeUnusableDates/)
    expect(read('src/features/group-buy/api/group-buy-public.routes.ts')).toMatch(/unusable_dates\.length \? \{ unusable_dates \}/)
    expect(read('src/pages/GroupBuyDetailPage.tsx')).toMatch(/unusableDates=\{/)
    expect(read('src/pages/group-buy/UsageGuide.tsx')).toMatch(/data-unusable-dates-notice/)
  })
})

describe('에이전시가 맡으면 에이전시 운영(5%)', () => {
  it('일반 에이전시 → brokered · 운영사 에이전시 → 그대로', () => {
    expect(channelForAgencyLink(2)).toBe('brokered')
    for (const id of PLATFORM_OPERATOR_AGENCY_IDS) expect(channelForAgencyLink(id)).toBeNull()
  })
  it('초대 링크 [맡기기] · 대기 요청 수락(링크) · 에이전시 화면 수락 — 세 길 모두 부른다', () => {
    const inv = read('src/features/seller/api/store-agency-invite.routes.ts')
    expect(inv.match(/markStoreBrokeredForAgency\(DB, sellerId, inv\.agency_id\)/g)?.length).toBe(2)
    expect(read('src/features/agency-console/api/agency-stores.routes.ts'))
      .toMatch(/if \(to === 'active'\) await markStoreBrokeredForAgency\(DB, row\.seller_id, me\.agencyId\)/)
  })
})

describe('에이전시 이름을 바꾸면 마이 제목도 바뀐다(저장된 프로필 갱신)', () => {
  it('로그인 때 저장한 옛 이름을 서버 최신값으로 덮는다', async () => {
    const { refreshStoredAgencyProfile, PROFILE_KEY } = await import('@/pages/agency-console/agency-api')
    const { readAgencyProfileLite } = await import('@/lib/agency-presence')
    const staff = { id: 2, name: '현정', email: 'a@example.test', role: 'admin' }
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ staff, agency: { id: 2, name: '뽀야네 하우스' } }))
    const changed = refreshStoredAgencyProfile({ staff, agency: { id: 2, name: 'wangja_ppoya' } } as never)
    expect(changed).toBe(true)
    expect(readAgencyProfileLite()?.agencyName).toBe('wangja_ppoya')
    localStorage.removeItem(PROFILE_KEY)
  })
  it('마이 에이전시 구역이 /me 응답 뒤 그 함수를 부른다', () => {
    expect(read('src/pages/agency-console/AgencySection.tsx')).toMatch(/refreshStoredAgencyProfile\(\{ staff: m\.data\.staff, agency: m\.data\.agency \}\)/)
  })
})
