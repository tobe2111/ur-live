/** 2026-12-23 대표 "할인 모습이 안나오네? 그리고 사진 세로부분이 좀 짧은 느낌?" — 숙소 정가·할인율, 사진 4:3. */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import StayHeadCard from '@/pages/stay-detail/StayHeadCard'
import StayStickyBar from '@/pages/stay-detail/StayStickyBar'
import { stayListPrice, stayOffPct } from '@/shared/stay-list-price'
import { DETAIL_HERO_ASPECT, DETAIL_HERO_RATIO } from '@/shared/detail-hero-image'

const R = (p: string) => readFileSync(p, 'utf8')
const REF = { price: 144000, original_price: 160000 }
const noop = () => {}

describe('정가는 기본 1박 값에만 붙는다', () => {
  it('평일 1박·2박은 정가를 말한다', () => {
    expect(stayListPrice(144000, 1, REF)).toBe(160000)
    expect(stayListPrice(288000, 2, REF)).toBe(320000)
    expect(stayOffPct(144000, 160000)).toBe(10)
  })
  it('🔴 연휴 요금에 정가를 지어내지 않는다', () => {
    expect(stayListPrice(270000, 1, REF)).toBeNull()
    expect(stayListPrice(414000, 2, REF)).toBeNull()
    expect(stayListPrice(144000, 1, { price: 144000, original_price: 144000 })).toBeNull()
    expect(stayListPrice(144000, 1, null)).toBeNull()
  })
})

describe('화면', () => {
  const head = (listPrice: number | null) => renderToStaticMarkup(<StayHeadCard stay={{ property_type: 'pension' }} name="숙소" minPrice={144000} listPrice={listPrice} priceLabel="1박 총액" />)
  it('머리: 정가 취소선 + 할인율, 모르면 종전 그대로', () => {
    expect(head(160000)).toMatch(/<s [^>]*>160,000원<\/s>/); expect(head(160000)).toContain('10%')
    expect(head(null)).not.toMatch(/<s |%/)
  })
  it('하단 바: 담기 전에도 할인이 보이고, 응모 상품에는 안 보인다', () => {
    const bar = (raffle: { label: string; disabled: boolean; onApply: () => void } | null) => renderToStaticMarkup(<StayStickyBar minPrice={144000} listPrice={160000} nightsLabel="1박 총액" cartCount={0} cartTotalQty={0} cartSubtotal={0} onClear={noop} onBook={noop} onPickRoom={noop} raffle={raffle} />)
    expect(bar(null)).toContain('<s>160,000원</s>'); expect(bar(null)).toContain('10%')
    expect(bar({ label: '응모', disabled: false, onApply: noop })).not.toContain('160,000')
  })
  it('목록 셋도 같은 함수로 정가를 넘긴다 · 서버가 두 값을 싣는다', () => {
    for (const p of ['src/pages/StaysSearchPage.tsx', 'src/pages/stays/StayCurations.tsx', 'src/worker/utils/stays-first-screen.ts'])
      expect(R(p), p).toContain('original_price: stayListPrice(s.price_from, 1, s) ?? undefined')
    expect(R('src/features/group-buy/api/stays-public.routes.ts').match(/p\.price, p\.original_price/g)?.length).toBe(2)
  })
  it('사진 틀과 자르는 비율이 같다', () => {
    const [w, h] = DETAIL_HERO_ASPECT.split('/').map(Number)
    expect(w / h).toBeCloseTo(DETAIL_HERO_RATIO); expect(DETAIL_HERO_RATIO).toBeCloseTo(4 / 3)
  })
})
