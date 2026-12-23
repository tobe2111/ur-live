/**
 * 🧭 마이 — 산 것은 '마이 딜' 한 구역 (2026-12-23 대표 *"가게 사장님, 인플루언서, 에이전시가 헷갈릴만한 부분들 개선이 필요해. 심플하게"*)
 * 설계: docs/design/my-bought-one-place-2026-12-23.md
 *
 * ① 구역 제목 바로 아래 첫 두 줄이 내 딜 · 내 이용권이고, 산 것의 이름은 전부 '내 …' 다(파는 쪽 '이용권 등록·관리' 와 안 섞인다)
 * ② 기다리는 주문이 있으면 '주문' 줄의 값이 파란 글자로 선다
 * ③ '판매 중 N개' 는 가게 이름 아래 한 곳
 * ⚠️ 못 보는 것: 실제 자리·밀림(그려서 · 라이브에서 잰다).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('@/lib/api', () => ({ default: { get: vi.fn(async () => ({ data: { success: true, data: { balance: 1200, free_balance: 200 } } })) } }))

import ShoppingGroup from '@/pages/user-profile/ShoppingGroup'
import MyStats from '@/pages/user-profile/MyStats'
import { ListRow } from '@/pages/user-profile/list-grammar'

const SECTION = readFileSync('src/pages/user-profile/SellerSection.tsx', 'utf8')
const counts = { voucher: 3, coupon: 0, gifticon: 0, wish: 0 } as never

beforeEach(() => { localStorage.clear(); localStorage.setItem('user_id', '1') })

describe('① 산 것은 한 구역', () => {
  it('제목 다음이 내 딜 → 내 이용권 → 나머지 순서다', async () => {
    const { container } = render(<MemoryRouter><ShoppingGroup counts={counts} head={<MyStats voucher={3} coupon={0} />} /></MemoryRouter>)
    await screen.findByText('1,200')
    const text = container.textContent ?? ''
    const at = ['마이 딜', '내 딜', '내 이용권', '내 교환권', '내 리뷰'].map((w) => text.indexOf(w))
    expect(at.every((n, i) => n > -1 && (i === 0 || n > at[i - 1])), text).toBe(true)
    expect(screen.getByText('내 이용권').closest('a')?.getAttribute('href')).toBe('/my-vouchers')
  })
  it('무상 딜 안내는 내 딜 바로 아래에 붙는다', async () => {
    const { container } = render(<MemoryRouter><MyStats voucher={3} coupon={0} /></MemoryRouter>)
    await screen.findByText('1,200')
    const text = container.textContent ?? ''
    expect(text.indexOf('무상 리워드 200딜')).toBeGreaterThan(text.indexOf('내 딜'))
    expect(text.indexOf('무상 리워드 200딜')).toBeLessThan(text.indexOf('내 이용권'))
  })
})

describe('② 손이 필요한 값만 파랗다', () => {
  it('accent 줄', () => {
    render(<><ListRow icon={null} label="주문" hint="확인 대기 2건" accent onClick={() => {}} /><ListRow icon={null} label="정산" hint="매주 자동 입금" onClick={() => {}} /></>)
    expect(screen.getByText('확인 대기 2건').className).toContain('text-brand-text')
    expect(screen.getByText('매주 자동 입금').className).not.toContain('text-brand-text')
  })
})

describe('③ 같은 숫자를 두 번 안 적는다', () => {
  it('판매 중 개수는 머리줄 한 곳', () => {
    expect(SECTION.match(/판매 중 \$\{/g)?.length).toBe(1)
  })
})
