/**
 * 🧭 소개비를 "거는 곳" 과 "계산하는 곳" 을 하나로 (2026-12-14 대표 *"응 그 안으로 전부 진행해줘"*)
 *
 * 사고: 에이전시가 이용권 화면 마진 계산기의 **저장되지 않는 소개비 입력칸**을 보고 소개비 거는 기능이 없다고 읽었고,
 *   진짜 거는 곳은 '판매 내역 · 통계' 시트 맨 아래 묻혀 있었다. 그리고 *"5% 걸면 사장님 수락 없이 빠지나요?"* 를 물었다 —
 *   답이 화면에 없었다.
 * 고친 것: ① 계산기는 실제로 걸린 계약을 보이고 그 % 로 계산 ② [+ 소개비 걸기] 가 그 자리에서 연다
 *   ③ 거는 창이 "N% 까지 바로" 를 먼저 보이고 넘으면 버튼이 '사장님께 승인 요청' 으로 바뀐다 ④ 매장 판에 자기 줄.
 *
 * 이 시험이 못 막는 것: 라이브 D1 의 계약 행이 실제로 정산과 같은 판정으로 보이는지(표시 SQL 은 글자로만 대조한다).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'

const agencyRequest = vi.fn()
vi.mock('@/pages/agency-console/agency-api', () => ({ agencyRequest: (...a: unknown[]) => agencyRequest(...a) }))
vi.mock('@/hooks/useToast', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

import AgencyDealsSection, { instantHeadroom, summarizeDeals } from '@/pages/agency-console/AgencyDealsSection'
import { dealsRowValue } from '@/pages/agency-console/AgencyDealsRow'
import { AddDealButton, activeDealPct, isAgencySurface, OWNER_DEALS_PATH } from '@/pages/seller-meal-voucher/margin-deals'

const read = (p: string) => readFileSync(p, 'utf8')
beforeEach(() => { cleanup(); agencyRequest.mockReset() })

describe('③ 거는 창 — 바로 되는 선을 먼저 보인다', () => {
  it('바로 적용 한도 = 상한 − 우리 수수료 (서버 fitsBudget 과 같은 식)', () => {
    expect(instantHeadroom(5, 10)).toBe(5)
    expect(instantHeadroom(10, 10)).toBe(0)
    expect(instantHeadroom(5, 0)).toBe(0)
    expect(instantHeadroom(2.5, 10)).toBe(7.5)
    expect(read('src/features/agency-console/api/agency-influencer-deals.ts')).toMatch(/return feePct \+ dealPct <= budgetPct|feePct \+ dealPct/)
  })
  it('한도 안이면 "소개비 걸기", 넘게 적으면 "사장님께 승인 요청" + 경고 한 줄', async () => {
    agencyRequest.mockResolvedValue({ ok: true, data: { enabled: true, deals: [], fee: 5, budget: 10 } })
    render(<AgencyDealsSection sellerId={30} />)
    expect((await screen.findByTestId('agency-deals-headroom')).textContent).toMatch(/5%까지는 바로 적용돼요/)
    const pct = screen.getByLabelText('소개비 %')
    fireEvent.change(pct, { target: { value: '5' } })
    expect(screen.getByTestId('agency-deals-submit').textContent).toBe('소개비 걸기')
    expect(screen.queryByTestId('agency-deals-over')).toBeNull()
    fireEvent.change(pct, { target: { value: '6' } })
    expect(screen.getByTestId('agency-deals-submit').textContent).toBe('사장님께 승인 요청')
    expect(screen.getByTestId('agency-deals-over').textContent).toMatch(/승인 전 판매에는 소개비가 나가지 않아요/)
  })
  it('상한이 없으면 모두 승인 뒤라고 말한다', async () => {
    agencyRequest.mockResolvedValue({ ok: true, data: { enabled: true, deals: [], fee: 5, budget: 0 } })
    render(<AgencyDealsSection sellerId={30} />)
    expect((await screen.findByTestId('agency-deals-headroom')).textContent).toMatch(/모두 사장님 승인 뒤에/)
  })
  it('서버 GET 이 수수료·상한을 같이 준다', () => {
    expect(read('src/features/agency-console/api/agency-influencer-deals.routes.ts')).toMatch(/deals, fee: terms\.fee, budget: terms\.budget/)
  })
})

describe('④ 매장 판의 자기 줄', () => {
  it('줄 값 = 건수 · 승인 대기', () => {
    const s = summarizeDeals([
      { id: 1, pct: 5, status: 'active', handle: 'a', influencer_name: null },
      { id: 2, pct: 3, status: 'active', handle: 'b', influencer_name: null },
      { id: 3, pct: 9, status: 'pending_owner', handle: 'c', influencer_name: null },
    ])
    expect(dealsRowValue(s)).toBe('3건 · 승인 대기 1') // % 까지 적으면 폰에서 줄 이름이 잘렸다(2026-12-24)
    expect(dealsRowValue(summarizeDeals([]))).toBe('아직 없음')
    expect(dealsRowValue(null)).toBe('')
  })
  it('판에 줄이 있고, 판매 내역 시트에서는 빠졌다', () => {
    expect(read('src/pages/agency-console/AgencyStorePlate.tsx')).toMatch(/<AgencyDealsRow sellerId=\{store\.sellerId\}/)
    expect(read('src/pages/agency-console/AgencySalesSheet.tsx')).not.toMatch(/<AgencyDealsSection/)
  })
})

describe('① ② 계산기 = 실제 계약 + 그 자리에서 걸기', () => {
  it('적용 중인 가장 큰 % 만 계산에 쓴다', () => {
    expect(activeDealPct([
      { source: 'owner', name: 'a', pct: 5, status: 'active' },
      { source: 'agency', name: 'b', pct: 20, status: 'pending_owner' },
    ])).toBe(5)
    expect(activeDealPct([])).toBe(0)
  })
  it('에이전시 화면은 바깥 주소로 가른다(시트 안은 메모리 라우터)', () => {
    expect(isAgencySurface('/agency')).toBe(true)
    expect(isAgencySurface('/agency/stores')).toBe(true)
    expect(isAgencySurface('/agencyx')).toBe(false)
    expect(isAgencySurface('/seller/products/1/edit')).toBe(false)
    expect(isAgencySurface('/user/profile')).toBe(false)
  })
  it('사장님에게는 인플 협업 화면으로 가는 버튼', () => {
    render(<AddDealButton sellerId={30} onChanged={() => {}} />)
    expect(screen.getByTestId('margin-deal-add').getAttribute('href')).toBe(OWNER_DEALS_PATH)
    expect(read('src/components/seller/seller-tab-groups.ts')).toContain(`path: '${OWNER_DEALS_PATH}'`)
  })
  it('서버 표시 조건 = 정산 조건(가게 단위 계약 WHERE · 맡은 이용권의 에이전시만)', () => {
    const src = read('src/features/seller/api/seller-deal-overview.routes.ts')
    expect(src).toMatch(/d\.ends_at IS NULL OR d\.ends_at > datetime\('now'\)/)
    expect(src).toMatch(/COALESCE\(d\.requires_content_proof, 0\) = 0 OR d\.proof_status = 'approved'/)
    expect(src).toMatch(/agency_product_periods WHERE product_id = \? AND seller_id = \? AND ended_at IS NULL/)
    expect(read('src/worker/index.ts')).toMatch(/app\.route\('\/api\/seller', sellerDealOverviewRoutes\)/)
    expect(read('src/pages/seller-product-edit/PriceStockFields.tsx')).toMatch(/productId=\{Number\(id\) \|\| undefined\}/)
  })
  it('저장되지 않는 입력칸이 돌아오지 않는다', () => {
    const card = read('src/pages/seller-meal-voucher/NetProceedsCard.tsx')
    expect(card).not.toMatch(/voucher-margin-influencer/)
    expect(card).not.toMatch(/계산용이라 저장되지 않아요/)
  })
})
