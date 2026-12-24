/**
 * 📄 **보통 화면**(`FullPage`) — 2026-12-22 대표 *"지금 팝업페이지처럼 나오는데 이게 가장 이상적인게 맞아?"*
 *   → *"응 보통 화면으로 바꿔줘 · 가장 이상적으로"*.
 *
 * 라이브에서 잰 문제: ① 쓰던 글이 바깥 터치·뒤로가기로 묻지도 않고 사라진다 ② 두 단계 들어가면 뒤로가기 한 번에 마이까지 나간다.
 * 여기서는 jsdom 의 **실제 이력**(pushState·popstate) 위에서 렌더해 본다.
 * ⚠️ 못 보는 것: 모양·움직임·폰의 제스처. 그건 `scripts/visual-preview.mjs` 와 라이브 점검이 본다.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import { readFileSync } from 'node:fs'

const { confirm, saved } = vi.hoisted(() => ({
  confirm: { ask: vi.fn(async () => false) },
  saved: { on: [] as Array<(r: unknown) => unknown> },
}))
vi.mock('@/components/ui/confirm-dialog', () => ({ confirmDialog: confirm.ask }))
vi.mock('@/lib/api', () => ({
  default: { interceptors: { response: { use: (f: (r: unknown) => unknown) => saved.on.push(f) - 1, eject: () => {} } } },
}))
import FullPage from '@/pages/user-profile/seller-section/FullPage'
import { InnerBridge } from '@/pages/user-profile/seller-section/ToolPageSheet'
import { leaveAfterClose } from '@/pages/user-profile/seller-section/sheet-history'
import { isContentField, isSaveRequest } from '@/pages/user-profile/seller-section/useUnsavedGuard'

const tick = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })
const back = async () => { window.history.back(); await tick() }
const level = () => (window.history.state as { urSheetN?: number } | null)?.urSheetN ?? 0
const type = (label: string, value: string) => fireEvent.input(screen.getByLabelText(label), { target: { value } })

beforeEach(async () => {
  cleanup(); await tick()
  saved.on.length = 0
  confirm.ask.mockReset(); confirm.ask.mockResolvedValue(false)
})

const form = (onClose: () => void, extra: Partial<React.ComponentProps<typeof FullPage>> = {}) => render(
  <FullPage title="가게 정보" onClose={onClose} {...extra}>
    <textarea aria-label="소개글" defaultValue="원래 글" />
    <input aria-label="도구 찾기" />
  </FullPage>,
)

describe('쓰던 내용이 있으면 나가기 전에 묻는다', () => {
  it('🔴 글을 쓰고 뒤로가기 — 닫히지 않고 묻는다. 계속 쓰기를 고르면 그대로다', async () => {
    const onClose = vi.fn(); form(onClose); await tick()
    type('소개글', '새 글'); await back()
    expect(confirm.ask).toHaveBeenCalledTimes(1)
    expect(onClose).not.toHaveBeenCalled()
    expect(level(), '칸을 도로 안 쌓으면 다음 뒤로가기가 마이를 떠난다').toBe(1)
  })
  it('나가기를 고르면 나간다', async () => {
    confirm.ask.mockResolvedValue(true)
    const onClose = vi.fn(); form(onClose); await tick()
    type('소개글', '새 글'); await back(); await tick(200)
    expect(onClose).toHaveBeenCalledTimes(1)
  })
  it('← 버튼도 똑같이 묻는다', async () => {
    const onClose = vi.fn(); form(onClose); await tick()
    type('소개글', '새 글'); fireEvent.click(screen.getByLabelText('뒤로')); await tick(200)
    expect(confirm.ask).toHaveBeenCalledTimes(1); expect(onClose).not.toHaveBeenCalled()
  })
  it('안 썼거나 · 도로 지웠거나 · 찾는 칸에만 썼으면 묻지 않는다', async () => {
    const onClose = vi.fn(); form(onClose); await tick()
    type('소개글', '새 글'); type('소개글', '원래 글'); type('도구 찾기', '쿠폰'); await back()
    expect(confirm.ask).not.toHaveBeenCalled(); expect(onClose).toHaveBeenCalledTimes(1)
  })
  it('🔴 저장이 됐으면 묻지 않는다 — 사진 올리기는 저장이 아니다', async () => {
    const onClose = vi.fn(); form(onClose); await tick()
    type('소개글', '새 글')
    saved.on.forEach((f) => f({ config: { method: 'post', url: '/api/upload/image' } })); await back()
    expect(confirm.ask, '사진만 올렸는데 쓰던 글이 저장된 것으로 쳤다').toHaveBeenCalledTimes(1)
    saved.on.forEach((f) => f({ config: { method: 'patch', url: '/api/seller/profile' } })); await back()
    expect(confirm.ask).toHaveBeenCalledTimes(1); expect(onClose).toHaveBeenCalledTimes(1)
  })
  it('스스로 저장해 두는 화면(이용권 등록)은 묻지 않는다 — "사라져요" 가 거짓이 된다', async () => {
    const onClose = vi.fn(); form(onClose, { keepsDraft: true }); await tick()
    type('소개글', '새 글'); await back()
    expect(confirm.ask).not.toHaveBeenCalled(); expect(onClose).toHaveBeenCalledTimes(1)
  })
  it('칸·요청 판정', () => {
    const el = (html: string) => { const d = document.createElement('div'); d.innerHTML = html; return d.firstElementChild }
    expect(isContentField(el('<input type="number">'))).toBe(true)
    expect(isContentField(el('<input type="checkbox">'))).toBe(false)
    expect(isContentField(el('<input placeholder="상품명 검색">'))).toBe(false)
    expect([isSaveRequest('GET', '/api/x'), isSaveRequest('put', '/api/seller/stay/1'), isSaveRequest('post', '/api/notifications/read-all')])
      .toEqual([false, true, false])
  })
})

/** 안쪽 화면 흉내 — 주소를 옮기는 버튼만 있다. */
function Go() { const go = useNavigate(); return <>{['/list', '/item', '/edit'].map((p) => <button key={p} onClick={() => go(p)}>{p}</button>)}</> }
function Page({ onClose, onStep }: { onClose: () => void; onStep?: (n: number) => void }) {
  const [at, setAt] = useState({ step: 0, key: '' })
  const ref = useRef<(() => void) | null>(null)
  const report = useCallback((step: number, key: string) => { onStep?.(step); setAt((p) => (p.step === step && p.key === key ? p : { step, key })) }, [onStep])
  return (
    <FullPage title="숙소" onClose={onClose} onBack={at.step > 0 ? () => ref.current?.() : undefined} step={at.step} pageKey={at.key}>
      <MemoryRouter initialEntries={['/list']}><InnerBridge onStep={report} backRef={ref} /><Go /></MemoryRouter>
      <p data-testid="at">{at.key}</p>
    </FullPage>
  )
}
import { useCallback, useRef, useState } from 'react'

