/**
 * 🧾 에이전시 화면 = 사장님 마이와 같은 한 줄 목록 (2026-12-24 대표 *"응 해줘. 그리고 불필요하거나 중복되는건 없애주고. 헷갈리게 해선 안돼"* ·
 *   *"모션그래픽 제대로 넣고"*). 2026-11-03 토스 참고 안(카드)을 대체한다.
 *
 * 지키는 것: ① 이용권 화면을 닫으면 '판매 중 N개' 가 새로고침 없이 바뀐다 ② 움직임은 **무엇이 바뀌었는지** 말한다 —
 *   처음 그릴 때는 매장이 옆에서 들어오지 않고, 바꾸면 방향대로 들어온다 ③ 판매 막대의 합이 실제 장수와 같고 0 셋을 안 그린다
 *   ④ 맡은 매장과 내 가게에 같은 이름의 버튼이 있으므로 둘 다 제목이 있다 ⑤ 내려놓기는 첫 화면에 늘 서 있지 않다.
 * ⚠️ 못 보는 것: 움직임이 보기 좋은지 · 간격 · 다크 대비(그려서 볼 것).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import { readCode } from '../helpers/source-text'
import type { StoreRow } from '@/pages/agency-console/agency-stores-model'

const api = vi.hoisted(() => ({ stores: [] as unknown[] }))
vi.mock('@/pages/agency-console/agency-api', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  agencyRequest: vi.fn(async (path: string) => {
    if (path === '/stores') return { ok: true, status: 200, data: { stores: api.stores, canManage: true } }
    if (path.includes('influencer-deals')) return { ok: true, status: 200, data: { enabled: true, deals: [] } }
    return { ok: true, status: 200, data: { data: { items: [], unread: 0 } } }
  }),
}))
import { AgencyStoresPanel, todayTotal } from '@/pages/agency-console/AgencyStoresPanel'
import AgencySalesFlow from '@/pages/agency-console/AgencySalesFlow'

const store = (id: number, name: string, activeProducts = 1, todayRevenue = 1000): StoreRow => ({
  linkId: id, sellerId: id, status: 'active', name, storeStatus: 'approved', requestedAt: '', acceptedAt: '',
  today: { todayRevenue, todayOrders: 1, pending: 3, activeProducts },
})
/** '맡은 매장' 옆의 매장 이름 버튼(누르면 고르기 창). */
const picker = () => screen.getAllByRole('heading', { name: '맡은 매장' }).at(-1)!.parentElement!.querySelector('button')!
const panel = () => render(<AgencyStoresPanel onExpired={() => {}} staffId={7} stacked />)

describe('에이전시 한 줄 목록', () => {
  beforeEach(() => { cleanup(); localStorage.clear(); localStorage.setItem('ur_agency_roles_seen_v1', '1') })

  it('처음엔 매장이 옆에서 들어오지 않고, 바꾸면 고른 방향으로 들어온다', async () => {
    api.stores = [store(1, '가 매장'), store(2, '나 매장')]
    const { container } = panel()
    await screen.findByText('이용권 등록·관리')
    expect(container.querySelector('.ur-ag-next, .ur-ag-prev')).toBeNull()
    const choose = async (to: string) => {
      fireEvent.click(picker())
      fireEvent.click([...(await screen.findByRole('dialog', {}, { timeout: 5000 })).querySelectorAll('li button')].find((b) => b.textContent?.startsWith(to))!)
    }
    await choose('나 매장')
    expect(container.querySelector('.ur-ag-next')).toBeTruthy()
    await choose('가 매장')
    expect(container.querySelector('.ur-ag-prev')).toBeTruthy()
  })

  it('판매 중 개수가 바뀌면 그때만 숫자가 넘어간다', async () => {
    api.stores = [store(1, '가 매장', 1)]
    const { container } = panel()
    await screen.findByText('판매 중 1개')
    expect(container.querySelector('.ur-ag-count')).toBeNull()
    api.stores = [store(1, '가 매장', 2)]
    window.dispatchEvent(new Event('ur:agency-stores-changed'))
    await waitFor(() => expect(container.querySelector('.ur-ag-count')?.textContent).toBe('판매 중 2개'))
  })
  it('이용권 화면을 닫으면 목록을 다시 읽는다', () => {
    const plate = readCode('src/pages/agency-console/AgencyStorePlate.tsx')
    expect(plate).toContain('const closeTool = () => { setPage(null); setTool(null); onChanged?.() }')
    expect(plate.match(/onClose=\{closeTool\}/g)).toHaveLength(2)
    expect(readCode('src/pages/agency-console/AgencyStoresPanel.tsx')).toContain('onChanged={load}')
  })

  it('내려놓기는 첫 화면이 아니라 매장 고르기 창 안에 있다', async () => {
    api.stores = [store(1, '가 매장')]
    panel()
    await screen.findByText('이용권 등록·관리')
    expect(screen.queryByText(/운영 내려놓기/)).toBeNull()
    fireEvent.click(picker())
    expect(await screen.findByText('가 매장 운영 내려놓기', {}, { timeout: 5000 })).toBeTruthy()
  })

  it('오늘 합계는 둘 이상일 때만, 하나도 못 셌으면 말하지 않는다', () => {
    expect(todayTotal([store(1, '가')])).toBe('')
    expect(todayTotal([store(1, '가', 1, 1000), store(2, '나', 1, 2500)])).toBe('오늘 모두 3,500원')
    expect(todayTotal([{ ...store(1, '가'), today: null }, { ...store(2, '나'), today: null }])).toBe('')
  })

  it('맡은 매장과 내 가게 둘 다 제목이 있다', () => {
    expect(readCode('src/pages/UserProfilePage.tsx')).toMatch(/data-testid="agency-store-card"><SectionTitle>/)
    expect(readCode('src/pages/agency-console/AgencyStoresPanel.tsx')).toMatch(/SECTION_TITLE_CLS\}`\}>맡은 매장<\/h2>/)
  })
})

describe('판매 막대', () => {
  const grow = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>('.ur-ag-part')].map((e) => Number(e.style.flexGrow))
  it('사용 + 미사용 = 판 장수, 환불은 따로', () => {
    const { container } = render(<AgencySalesFlow label="이번 달 매출" resetKey="all:month" summary={{ sold: 42, revenue: 1000, used: 30, refunded: 2 }} />)
    expect(grow(container)).toEqual([30, 12, 2])
    expect(container.textContent).toContain('42장')
  })
  it('한 장도 안 팔렸으면 막대와 0 셋을 그리지 않는다', () => {
    const { container } = render(<AgencySalesFlow label="이번 달 매출" resetKey="all:month" summary={{ sold: 0, revenue: 0, used: 0, refunded: 0 }} />)
    expect(container.querySelector('.ur-ag-part')).toBeNull()
    expect(container.textContent).not.toContain('0장')
  })
  it('기간을 바꿔도 종전 그림을 지우지 않는다 — 막대가 옮겨 가야 무엇이 바뀌었는지 보인다', () => {
    const s = readCode('src/pages/agency-console/AgencySalesBlock.tsx')
    expect(s).not.toContain('setData(null)')
    expect(s).toContain('data.key === key')
  })
})
