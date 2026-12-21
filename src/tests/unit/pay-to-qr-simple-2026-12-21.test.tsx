/**
 * 🪙 2026-12-21 대표 "화면 전체 더 쉽게" 2번 — 결제부터 QR 까지.
 *   ① 결제 화면의 딜 카드는 한 줄로 접혀 시작한다(구매 창에서 이미 골랐다) — [변경]을 누르면 종전 카드 그대로.
 *   ② 결제 완료 [QR 바로 보기] → `/my-vouchers?qr=<코드>` → 지갑이 그 장의 QR 을 연다.
 *   값·계산·상한·결제 로직은 무변경(이 시험은 모양과 이동만 본다).
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import DealUseCard from '@/pages/pay/DealUseCard'

const R = (p: string) => readFileSync(resolve(__dirname, '../../', p), 'utf8')

describe('결제 → QR 단순화 (2026-12-21)', () => {
  it('① startCollapsed 면 한 줄 — 입력칸 없음, [변경]을 누르면 종전 카드', () => {
    const onChange = vi.fn()
    render(<DealUseCard goodsAmount={10000} dealMax={3000} value={3000} onChange={onChange} startCollapsed />)
    expect(screen.queryByLabelText('사용할 딜')).toBeNull()
    expect(screen.getByText('3,000딜')).toBeTruthy()
    fireEvent.click(screen.getByText('변경'))
    expect(screen.getByLabelText('사용할 딜')).toBeTruthy()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('① 기본값(startCollapsed 없음)은 종전처럼 펼친 카드', () => {
    render(<DealUseCard goodsAmount={10000} dealMax={3000} value={0} onChange={() => {}} />)
    expect(screen.getByLabelText('사용할 딜')).toBeTruthy()
  })

  it('① 결제 화면이 접힌 모양을 쓴다', () => {
    expect(R('pages/TossWidgetPayPage.tsx')).toMatch(/<DealUseCard[\s\S]{0,300}startCollapsed\s*\n\s*\/>/)
  })

  it('② 완료 화면 → ?qr=코드, 지갑이 그 장을 연다', () => {
    expect(R('pages/group-buy/PaymentCompleteTicket.tsx')).toContain('`/my-vouchers?qr=${encodeURIComponent(issued.code)}`')
    const w = R('pages/MyVouchersPage.tsx')
    expect(w).toMatch(/searchParams\.get\('qr'\)/)
    expect(w).toMatch(/v\.code === qrParam && isUsableWalletItem\(v\)/)
    expect(w).toMatch(/next\.delete\('qr'\)/)
    expect(w).toMatch(/!qrVoucher && !loading && !isError && <FirstVoucherSheet/)
  })
})