describe('뒤로가기는 한 단계씩', () => {
  const here = () => screen.getByTestId('at').textContent
  it('🔴 목록 → 숙소 → 고치기에서 뒤로가기 세 번이면 숙소 → 목록 → 나감', async () => {
    const onClose = vi.fn(); render(<Page onClose={onClose} />); await tick()
    fireEvent.click(screen.getByText('/item')); await tick()
    fireEvent.click(screen.getByText('/edit')); await tick()
    expect([here(), level()]).toEqual(['/edit', 3])
    await back(); expect(here()).toBe('/item')
    await back(); expect([here(), onClose.mock.calls.length]).toEqual(['/list', 0])
    await back(); expect(onClose).toHaveBeenCalledTimes(1)
  })
  it('🔴 고치고 저장해 목록으로 가면 끝난 고치기 화면은 이력에 남지 않는다', async () => {
    const onClose = vi.fn(); render(<Page onClose={onClose} />); await tick()
    fireEvent.click(screen.getByText('/edit')); await tick()
    fireEvent.click(screen.getByText('/list')); await tick()
    expect([here(), level()]).toEqual(['/list', 1])
    await back(); expect(onClose, '뒤로가기가 끝난 고치기 화면으로 다시 들어갔다').toHaveBeenCalledTimes(1)
  })
  it('닫으면 돌아갈 창이 있으면 칸을 하나 더 둔다', async () => {
    form(() => {}, { under: 1 }); await tick(); expect(level()).toBe(2)
  })
})

