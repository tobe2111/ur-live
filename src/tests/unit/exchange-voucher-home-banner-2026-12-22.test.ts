/**
 * 🎟️ 교환권 메뉴를 숨긴 동안 홈 배너도 교환권으로 보내지 않는다 (2026-12-22 대표 "모두 고쳐줘").
 *   `/api/banners` 와 `/api/sections`(서버 첫 화면 시드)가 같은 함수를 쓰므로 한 곳에서 빠지면 둘 다 빠진다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { listActiveBanners } from '@/features/banners/api/banners.routes'
import { EXCHANGE_VOUCHER_TAB_HIDDEN } from '@/shared/feature-flags'

const rows = [
  { id: 2, banner_slot: 'strip', link_url: 'https://urdeal.kr/vouchers' },
  { id: 5, banner_slot: 'strip', link_url: '/vouchers?category=x' },
  { id: 3, banner_slot: 'strip', link_url: 'https://urdeal.kr/region/서울' },
  { id: 6, banner_slot: 'strip', link_url: null },
  { id: 8, banner_slot: 'vouchers', link_url: 'https://urdeal.kr/vouchers?category=a' },
]
const DB = { prepare: () => ({ bind: () => ({ all: async () => ({ results: rows }) }), run: async () => ({}), all: async () => ({ results: [] }) }), batch: async () => [] } as never

describe('홈 배너', () => {
  it('교환권으로 가는 홈 배너만 빠지고, 교환권 화면 안의 배너는 남는다', async () => {
    expect(EXCHANGE_VOUCHER_TAB_HIDDEN).toBe(true)
    expect((await listActiveBanners(DB)).map((b) => b.id)).toEqual([3, 6, 8])
  })
  it('검색창과 구글 버튼 문구, 홈 부제', () => {
    const ko = JSON.parse(readFileSync('public/locales/ko/translation.json', 'utf8'))
    expect(ko.login.googleContinue).toBe('Google로 계속하기')
    expect(readFileSync('src/shared/pc-topnav-first.ts', 'utf8')).not.toContain('교환권, 상품 검색')
    expect(readFileSync('src/features/sections/api/section-seed.ts', 'utf8')).toMatch(/SET subtitle = \? WHERE subtitle = '많이 팔린 순으로 모았어요'/)
  })
})
