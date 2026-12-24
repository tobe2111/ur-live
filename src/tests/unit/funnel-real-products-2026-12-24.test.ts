/**
 * 🛒 구매 깔때기 숫자가 사실을 말하는가 (2026-12-24)
 * ① 살 수 없는 예시 상품 조회로 "구매 누름 0건" 경고가 매일 나갔다 → 진짜 가게의 판매 중 상품만 센다.
 * ② 폰에서 첫 [구매하기] 는 시트만 열고 안 세어졌다 → 여는 순간 세고, 이어지는 결제 누름은 다시 세지 않는다.
 */
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { openLiveSchema, d1, insert } from '../helpers/live-d1'
import { readCode } from '../helpers/source-text'
import { loadFunnel7d, funnelSilenceWarnings } from '@/worker/utils/funnel-silence'
import { trackFunnel } from '@/lib/funnel'

describe('① 조회 수', () => {
  it('예시 상품·내린 상품 조회는 빼고, 다른 단계는 그대로 센다', async () => {
    const db = openLiveSchema()
    insert(db, 'products', { id: 1, name: '진짜', price: 1000, seller_id: 7, is_active: 1 })
    insert(db, 'products', { id: 2, name: '예시', price: 1000, seller_id: null, is_active: 1 })
    insert(db, 'products', { id: 3, name: '내림', price: 1000, seller_id: 7, is_active: 0 })
    const add = (event: string, p?: number) => insert(db, 'funnel_events', { event, fid: 'a', day: '2026-12-24', meta: p ? JSON.stringify({ p }) : null })
    for (let i = 0; i < 60; i++) add('product_viewed', 2)
    add('product_viewed', 3); add('product_viewed', 1); add('product_viewed', 1); add('app_open')
    const n = await loadFunnel7d(d1(db) as never)
    expect(n).toEqual({ product_viewed: 2, app_open: 1 })
    expect(funnelSilenceWarnings(n)).toEqual([])
  })
})

describe('② 구매 누름', () => {
  const sent: string[] = []
  beforeEach(() => {
    sent.length = 0; sessionStorage.clear(); localStorage.clear()
    Object.defineProperty(navigator, 'webdriver', { value: false, configurable: true })
    Object.defineProperty(navigator, 'sendBeacon', { value: vi.fn((_u: string, b: Blob) => { sent.push(String(b.size)); return true }), configurable: true })
  })
  it('같은 상품은 세션에 한 번, 다른 상품은 따로 센다', () => {
    trackFunnel('buy_clicked', { p: 1 }); trackFunnel('buy_clicked', { p: 1 }); trackFunnel('buy_clicked', { p: 2 })
    expect(sent.length).toBe(2)
  })
  it('폰의 첫 [구매하기] 가 센다', () => {
    expect(readCode('src/pages/group-buy/DealBottomBar.tsx')).toContain("if (open) trackFunnel('buy_clicked', { p: productId })")
  })
})