describe('무엇이 보통 화면이고 무엇이 팝업인가', () => {
  const read = (f: string) => readFileSync(f, 'utf8')
  const MY = 'src/pages/user-profile/', AG = 'src/pages/agency-console/'
  it('오래 보거나 입력하는 일은 보통 화면', () => {
    for (const f of [`${MY}seller-section/ToolPageSheet.tsx`, `${MY}seller-section/VoucherNewSheet.tsx`, `${MY}seller-section/PayoutSheet.tsx`,
      `${MY}seller-section/AllToolsSheet.tsx`, `${MY}my-sales/MyOrdersSheet.tsx`, `${MY}my-sales/MyAnalyticsSheet.tsx`, `${MY}my-sales/MyVouchersSheet.tsx`,
      `${AG}AgencyPayoutSheet.tsx`, `${AG}AgencySalesSheet.tsx`, `${AG}AgencyDealsSheet.tsx`, `${AG}AgencyInviteSheet.tsx`]) {
      expect(read(f), f).toMatch(/<FullPage\b/); expect(read(f), f).not.toMatch(/<Sheet\b/)
    }
    for (const t of ['직원', '에이전시 정보']) expect(read(`${AG}AgencyScreens.tsx`)).toContain(`<FullPage title="${t}"`)
    expect(read(`${AG}AgencyInviteSheet.tsx`)).toContain("<FullPage title={byHand ? '매장 대신 등록' : '매장 영입'}")
  })
  it('한 번에 끝나는 일은 그대로 팝업', () => {
    for (const f of ['BankSheet', 'PinSheet']) expect(read(`${MY}seller-section/${f}.tsx`), f).toMatch(/<Sheet\b/)
    expect(read(`${AG}AgencyMyPage.tsx`)).toContain('<Sheet title="비밀번호 바꾸기"')
  })
  it('화면을 다 쓴다 — 바깥이 없으니 잘못 눌러 닫힐 일이 없다', () => {
    const s = read(`${MY}seller-section/FullPage.tsx`)
    expect(s).toMatch(/fixed inset-0 flex flex-col/); expect(s).not.toMatch(/ur-veil|setPointerCapture/)
  })
  it('고치기를 저장하면 온 곳으로 돌아간다 — 늘 상품 목록이 아니다', () => {
    expect(read('src/pages/SellerProductEditPage.tsx')).toContain("if (done) done(); else navigate(isVoucherCategory(formData.category) ? '/seller/group-buy' : '/seller/products')")
    expect(read(`${MY}seller-section/ToolPageSheet.tsx`)).toContain('<SellerEmbedProvider onDone={at.step > 0 ? back : onClose}>')
  })
})

describe('다른 창으로 갔다 돌아오면 보던 자리다', () => {
  it('전체 도구 → 도구 → 뒤로: 목록이 맨 위로 가지 않는다', async () => {
    let show: (t: 'tools' | 'page') => void = () => {}
    function Two() {
      const [t, set] = useState<'tools' | 'page'>('tools'); show = set
      return t === 'tools'
        ? <FullPage key="a" title="전체 도구" onClose={() => {}}>목록</FullPage>
        : <FullPage key="b" title="리뷰" under={1} onClose={() => set('tools')}>도구</FullPage>
    }
    render(<Two />); await tick()
    const body = () => document.querySelector('.overflow-y-auto') as HTMLElement
    body().scrollTop = 233; fireEvent.scroll(body())
    act(() => show('page')); await tick(); expect(body().scrollTop).toBe(0)
    await back(); expect(screen.getByText('목록')).toBeTruthy(); expect(body().scrollTop).toBe(233)
  })
})

describe('창을 닫으면서 다른 주소로 간다', () => {
  it('🔴 닫힘이 만든 이력 이동이 끝난 뒤에 떠난다 — 먼저 떠나면 그 이동이 취소된다(사용처리를 눌러도 마이에 남던 고장)', async () => {
    const at: number[] = []
    const spy = vi.fn(() => { at.push(level()) })
    const real = window.location
    Object.defineProperty(window, 'location', { configurable: true, value: { ...real, assign: spy } })
    try {
      const { unmount } = form(() => {}); await tick(); expect(level()).toBe(1)
      leaveAfterClose('/store/scan'); unmount()
      expect(spy, '창이 닫히기도 전에 떠났다').not.toHaveBeenCalled()
      await tick(150)
      expect(spy).toHaveBeenCalledWith('/store/scan'); expect(at).toEqual([0])
    } finally { Object.defineProperty(window, 'location', { configurable: true, value: real }) }
  })
  it('마이·콘솔은 창을 닫는 자리에서 바로 떠나지 않는다', () => {
    for (const f of ['user-profile/SellerSection.tsx', 'user-profile/seller-section/StoreNotifications.tsx', 'agency-console/AgencyStorePlate.tsx', 'agency-console/AgencyStoresPanel.tsx']) {
      expect(readFileSync(`src/pages/${f}`, 'utf8'), f).not.toMatch(/window\.location\.(assign|href)/)
    }
  })
})
