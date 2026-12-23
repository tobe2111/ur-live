// @vitest-environment jsdom
/**
 * 🩸 '다음' 이 '등록' 까지 누르던 사고 (2026-12-24 라이브 재현)
 *   '다음'(type=button)과 '등록'(type=submit)이 같은 자리에서 바뀌어, React 가 버튼을 다시 쓰면 그 클릭이 제출로 이어졌다.
 *   사장님·에이전시는 3단계(수량·유효기간·예약)를 보지도 못하고 이용권이 올라갔다. 버튼 글자만 보는 시험으로는 안 잡힌다.
 *   ⚠️ 못 막는 것: 손으로 누른 클릭만 도중에 화면이 바뀐다. jsdom 의 `click()` 은 끝난 뒤에 바뀌어 사고가 재현되지 않는다 —
 *   그래서 결함은 아래 '같은 모양' 검사가 잡고, 첫 시험은 흐름(다음 → 저장 0 → 등록 → 저장 1)만 지킨다. 실물은 브라우저로 봤다.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const post = vi.fn()
const get = vi.fn((url: string) => Promise.resolve({ data: { success: true, data: url.includes('stores/context')
  ? { store_ready: true, store: { name: '시험 가게', address: '부산 해운대구', phone: '' } }
  : url.includes('fee-context') ? { channel_set: true, platform_fee_pct: 10 } : {} } }))
vi.mock('@/lib/api', () => ({ default: { get: (u: string) => get(u), post: (...a: unknown[]) => post(...a) } }))
import SellerMealVoucherNewPage from '@/pages/SellerMealVoucherNewPage'

const openStep2 = async () => {
  const { container } = render(<MemoryRouter initialEntries={['/seller/meal-voucher/new?category=meal_voucher']}><SellerMealVoucherNewPage embedded /></MemoryRouter>)
  await waitFor(() => expect(screen.getByRole('button', { name: '식사' })).toBeTruthy())
  const texts = container.querySelectorAll<HTMLInputElement>('form input:not([type=number]):not([type=file])')
  fireEvent.change(texts[0], { target: { value: '2인 세트' } })
  fireEvent.change(container.querySelector('form textarea')!, { target: { value: '등심 300g' } })
  const nums = container.querySelectorAll<HTMLInputElement>('form input[type=number]')
  fireEvent.change(nums[nums.length - 1], { target: { value: '25000' } })
  return container
}

describe('이용권 등록 위저드', () => {
  beforeEach(() => {
    localStorage.setItem('seller_token', 'x'); localStorage.setItem('seller_id', '1'); localStorage.setItem('user_type', 'seller')
    post.mockReset(); post.mockResolvedValue({ data: { success: true, data: { id: 9 } } })
  })

  it("🔴 '다음' 은 3단계로 갈 뿐 저장하지 않는다 — 저장은 '등록' 을 눌렀을 때만", async () => {
    const c = await openStep2()
    await act(async () => { (screen.getByRole('button', { name: /다음/ }) as HTMLButtonElement).click() })
    expect(c.querySelector('button[type=submit]')).toBeTruthy()
    expect(post).not.toHaveBeenCalled()
    await act(async () => { (c.querySelector('button[type=submit]') as HTMLButtonElement).click() })
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1))
  })

  it('다른 화면에도 같은 모양(key 없는 button ↔ submit 교체)이 없다', () => {
    const walk = (d: string): string[] => readdirSync(d).flatMap((n) => {
      const p = join(d, n); if (statSync(p).isDirectory()) return n === 'tests' ? [] : walk(p)
      return p.endsWith('.tsx') ? [p] : []
    })
    const bad: string[] = []; let seen = 0
    const btn = /<button\b[^<]{0,260}?type="(submit|button)"/g
    for (const f of walk('src')) {
      const s = readFileSync(f, 'utf8')
      if (!s.includes('type="submit"')) continue
      for (const m of s.matchAll(/<\/button>\s*\)\s*:\s*\(?\s*(<button\b[^<]{0,260}?type="(submit|button)")/g)) {
        const before = [...s.slice(0, m.index).matchAll(btn)].pop()
        if (!before || before[1] === m[2]) continue
        seen++
        const key = (t: string) => t.match(/\bkey="([^"]+)"/)?.[1]
        if (!key(before[0]) || !key(m[1]) || key(before[0]) === key(m[1])) bad.push(f)
      }
    }
    expect(seen).toBeGreaterThan(0)
    expect(bad).toEqual([])
  })
})
