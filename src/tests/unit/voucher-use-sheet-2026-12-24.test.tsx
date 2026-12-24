// @vitest-environment jsdom
/**
 * 🎟️ 매장에서 이용권을 쓰는 순간 (2026-12-24 라이브에서 가짜 이용권으로 재현한 네 가지)
 *   ① 60초 안에 취소해도 뒤 화면에 '사용 완료' 도장이 남았다 ② 처음 60초 동안 완료 화면을 닫을 수 없었다
 *   ③ 확인코드 매장인데 한 번 헛눌러야 코드 칸이 나왔다 ④ 직원만 찍는 매장에도 눌러도 안 되는 버튼이 있었다
 * 못 막는 것: 버튼이 실제로 화면 안에 보이는지(jsdom 엔 레이아웃이 없다) — 브라우저로 본다.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

let mode = 'self_free'
const post = vi.fn()
vi.mock('@/lib/api', () => {
  const get = (u: string) => Promise.resolve({ data: { success: true, data: u.includes('redemption-info') ? { mode, conditions: [] } : u.includes('/verify/') ? { status: 'unused' } : [] } })
  const api = { get, post: (...a: unknown[]) => post(...a) }
  return { default: api, api }
})
import QRModal from '@/pages/my-vouchers/QRModal'
import type { Voucher } from '@/pages/my-vouchers/types'

const voucher = { id: 1, code: 'TEST2468', status: 'unused', product_name: '시험 이용권', restaurant_name: '시험 매장', created_at: new Date().toISOString(), expires_at: '2027-12-31 00:00:00' } as unknown as Voucher
const open = () => render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><QRModal voucher={voucher} onClose={() => {}} /></MemoryRouter></QueryClientProvider>)
const useBtn = { name: '현장에서 사용하기' }

describe('이용권 사용 화면', () => {
  beforeEach(() => { post.mockReset(); post.mockResolvedValue({ data: { success: true, data: { storeName: '시험 매장', cancelableUntil: Date.now() + 60000 } } }) })

  it('🔴 사용한 뒤 바로 취소하면 다시 쓸 수 있는 화면으로 돌아온다 · 그 사이에도 닫을 수 있다', async () => {
    mode = 'self_free'
    open()
    fireEvent.click(await screen.findByRole('button', useBtn))
    fireEvent.click(await screen.findByRole('button', { name: '사용하기' }))
    const undo = await screen.findByRole('button', { name: /잘못 눌렀어요/ }, { timeout: 5000 })
    expect(screen.getByRole('button', { name: '완료' })).toBeTruthy()
    fireEvent.click(undo)
    await waitFor(() => expect(screen.getByRole('button', useBtn)).toBeTruthy())
    expect(screen.queryByText('사용 완료')).toBeNull()
  })

  it('🔴 확인코드 매장은 처음부터 코드 칸이 나온다', async () => {
    mode = 'store_code'
    open()
    fireEvent.click(await screen.findByRole('button', { name: '매장 확인코드 입력' }))
    expect(await screen.findByPlaceholderText('매장 확인코드')).toBeTruthy()
    expect(post).not.toHaveBeenCalled()
  })

  it('🔴 직원만 찍는 매장엔 손님이 누를 버튼이 없다', async () => {
    mode = 'scan_only'
    open()
    await screen.findByText('사장님이 찍으면 바로 바뀌어요')
    expect(screen.queryByRole('button', useBtn)).toBeNull()
  })
})
