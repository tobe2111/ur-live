/**
 * 🛒 사는 길에서 한 번 덜 누르고, 막혔을 때 다음 행동을 안다 (2026-12-25)
 *   ⚠️ 못 보는 것: 실제 결제창(토스)이 뜨는지. 라이브에서 눌러 본다.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { readFileSync } from 'node:fs'
import { onlyRoomId } from '@/pages/stay-detail/stay-pick'
import StayStickyBar from '@/pages/stay-detail/StayStickyBar'
import StoreReportSheet from '@/components/store/StoreReportSheet'
import { loginReason } from '@/shared/login-page'
import { loginPathFromHere } from '@/utils/login-return'
import { readCode } from '../helpers/source-text'

const room = (over = {}) => ({ room_id: 9, available: true, max_guests: 4, ...over })

describe('객실이 하나뿐인 숙소', () => {
  it('묵을 수 있는 객실이 하나면 그 객실을 미리 고른다', () => {
    expect(onlyRoomId([room()], 2)).toBe(9)
    expect(onlyRoomId([], 2)).toBeNull()
    expect(onlyRoomId([room(), room({ room_id: 10 })], 2), '둘이면 손님이 고른다').toBeNull()
    expect(onlyRoomId([room(), room({ room_id: 10, available: false })], 2), '하나가 매진이어도 어떤 객실인지는 보고 고른다').toBeNull()
    expect(onlyRoomId([room({ available: false })], 2)).toBeNull()
    expect(onlyRoomId([room()], 5), '인원이 넘으면 고르지 않는다').toBeNull()
  })
  it('하단 버튼이 바로 예약하기이고, 비울 것도 객실 수도 말하지 않는다', () => {
    const book = vi.fn()
    const bar = (onClear?: () => void) => render(<StayStickyBar minPrice={171000} nightsLabel="1박 총액" cartCount={1} cartTotalQty={1} cartSubtotal={171000} onClear={onClear} onBook={book} onPickRoom={() => {}} />)
    const { container, unmount } = bar()
    expect(container.textContent).toContain('1박 총액')
    expect(container.textContent).not.toMatch(/비우기|1객실/)
    fireEvent.click(screen.getByRole('button', { name: '예약하기' }))
    expect(book).toHaveBeenCalledTimes(1)
    unmount()
    expect(bar(() => {}).container.textContent).toMatch(/1객실.*비우기/)
  })
  it('화면이 그렇게 쓴다', () => {
    const p = readCode('src/pages/StayDetailPage.tsx')
    expect(p).toMatch(/if \(rooms\.length === 1\) setCartQty\(onlyRoom \?/)
    expect(p).toMatch(/onClear=\{onlyRoom \? undefined :/)
  })
})

describe('로그인과 실패', () => {
  it('결제하다 온 사람에게는 결제로 이어진다고 말한다', () => {
    const back = new URL(loginPathFromHere('/pass/2915?via=login&qty=2'), 'https://x.kr').searchParams.get('returnUrl')
    expect(back).toBe('/pass/2915?via=login&qty=2')
    expect(loginReason(back)).toBe('로그인하면 바로 결제로 이어져요')
    expect(loginReason('/pass/2915?via=apply')).toBe('로그인하면 보던 이용권으로 돌아가요')
    expect(readCode('src/pages/GroupBuyDetailPage.tsx')).toMatch(/navigate\(loginPathFromHere\(`\$\{window\.location\.pathname\}\?via=login&qty=/)
  })
  it('결제를 시작하지 못하면 무엇을 할지 말한다(6개 언어)', () => {
    for (const l of ['ko', 'en', 'ja', 'zh', 'es', 'fr']) {
      const v = JSON.parse(readFileSync(`public/locales/${l}/translation.json`, 'utf8')).pass.toast.joinFailed as string
      expect(v, l).not.toMatch(/TODO|참여/)
      expect(v.length, l).toBeGreaterThan(8)
    }
  })
})

describe('예시 이용권 제보', () => {
  it('되찾을 매장이 없으면 되찾기를 약속하지 않는다', () => {
    const t = (sellerId?: number) => { const r = render(<MemoryRouter><StoreReportSheet sellerId={sellerId} productId={1} onClose={() => {}} /></MemoryRouter>); const x = r.container.textContent; r.unmount(); return x }
    expect(t()).toContain('이 페이지를 내려 드려요')
    expect(t()).not.toContain('주인 자리를 되찾을')
    expect(t(7)).toContain('주인 자리를 되찾을')
  })
})
