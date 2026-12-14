/**
 * 💸 2026-12-14 대표 *"가격이랑 할인율 얹어줘. 어떻게 나오는지 보여줄래?"*
 *
 * 카톡 링크 미리보기(이용권 `/pass/:id`)에 **할인율·판매가·정가 취소선**을 얹는다.
 *   · 그 카드(SVG)는 **카카오 스크래퍼에게만** 준다 — 트위터·페북·슬랙은 SVG 를 그리지 않으므로
 *     그들에겐 2026-10-13 안 1-가(사진 한 장)가 그대로 간다.
 *   · 값은 `priceDisplay` SSOT(화면과 같은 할인율 — `Math.max(선언값, 계산값)`).
 *   · 가격이 있으면 유달이는 빠진다(마스코트 문서: "가격 옆 유달이" 금지).
 *
 * 이 시험이 못 막는 것: 카카오가 실제로 어떻게 그리는지(글꼴·잘림)는 카톡방에서만 보인다(E4).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { generatePassCardSVG, passPriceParts, approxTextWidth } from '@/worker/utils/og-pass-card'
import { buildDetailMeta } from '@/worker/utils/detail-ssr-meta'
import { isKakaoScrapUa, passPriceCardUrl, PASS_OG_VERSION } from '@/shared/pass-share-card'

const O = 'https://urdeal.kr'
const payload = JSON.stringify({ success: true, data: { id: 3053, name: '초밥 오마카세 런치 코스', restaurant_name: '스시마루', price: 61100, original_price: 74000, image_url: 'https://media.ur-team.com/u/a.jpg', group_buy_status: 'active' } })
const PHOTO = 'data:image/jpeg;base64,AAAA'

describe('💸 카톡 미리보기 가격 카드', () => {
  it('할인율·판매가·정가를 화면과 같은 규칙으로 계산한다', () => {
    expect(passPriceParts({ name: 'x', restaurant_name: null, price: 61100, original_price: 74000, discount_rate: 0 }))
      .toEqual({ discount: 17, price: '61,100원', original: '74,000원' })
    // 선언값이 더 크면 선언값(priceDisplay 의 Math.max)
    expect(passPriceParts({ name: 'x', restaurant_name: null, price: 9000, original_price: 10000, discount_rate: 30 })!.discount).toBe(30)
    // 가격이 없으면 종전 카드
    expect(passPriceParts({ name: 'x', restaurant_name: null })).toBeNull()
  })

  it('사진 카드에 가격이 들어가고 유달이는 빠진다', () => {
    const svg = generatePassCardSVG({ name: '초밥', restaurant_name: '스시마루', price: 61100, original_price: 74000 }, PHOTO, 'data:image/png;base64,UDAL')
    expect(svg).toContain('61,100원')
    expect(svg).toContain('17%')
    expect(svg).toContain('74,000원')
    expect(svg).not.toContain('UDAL')
    // 바깥 그림 참조 0 — 카카오는 SVG 속 외부 그림을 안 가져온다
    expect(svg).not.toMatch(/href="https?:/)
  })

  it('가격이 없으면 종전 카드(유달이 포함) 그대로', () => {
    const svg = generatePassCardSVG({ name: '초밥', restaurant_name: '스시마루' }, PHOTO, 'data:image/png;base64,UDAL')
    expect(svg).toContain('UDAL')
    expect(svg).not.toContain('원</text>')
  })

  it('사진 없는 카드에도 가격이 들어간다', () => {
    const svg = generatePassCardSVG({ name: '애견동반 카페', restaurant_name: '휴일도', price: 12000, original_price: 15000 }, null, 'data:image/png;base64,UDAL')
    expect(svg).toContain('12,000원')
    expect(svg).toContain('20%')
    expect(svg).not.toContain('UDAL')
  })

  it('글자 폭 어림 — 할인율 뒤 판매가가 겹치지 않는다', () => {
    expect(approxTextWidth('17%', 88)).toBeGreaterThan(130)
    expect(approxTextWidth('61,100원', 88)).toBeGreaterThan(approxTextWidth('9,400원', 88))
  })

  it('카카오 스크래퍼에게만 가격 카드, 다른 봇은 사진 한 장', () => {
    expect(isKakaoScrapUa('facebookexternalhit/1.1; kakaotalk-scrap/1.0; +https://devtalk.kakao.com/t/scrap/33984')).toBe(true)
    expect(isKakaoScrapUa('Twitterbot/1.0')).toBe(false)
    expect(isKakaoScrapUa(undefined)).toBe(false)
    const kakao = buildDetailMeta(payload, O, '/pass/3053', { kakaoScrap: true })!.ogImage
    expect(kakao).toBe(passPriceCardUrl(3053, O))
    expect(kakao).toBe(`${O}/api/og/group-buy/3053?v=${PASS_OG_VERSION}`)
    const other = buildDetailMeta(payload, O, '/pass/3053')!.ogImage
    expect(other).toContain('fit=cover')
  })

  it('워커가 UA 를 넘기고, 라우트가 가격·tier 할인을 읽는다', () => {
    const idx = readFileSync('src/worker/index.ts', 'utf8')
    expect(idx).toMatch(/buildDetailMeta\(ssrPayload, origin2, url\.pathname, \{ kakaoScrap: isKakaoScrapUa\(c\.req\.header\('user-agent'\)\) \}\)/)
    const route = readFileSync('src/worker/routes/og-image.routes.ts', 'utf8')
    expect(route).toMatch(/price, original_price, discount_rate, group_buy_tiers/)
    expect(route).toMatch(/maxTierDiscount\(product\.group_buy_tiers\)/)
  })
})
