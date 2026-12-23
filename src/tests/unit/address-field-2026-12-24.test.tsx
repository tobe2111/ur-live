// @vitest-environment jsdom
/**
 * 📮 공용 주소 칸 (2026-12-24 대표 *"모두 공용 주소 입력 칸으로 바꿔줘. 카카오 우편번호로"*)
 *   ① 누르면 검색, 고르면 주소·우편번호·지도 위치가 들어온다 · ② 층·호수를 붙인다 · ③ 뒤로가기는 검색만 닫는다
 *   ④ 검색을 못 불러와도 적어서 끝낼 수 있다 · ⑤ 주소를 손으로 적는 칸이 다시 생기지 않는다
 * ⚠️ 못 보는 것: 카카오가 실제로 돌려주는 주소 — 라이브에서 눌러 봤다(docs/handoff).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, act, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { execSync } from 'node:child_process'
import AddressField, { joinAddress } from '@/components/address/AddressField'
import { useBackButton } from '@/hooks/useBackButton'
import { readCode } from '../helpers/source-text'

const get = vi.hoisted(() => vi.fn())
vi.mock('@/lib/api', () => ({ default: { get } }))

type Done = (d: Record<string, string>) => void
let complete: Done | null = null
const PICK = { zonecode: '48095', sido: '부산', sigungu: '해운대구', bname: '우동', roadAddress: '부산 해운대구 해운대해변로 264', jibunAddress: '' }
beforeEach(() => {
  complete = null
  get.mockResolvedValue({ data: { data: { documents: [{ y: '35.15', x: '129.16' }] } } })
  ;(window as unknown as { daum: unknown }).daum = { Postcode: class { constructor(o: { oncomplete: Done }) { complete = o.oncomplete } embed() {} } }
})
/**
 * 뒤로가기 소식(popstate)은 jsdom 에서 늦게 온다. 정한 시간만큼 자면 컴퓨터가 바쁠 때 소식보다 먼저 판정한다
 * (2026-12-24 올리기 전 검사가 그렇게 흔들렸다). 소식이 **온 뒤** 이어 간다.
 */
const afterPop = async (fn: () => void) => {
  const came = new Promise((r) => window.addEventListener('popstate', r, { once: true }))
  act(fn) // 먼저 반영한다 — 닫히는 창은 이때 이력을 되돌리고, 그래야 소식이 온다
  await act(async () => { await came; await new Promise((r) => setTimeout(r, 5)) }) // 5: 훅이 다음 틱에 칸을 다시 쌓는 몫
}
// 열린 채 끝난 검색은 닫히며 이력 칸을 되돌린다. 그 소식이 다음 시험으로 넘어가지 않게 받고 끝낸다.
afterEach(async () => { if (screen.queryByRole('dialog')) await afterPop(cleanup); else cleanup() })

function Host({ onCoords, onZip, start = '', ...p }: { start?: string; detail?: boolean; needZip?: boolean; disabled?: boolean; onCoords?: (c: unknown) => void; onZip?: (z?: string) => void }) {
  const [v, setV] = useState(start)
  return <><AddressField label="주소" className="x" value={v} onChange={(a, z) => { setV(a); onZip?.(z) }} onCoords={onCoords} {...p} /><output>{v}</output></>
}
const saved = () => document.querySelector('output')!.textContent
const pick = async () => {
  fireEvent.click(screen.getByTestId('address-field'))
  await waitFor(() => expect(complete).not.toBeNull())
  act(() => complete!(PICK))
}

