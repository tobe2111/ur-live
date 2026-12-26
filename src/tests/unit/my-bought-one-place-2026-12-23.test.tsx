/**
 * 🧭 마이 — 산 것은 '마이 딜' 한 구역 (2026-12-23 대표 *"가게 사장님, 인플루언서, 에이전시가 헷갈릴만한 부분들 개선이 필요해. 심플하게"*)
 * 설계: docs/design/my-bought-one-place-2026-12-23.md
 *
 * ① 구역 제목 바로 아래 첫 두 줄이 내 딜 · 내 이용권이고, 산 것의 이름은 전부 '내 …' 다(파는 쪽 '이용권 등록·관리' 와 안 섞인다)
 * ② 기다리는 주문이 있으면 '주문' 줄의 값이 파란 글자로 선다
 * ③ '판매 중 N개' 는 가게 이름 아래 한 곳
 * ④ 이틀 안에 끝나는 이용권이 있으면 '내 이용권' 줄이 말한다 · ⑤ 화면 테마는 한 줄이고 셋 다 그 자리에 보인다
 * ⚠️ 못 보는 것: 실제 자리·밀림(그려서 · 라이브에서 잰다).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('@/lib/api', () => ({ default: { get: vi.fn(async () => ({ data: { success: true, data: { balance: 1200, free_balance: 200 } } })) } }))

import ShoppingGroup from '@/pages/user-profile/ShoppingGroup'
import MyStats from '@/pages/user-profile/MyStats'
import { readCode } from '../helpers/source-text'
import ThemeToggleSection from '@/components/settings/ThemeToggleSection'
import { ListRow } from '@/pages/user-profile/list-grammar'

const SECTION = readFileSync('src/pages/user-profile/SellerSection.tsx', 'utf8')
const counts = { voucher: 3, coupon: 0, gifticon: 0, gifticonAny: true, wish: 0 } as never

beforeEach(() => { localStorage.clear(); localStorage.setItem('user_id', '1') })

describe('① 산 것은 한 구역', () => {
  it('제목 다음이 내 딜 → 내 이용권 → 나머지 순서다', async () => {
    const { container } = render(<MemoryRouter><ShoppingGroup counts={counts} head={<MyStats voucher={3} coupon={0} />} /></MemoryRouter>)
    await screen.findByText('1,200')
    const text = container.textContent ?? ''
    const at = ['마이 딜', '내 딜', '내 이용권, 숙소 예약', '내 교환권', '찜, 단골 가게', '내 리뷰'].map((w) => text.indexOf(w))
    expect(at.every((n, i) => n > -1 && (i === 0 || n > at[i - 1])), text).toBe(true)
    expect(screen.getByText('내 이용권, 숙소 예약').closest('a')?.getAttribute('href')).toBe('/my-vouchers')
  })
  it('소개해 본 사람에게만 소개비 줄이 서고, 새 제안이 금액보다 먼저다', () => {
    const at = (intro?: { amount: number; proposals: number } | null) => { const r = render(<MemoryRouter><ShoppingGroup counts={counts} intro={intro} /></MemoryRouter>); const out = screen.queryByText('소개비')?.closest('button')?.textContent; r.unmount(); return out }
    expect(at(null)).toBeUndefined()
    expect(at({ amount: 12000, proposals: 0 })).toContain('12,000원')
    expect(at({ amount: 12000, proposals: 1 })).toContain('새 제안 1')
    expect(readCode('src/pages/user-profile/ShoppingGroup.tsx')).toContain("label: '소개비', path: '/influencer/settlement'")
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

describe('④ 곧 끝나는 이용권', () => {
  const show = (soon: number | null) => render(<MemoryRouter><MyStats voucher={3} voucherSoon={soon} coupon={0} /></MemoryRouter>)
  it('오늘이면 오늘까지, 아니면 남은 일수', () => {
    const a = show(0)
    expect(screen.getByText('오늘까지').className).toContain('text-tone-bad')
    a.unmount()
    show(2)
    expect(screen.getByText('2일 남음')).toBeTruthy()
  })
  it('없으면 아무 말도 안 한다', () => {
    const { container } = show(null)
    expect(container.textContent).not.toMatch(/오늘까지|남음/)
  })
  it('기준은 지갑과 같은 상수다', () => {
    const hook = readFileSync('src/pages/user-profile/useMyCounts.ts', 'utf8')
    expect(hook).toContain('d <= URGENT_DAYS')
    expect(hook).toContain("from '@/pages/my-vouchers/expiry'")
  })
})

describe('⑤ 화면 테마 한 줄', () => {
  it('셋 다 보이고, 누르면 바뀐다', () => {
    const { container } = render(<ThemeToggleSection />)
    expect(screen.getAllByRole('radio').map((r) => r.getAttribute('aria-label'))).toEqual(['시스템', '라이트', '다크'])
    fireEvent.click(screen.getByRole('radio', { name: '다크' }))
    expect(screen.getByRole('radio', { name: '다크' }).getAttribute('aria-checked')).toBe('true')
    expect(container.textContent).toBe('화면 테마')
    expect(container.querySelector('[style*="translateX(200%)"]')).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: '라이트' }))
  })
  it('에이전시 마이도 같은 줄을 쓴다', () => {
    expect(readFileSync('src/pages/agency-console/AgencyMyPage.tsx', 'utf8')).toContain('<ThemeToggleSection')
  })
  it('에이전시 폰 화면은 바깥 판이 없다 — 머리·설정과 왼쪽 끝이 같다', () => {
    for (const f of ['AgencyStoresPanel', 'AgencyStorePlate']) expect(readCode(`src/pages/agency-console/${f}.tsx`), f).not.toMatch(/bg-surface|shadow-lift/)
  })
})

describe('⑥ 설명 글자를 달지 않는다 (대표 "최대한 심플하고 쉽게 … 부연설명을 넣어달라는거 아니야")', () => {
  const bare = readCode
  it('사장님 구역 — 이름과 값만', () => {
    const s = bare('src/pages/user-profile/SellerSection.tsx')
    for (const w of ['손님 QR 찍기', '올리기, 가격 고치기', '매주 자동 입금', '지난 주문 · 환불']) expect(s, w).not.toContain(w)
  })
  it('설정 · 로그인 전 · 에이전시', () => {
    expect(bare('src/pages/UserProfilePage.tsx')).not.toMatch(/kakaoConsultHours|developerApiHint/)
    expect(bare('src/pages/guest/GuestMyPage.tsx')).not.toContain('lockedHint')
    expect(bare('src/pages/agency-console/AgencySection.tsx')).not.toContain('수수료와 소개비')
  })
})
