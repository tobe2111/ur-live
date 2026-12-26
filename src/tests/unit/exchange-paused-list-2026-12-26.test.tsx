/**
 * 🔋 KT 충전이 모자라 못 사는 교환권은 **목록에서** 품절이라고 말한다 (2026-12-26).
 * 12-23 부터 잔액이 20원이라 2,260개를 하나도 못 샀는데, 목록은 값만 보여 상세 버튼까지 가야 알았다.
 * 못 보는 것: 충전한 뒤 목록 캐시(최대 15분)가 풀리는 시점.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { d1, openLiveSchema, insert } from '../helpers/live-d1'
import { markKtPaused, ktStoppedLine } from '@/features/group-buy/api/kt-balance-gate'
import { VoucherTile, VoucherCard } from '@/pages/vouchers/shared'
import { buildVouchersFirstScreen, buildVouchersPcFirstScreen } from '@/worker/utils/vouchers-first-screen'
import { readCode } from '../helpers/source-text'

vi.mock('@/hooks/queries', () => ({ usePrefetchGroupBuyProduct: () => () => {} }))

type Db = ReturnType<typeof openLiveSchema>
let raw: Db
const balance = (won: number | null) => {
  raw.exec("DELETE FROM platform_settings WHERE key = 'kt_alpha_biz_money_balance'")
  if (won != null) insert(raw, 'platform_settings', { key: 'kt_alpha_biz_money_balance', value: String(won) })
}
beforeEach(() => {
  raw = openLiveSchema()
  const P = { is_active: 1, deal_only: 1, auto_voucher_send: 1, category: '커피/음료' }
  insert(raw, 'products', { ...P, id: 1, name: '아메리카노', price: 1500, kt_alpha_gift_code: 'G1' })
  insert(raw, 'products', { ...P, id: 2, name: '케이크', price: 30000, kt_alpha_gift_code: 'G2' })
  insert(raw, 'products', { ...P, id: 3, name: 'KT 가 안 보내는 것', price: 9000, kt_alpha_gift_code: null })
})
const rows = [{ id: 1 }, { id: 2 }, { id: 3 }]
const flags = async () => (await markKtPaused(d1(raw), rows)).map((r) => (r as { kt_paused?: boolean }).kt_paused === true)

describe('목록 표시', () => {
  it('잔액보다 비싼 교환권에만 붙는다', async () => {
    balance(20); expect(await flags()).toEqual([true, true, false])
    balance(1500); expect(await flags()).toEqual([false, true, false])
  })
  it('잔액을 모르면 품절이라고 하지 않는다', async () => {
    balance(null); expect(await flags()).toEqual([false, false, false])
  })
  it('목록 API 가 교환권 목록에 붙인다', () => {
    expect(readCode('src/features/products/api/products.routes.ts')).toMatch(/filter\.dealOnly && Array\.isArray\(result\.data\) \? await markKtPaused\(DB, result\.data\)/)
  })
})

describe('화면', () => {
  const p = { id: 1, name: '아메리카노', price: 1500, sold_count: 3, brand_name: '컴포즈커피', dominant_color: '#aabbcc' }
  const html = (kt_paused: boolean) => {
    const one = { ...p, kt_paused }
    const seed = JSON.stringify({ success: true, data: [one] })
    return {
      tile: render(<MemoryRouter><VoucherTile p={one} aboveFold /></MemoryRouter>).container.innerHTML,
      card: render(<MemoryRouter><VoucherCard p={one} aboveFold /></MemoryRouter>).container.innerHTML,
      phone: buildVouchersFirstScreen(seed, '', 'n'),
      pc: buildVouchersPcFirstScreen(seed, '', 'n'),
    }
  }
  it('네 곳(앱 폰·앱 PC·서버 폰·서버 PC)이 똑같이 흐리게 그리고 품절이라 말한다', () => {
    for (const [k, h] of Object.entries(html(true))) {
      expect(h, k).toContain('일시 품절'); expect(h, k).toMatch(/aspect-square[^"]* opacity-40"/); expect(h, k).not.toContain('구매 3')
    }
  })
  it('살 수 있으면 종전 그대로다', () => {
    for (const [k, h] of Object.entries(html(false))) {
      expect(h, k).not.toContain('일시 품절'); expect(h, k).not.toContain('opacity-40'); expect(h, k).toContain('구매 3')
    }
  })
  it('상세는 멈췄을 때 수량 칸과 잔액 칸을 안 그린다', () => {
    const d = readCode('src/pages/VoucherDetailPage.tsx')
    expect(d).toContain('{loggedIn && !paused && (')
    expect(d).toMatch(/\{!paused && \(\s*<div className="flex items-center border/)
  })
})

describe('운영 메일', () => {
  it('하나도 못 팔 때만 한 줄로 말한다', async () => {
    balance(20); expect(await ktStoppedLine(d1(raw))).toMatch(/교환권 판매 멈춤: KT 충전 잔액 20원/)
    balance(1500); expect(await ktStoppedLine(d1(raw))).toBeNull()
    balance(null); expect(await ktStoppedLine(d1(raw))).toBeNull()
    expect(readCode('src/worker/cron/ops-daily-digest.ts')).toContain('if (line) lines.push(line)')
  })
})
