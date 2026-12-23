// @vitest-environment jsdom
/**
 * 🔑 PIN 확인 창 — 입력칸 하나 · 버튼 하나 (2026-12-24)
 *   종전: 입력칸과 동그라미가 따로 있고, 설명 두 줄에 버튼이 넷(닫기·취소·확인·카카오)이었다. 틀린 까닭은 자판 뒤 알림에 떴다.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const post = vi.fn()
vi.mock('@/lib/api', () => ({ default: { post: (...a: unknown[]) => post(...a), get: vi.fn() } }))
import { SellerPinPrompt } from '@/components/auth/SellerPinPrompt'

const open = () => {
  const onVerified = vi.fn(); const onCancel = vi.fn()
  const { container } = render(<SellerPinPrompt onVerified={onVerified} onCancel={onCancel} />)
  const input = container.querySelector('input') as HTMLInputElement
  return { onVerified, onCancel, container, input, submit: container.querySelector('button[type=submit]') as HTMLButtonElement }
}

describe('PIN 확인 창', () => {
  beforeEach(() => post.mockReset())

  it('칸 하나, 눌러야 할 큰 버튼 하나 — 네 자리를 넣어야 켜진다', () => {
    const { container, input, submit } = open()
    expect(container.querySelectorAll('input')).toHaveLength(1)
    expect(container.querySelectorAll('.ur-btn-primary')).toHaveLength(1)
    fireEvent.change(input, { target: { value: '12a3' } })
    expect(input.value).toBe('123')
    expect(submit.disabled).toBe(true)
    fireEvent.change(input, { target: { value: '1234' } })
    expect(submit.disabled).toBe(false)
    expect(container.querySelectorAll('.ur-pin-dot')).toHaveLength(4)
  })
  it('틀리면 까닭을 그 자리에 적고 칸을 비운다 — 다시 치면 사라진다', async () => {
    post.mockResolvedValue({ data: { success: false, error: 'PIN이 맞지 않아요' } })
    const { input, submit, onVerified } = open()
    fireEvent.change(input, { target: { value: '9999' } }); fireEvent.click(submit)
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('PIN이 맞지 않아요'))
    expect(input.value).toBe('')
    expect(onVerified).not.toHaveBeenCalled()
    fireEvent.change(input, { target: { value: '1' } })
    expect(screen.getByRole('alert').textContent).toBe('')
  })
  it('맞으면 넘어간다 · PIN 이 없는 가게면 창을 닫는다', async () => {
    post.mockResolvedValueOnce({ data: { success: true } })
    const a = open()
    fireEvent.change(a.input, { target: { value: '1234' } }); fireEvent.click(a.submit)
    await waitFor(() => expect(a.onVerified).toHaveBeenCalledTimes(1))
    expect(post).toHaveBeenCalledWith('/api/seller/verify-pin', { pin: '1234' })
    post.mockRejectedValueOnce({ response: { data: { code: 'PIN_NOT_SET' } } })
    const b = open()
    fireEvent.change(b.input, { target: { value: '1234' } }); fireEvent.click(b.submit)
    await waitFor(() => expect(b.onCancel).toHaveBeenCalled())
  })
})
