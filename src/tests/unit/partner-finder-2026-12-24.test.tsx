// @vitest-environment jsdom
/** 📣 소개해 줄 사람 찾기 (2026-12-24) — 고르기 → 제안 두 걸음, 못 불러온 것을 "없어요" 로 말하지 않는다 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { ReactNode } from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const h = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), ok: vi.fn(), bad: vi.fn() }))
vi.mock('@/lib/api', () => ({ default: { get: h.get, post: h.post } }))
vi.mock('@/components/SellerLayout', () => ({ default: ({ title, children }: { title: string; children: ReactNode }) => <main><h1>{title}</h1>{children}</main> }))
vi.mock('@/components/SEO', () => ({ default: () => null }))
vi.mock('@/hooks/useToast', () => ({ toast: { success: h.ok, error: h.bad } }))
vi.mock('@/hooks/queries/useApiQuery', () => ({ useApiQuery: () => ({ data: [{ id: 7, name: '점심 세트' }] }) }))
import SellerInfluencersPage from '@/pages/SellerInfluencersPage'

const lead = (id: number) => ({ id, platform: 'blog', handle: `점검${id}`, name: null, category: '맛집', region: '부산', thumbnail: null, subscriber_count: 12000, recent_avg_views: 3400 })
let list: () => Promise<unknown>
beforeEach(() => {
  vi.clearAllMocks()
  list = async () => ({ data: { success: true, data: [lead(1), lead(2)], total: 2, contact_fee_krw: 0 } })
  h.get.mockImplementation((u: string) => (u.endsWith('/list') ? list() : Promise.resolve({ data: { data: [] } })))
  h.post.mockResolvedValue({ data: { success: true, data: {} } })
})
const show = () => render(<MemoryRouter><SellerInfluencersPage /></MemoryRouter>)

describe('소개해 줄 사람 찾기', () => {
  it('고르면 제안 단추가 나오고, 처음 값 그대로 보낼 수 있다', async () => {
    show()
    fireEvent.click(await screen.findByText('점검1'))
    fireEvent.click(screen.getByText('점검2'))
    fireEvent.click(screen.getByRole('button', { name: '2명에게 제안하기' }))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('소개비 제안')
    expect(screen.getByText('점검1 외 1명')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '2명에게 제안하기' }))
    await waitFor(() => expect(h.ok).toHaveBeenCalled())
    const [url, body] = h.post.mock.calls[0]
    expect(url).toBe('/api/seller/influencers/outreach')
    expect(body).toMatchObject({ target_lead_ids: [1, 2], commission_pct: 15, product_support: 'free', channels: ['instagram'], period_days: 30 })
    expect(body.message.length).toBeGreaterThanOrEqual(20)
  })
  it('다시 고르기로 돌아오면 고른 사람이 남아 있다', async () => {
    show()
    fireEvent.click(await screen.findByText('점검1'))
    fireEvent.click(screen.getByRole('button', { name: '1명에게 제안하기' }))
    fireEvent.click(screen.getByRole('button', { name: '다시 고르기' }))
    expect((screen.getAllByRole('checkbox')[0] as HTMLInputElement).checked).toBe(true)
  })
  it('소개비를 비우면 보내지 않는다 — 빈 칸은 0% 가 아니다', async () => {
    show()
    fireEvent.click(await screen.findByText('점검1'))
    fireEvent.click(screen.getByRole('button', { name: '1명에게 제안하기' }))
    fireEvent.change(screen.getByLabelText('팔릴 때마다 줄 소개비 (%)'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: '1명에게 제안하기' }))
    expect(h.bad).toHaveBeenCalled()
    expect(h.post).not.toHaveBeenCalled()
  })
  it('못 불러오면 그렇게 말하고 다시 부를 수 있다', async () => {
    const good = list
    list = async () => { throw { response: { status: 500 } } }
    show()
    const again = await screen.findByRole('button', { name: '다시 불러오기' })
    expect(screen.queryByText('조건에 맞는 사람이 없어요')).toBeNull()
    list = good
    fireEvent.click(again)
    expect(await screen.findByText('점검1')).toBeTruthy()
  })
  it('볼 수 없는 가게에는 고를 것 대신 할 일 하나만 보인다', async () => {
    list = async () => { throw { response: { status: 403, data: { blocked: true, code: 'ADS_DB_AGENCY_BLOCKED', error: 'x' } } } }
    show()
    expect(await screen.findByRole('button', { name: '협업 코드 만들기' })).toBeTruthy()
    expect(screen.queryByLabelText('팔로워 수')).toBeNull()
  })
})
