/**
 * 📏 추첨 응모 칸 자리 예약 (2026-12-12 — 라이브 `/pass/3066` 밀림 0.037).
 *
 * 사고: 응모 칸(`FcfsApplyBlock`)은 `/api/fcfs/:id` 응답이 와야 그려졌다. 그 사이 화면은 칸 없이 그려지고,
 *   응답 때 약 100px 칸이 끼어들어 팔아보기·구역 탭·본문이 통째로 밀렸다(추첨 상품 수백 개 전부).
 * 처방: 상세 응답이 `fcfs_enabled` 를 싣고, 화면은 응답 전에도 같은 크기의 빈 칸을 그린다.
 *   빈 칸 높이 = 진짜 칸 높이는 라이브에서 390·360·1440px, 마감/응모 두 문구로 재서 같음을 확인했다(100 / 118px).
 *
 * ⚠️ 못 보는 것: 실제 픽셀 높이(jsdom 은 레이아웃이 없다) — 상자 구조·문구가 같은지만 본다. 글꼴·여백을 바꾸면
 *   진짜 칸과 빈 칸을 **같이** 바꿀 것(아래 '같은 상자' 시험이 스타일 문자열을 대조한다).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import FcfsApplyBlock from '@/features/group-buy/FcfsApplyBlock'
import { __resetFcfsDetailStore } from '@/features/group-buy/useFcfsDetail'
import { readCode } from '../helpers/source-text'

const get = vi.fn()
vi.mock('@/lib/api', () => ({ default: { get: (...a: unknown[]) => get(...a), post: vi.fn() } }))
vi.mock('@/hooks/useToast', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

let resolveInfo: (v: unknown) => void = () => {}
beforeEach(() => {
  __resetFcfsDetailStore()
  localStorage.removeItem('user_id')
  get.mockReset()
  get.mockImplementation(() => new Promise((r) => { resolveInfo = r }))
})

describe('응답 전 자리 예약', () => {
  it('reserve 면 응답 전에도 빈 칸을 그리고, 응답 뒤 진짜 칸으로 바뀐다', async () => {
    const { container } = render(<FcfsApplyBlock productId={9} reserve />)
    expect(container.querySelector('[data-fcfs-placeholder]')).not.toBeNull()
    resolveInfo({ data: { success: true, data: { enabled: true, spots: 4, appliedDisplay: 16, deadline: null } } })
    await screen.findByRole('button', { name: '응모하기' })
    expect(container.querySelector('[data-fcfs-placeholder]')).toBeNull()
  })
  it('reserve 가 없으면 종전대로 응답 전엔 아무것도 안 그린다(추첨 아닌 상품 — 빈 자리 0)', () => {
    const { container } = render(<FcfsApplyBlock productId={9} />)
    expect(container.innerHTML).toBe('')
  })
  it('응답이 "추첨 아님" 이면 빈 칸이 사라진다', async () => {
    const { container } = render(<FcfsApplyBlock productId={9} reserve />)
    resolveInfo({ data: { success: true, data: { enabled: false, spots: 0, appliedDisplay: 0, deadline: null } } })
    await waitFor(() => expect(container.innerHTML).toBe(''))
  })
  it('마감이 지났으면 빈 칸 글자도 마감 문구(한 줄) — 줄 수가 같아야 높이가 같다', () => {
    const { container } = render(<FcfsApplyBlock productId={9} reserve reserveDeadline="2020-01-01T00:00:00Z" />)
    expect(container.textContent).toContain('응모가 마감되었어요')
  })
})

describe('같은 상자', () => {
  const src = readFileSync('src/features/group-buy/FcfsApplyBlock.tsx', 'utf8')
  it('바깥 여백·안쪽 상자 스타일이 진짜 칸과 빈 칸에 같은 문자열로 두 번씩 있다', () => {
    expect(src.split("style={{ padding: '4px 18px 20px' }}").length - 1).toBe(2)
    expect(src.split("style={{ borderRadius: 16, border: '1px solid var(--gbd-line)', background: 'var(--gbd-card)', padding: '15px 16px', display: 'flex', alignItems: 'center', gap: 12 }}").length - 1).toBe(2)
  })
})

describe('배선', () => {
  it('상세 응답이 fcfs_enabled 를 싣는다(같은 meta 묶음 — 쿼리 추가 없음)', () => {
    const enrich = readCode('src/features/group-buy/api/detail-meta-enrich.ts')
    expect(enrich).toMatch(/fcfs_enabled: meta\?\.fcfs_enabled === '1'/)
    const route = readCode('src/features/group-buy/api/group-buy-public.routes.ts')
    expect(route).toMatch(/\.\.\.\(fcfs_enabled \? \{ fcfs_enabled: true/)
  })
  it('상세 화면이 응모 칸에 reserve 를 넘긴다', () => {
    const page = readCode('src/pages/GroupBuyDetailPage.tsx')
    expect(page).toMatch(/<FcfsApplyBlock productId=\{Number\(id\)\} reserve=\{!!\(detail as \{ fcfs_enabled\?: boolean \}\)\.fcfs_enabled\}/)
  })
})