describe('공용 주소 칸', () => {
  it('고르면 주소 · 우편번호 · 지도 위치가 들어오고 검색은 닫힌다', async () => {
    const onCoords = vi.fn(), onZip = vi.fn()
    render(<Host onCoords={onCoords} onZip={onZip} />)
    await pick()
    expect(saved()).toBe('부산 해운대구 해운대해변로 264')
    expect(onZip).toHaveBeenCalledWith('48095')
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(onCoords).toHaveBeenCalledWith({ lat: 35.15, lng: 129.16 }))
  })
  it('위치를 못 찾아도 주소는 들어온다', async () => {
    get.mockRejectedValue(new Error('x'))
    const onCoords = vi.fn()
    render(<Host onCoords={onCoords} />)
    await pick()
    await waitFor(() => expect(onCoords).toHaveBeenCalledWith(null))
    expect(saved()).toContain('해운대해변로')
  })
  it('층·호수는 쉼표로 붙고, 지우면 원래 주소로 돌아간다', async () => {
    render(<Host detail />)
    expect(screen.queryByPlaceholderText('층, 호수')).toBeNull()
    await pick()
    const extra = screen.getByPlaceholderText('층, 호수')
    fireEvent.change(extra, { target: { value: '2층' } })
    expect(saved()).toBe('부산 해운대구 해운대해변로 264, 2층')
    fireEvent.change(extra, { target: { value: '' } })
    expect(saved()).toBe('부산 해운대구 해운대해변로 264')
    expect(joinAddress('가', '  ')).toBe('가')
  })
  it('이미 저장된 주소는 통째로 보이고, 층을 적으면 그 뒤에 붙는다', () => {
    render(<Host detail start="서울 마포구 망원로 1" />)
    expect(screen.getByTestId('address-field').textContent).toContain('서울 마포구 망원로 1')
    fireEvent.change(screen.getByPlaceholderText('층, 호수'), { target: { value: '3층' } })
    expect(saved()).toBe('서울 마포구 망원로 1, 3층')
  })
  it('잠긴 칸은 안 열리고 바꾸기도 없다', () => {
    render(<Host detail disabled start="서울 마포구 망원로 1" />)
    fireEvent.click(screen.getByTestId('address-field'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByText('변경')).toBeNull()
    expect(screen.queryByPlaceholderText('층, 호수')).toBeNull()
  })
  it('뒤로가기 · Esc · 닫기는 검색만 닫는다 — 아래 배송지 폼은 그대로', async () => {
    const outer = vi.fn()
    function Form() { useBackButton(true, () => outer()); return <Host /> }
    window.addEventListener('keydown', outer)
    render(<Form />)
    const open = () => fireEvent.click(screen.getByTestId('address-field'))
    open(); await afterPop(() => window.history.back())
    expect(screen.queryByRole('dialog')).toBeNull()
    open(); await afterPop(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
    expect(screen.queryByRole('dialog')).toBeNull()
    open(); await afterPop(() => { fireEvent.click(screen.getByRole('button', { name: '닫기' })) })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(outer).not.toHaveBeenCalled()
    await afterPop(() => window.history.back())
    expect(outer).toHaveBeenCalledTimes(1) // 그다음 뒤로가기는 폼 차례
    window.removeEventListener('keydown', outer)
  })
  it('창은 이력 칸을 한 번만 쌓는다 — 글자를 칠 때마다 쌓이면 뒤로가기를 여러 번 눌러야 한다', () => {
    const push = vi.spyOn(window.history, 'pushState')
    function Form() { const [v, setV] = useState(''); useBackButton(true, () => {}); return <input aria-label="이름" value={v} onChange={(e) => setV(e.target.value)} /> }
    render(<Form />)
    for (const v of ['가', '가나', '가나다']) fireEvent.change(screen.getByLabelText('이름'), { target: { value: v } })
    expect(push).toHaveBeenCalledTimes(1)
    push.mockRestore()
  })
  it('닫지 않고 안에서 물러난 창은 다음 뒤로가기도 받는다', async () => {
    const back = vi.fn()
    function Steps() { useBackButton(true, back); return null }
    render(<Steps />)
    for (let i = 0; i < 2; i++) await afterPop(() => window.history.back())
    expect(back).toHaveBeenCalledTimes(2)
  })
  it('검색을 못 불러오면 직접 적는다 — 배송지는 우편번호 5자리까지', async () => {
    delete (window as unknown as { daum?: unknown }).daum
    const onZip = vi.fn()
    render(<Host needZip onZip={onZip} />)
    fireEvent.click(screen.getByTestId('address-field'))
    const s = document.head.querySelector<HTMLScriptElement>('script[src*="postcode.v2.js"]')!
    await act(async () => { s.onerror?.(new Event('error')) })
    fireEvent.change(await screen.findByLabelText('주소를 적어 주세요'), { target: { value: '부산 해운대구 해운대해변로 264' } })
    const ok = screen.getByRole('button', { name: '확인' }) as HTMLButtonElement
    expect(ok.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('우편번호 5자리'), { target: { value: '48095' } })
    fireEvent.click(ok)
    expect(saved()).toBe('부산 해운대구 해운대해변로 264')
    expect(onZip).toHaveBeenCalledWith('48095')
    expect(document.head.querySelector('script[src*="postcode.v2.js"]')).toBeNull() // 다음에 다시 불러온다
  })
})

describe('손으로 적는 주소 칸이 다시 생기지 않는다', () => {
  const USERS = ['src/pages/SellerStoreInfoPage.tsx', 'src/pages/SellerProspectsPage.tsx', 'src/pages/AddressManagementPage.tsx', 'src/pages/checkout/NewAddressFormModal.tsx',
    'src/pages/seller-business-info/BusinessInfoForm.tsx', 'src/pages/seller-meal-voucher/StoreStep.tsx', 'src/pages/seller-product-edit/StayDetailsFields.tsx', 'src/pages/seller-product-edit/VoucherFields.tsx',
    'src/pages/seller-product-new/MealVoucherFields.tsx', 'src/pages/agency-console/AgencyRegisterStoreCard.tsx', 'src/pages/admin-dongnedeal/ManualDealForm.tsx', 'src/components/seller/ManualPlaceForm.tsx', 'src/pages/GiftClaimPage.tsx', 'src/pages/store-new/StoreFindStep.tsx']
  it.each(USERS)('%s 는 공용 칸을 쓴다', (f) => { expect(readCode(f)).toContain('<AddressField') })
  it('<input> 이 주소 값을 직접 쓰는 곳은 유어애즈 명단(동네 이름만 아는 곳)뿐이다', () => {
    const files = execSync("git ls-files 'src/pages/**/*.tsx' 'src/pages/*.tsx' 'src/components/**/*.tsx'", { encoding: 'utf8' }).split('\n').filter((f) => f && !f.includes('design-variants'))
    const bad = files.filter((f) => /<input\b[^>]*?(value=\{[^}]*(\baddress|_address|[a-z]Addr(ess)?)\b(?![._])|name="(restaurant_|business_)?address")/.test(readCode(f)))
    expect(bad).toEqual(['src/pages/admin/AdminPartnerPoolPage.tsx'])
  })
})
