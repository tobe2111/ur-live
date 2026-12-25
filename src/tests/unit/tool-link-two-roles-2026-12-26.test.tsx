/**
 * 🚪 매장과 에이전시를 둘 다 가진 사람도 알림 링크(`?tool=`)로 온 화면이 열린 채 남는다 (2026-12-26).
 *
 * 폰 마이의 '내 가게' 판은 에이전시 구역의 코드·정보가 올 때까지 임시로 섰다가 진짜 자리에 다시 마운트된다.
 * 임시 판이 링크를 받아 열면 교체되는 순간 그 화면이 사라졌다(라이브에서 고치기 주소를 두 번째 열 때 재현).
 * 못 보는 것: 실제 청크 도착 순서(라이브에서 눌러 확인).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { useState } from 'react'
import { render, screen, act, waitFor } from '@testing-library/react'
import { useToolDeepLink } from '@/pages/user-profile/seller-section/useToolDeepLink'
import { AGENCY_TOKEN_KEY_MIRROR } from '@/lib/agency-presence'

const h = vi.hoisted(() => {
  const gate = () => { let open = () => {}; const p = new Promise<void>((r) => { open = r }); return { p, open } }
  return { code: gate(), me: gate(), meOk: true, asked: vi.fn() }
})
const { asked } = h
vi.mock('@/pages/agency-console/AgencyStoresPanel', () => ({ AgencyStoresPanel: ({ mineSlot }: { mineSlot?: React.ReactNode }) => <div data-testid="final">{mineSlot}</div> }))
vi.mock('@/pages/agency-console/agency-api', async (orig) => ({
  ...(await orig<object>()),
  readAgencyProfile: () => null,
  agencyRequest: async (p: string) => {
    h.asked(p)
    await h.me.p
    if (!h.meOk) return { ok: false, status: 500, data: { error: '불러오지 못했어요.' } }
    return { ok: true, status: 200, data: p === '/me' ? { staff: { id: 1, name: '직원', email: 'a@example.test', role: 'admin' }, agency: { id: 1, name: '에이전시' } } : { staff: [], canManage: true } }
  },
}))
vi.mock('@/pages/agency-console/AgencySection', async (orig) => { await h.code.p; return await orig<object>() })

/** '내 가게' 판 대역 — 진짜 훅으로 링크를 받고, 연 화면을 자기 상태로 들고 있다. */
function Mine() {
  const [page, setPage] = useState('')
  useToolDeepLink({ ready: true, seated: true, open: (p) => setPage(p) })
  return <div>{page ? `열림 ${page}` : '내 가게'}</div>
}
const flush = () => act(async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 5)) })

beforeEach(() => {
  localStorage.clear(); localStorage.setItem(AGENCY_TOKEN_KEY_MIRROR, 't')
  window.location.pathname = '/user/profile'; window.location.search = '?tool=%2Fseller%2Forders'
})

describe('두 역할을 가진 사람의 알림 링크', () => {
  it('코드와 에이전시 정보가 늦게 와도, 연 화면이 진짜 자리에 남는다', async () => {
    const { default: MyAgencyZone } = await import('@/pages/user-profile/MyAgencyZone')
    render(<MyAgencyZone inHead mineSlot={<Mine />} />)
    await flush()
    expect(screen.getByText('내 가게')).toBeTruthy() // 코드 오기 전 — 임시 판은 링크를 안 쓴다
    await act(async () => { h.code.open() }); await waitFor(() => expect(asked).toHaveBeenCalled(), { timeout: 4000 }); await flush()
    expect(screen.getByText('내 가게')).toBeTruthy() // 에이전시 정보 오기 전 — 여기도 임시다
    await act(async () => { h.me.open() })
    expect((await screen.findByTestId('final')).textContent).toBe('열림 /seller/orders')
  })
  it('에이전시 정보를 못 받아도 링크는 열린다(그 판이 끝까지 남는다)', async () => {
    h.meOk = false
    const { default: MyAgencyZone } = await import('@/pages/user-profile/MyAgencyZone')
    render(<MyAgencyZone inHead mineSlot={<Mine />} />)
    await flush()
    expect(screen.getByText('열림 /seller/orders')).toBeTruthy()
  })
})
