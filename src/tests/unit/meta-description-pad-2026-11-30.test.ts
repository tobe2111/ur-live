/**
 * 📏 메타 설명 길이 보강 (2026-11-30 — Bing "메타 설명이 너무 짧다", 권장 150~160자)
 * 라이브 실측(bingbot UA): /pass 57~92자 · /map 76자 · 블로그 74자.
 * SSOT `src/shared/seo/meta-description-pad.ts`. 이 시험이 못 막는 것: 실제 라이브 HTML 길이(배포 뒤 bingbot UA 로 잰다).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { padMetaDescription, markdownSentences, META_DESC_MAX } from '@/shared/seo/meta-description-pad'
import { passDetailDescription } from '@/shared/seo/detail-description'
import { buildBlogPostMeta } from '@/features/blog/api/blog-ssr-meta'
import { CONSUMER_SURFACE_SEO } from '@/shared/seo/consumer-surfaces'

describe('padMetaDescription', () => {
  it('짧으면 덧붙이고 max 를 넘지 않는다', () => {
    const out = padMetaDescription('가'.repeat(60), ['나'.repeat(50) + '.', '다'.repeat(40) + '.', '라'.repeat(30) + '.'])
    expect(out.length).toBeGreaterThan(60)
    expect(out.length).toBeLessThanOrEqual(META_DESC_MAX)
  })
  it('이미 충분하면 byte-불변', () => {
    const base = '가'.repeat(155)
    expect(padMetaDescription(base, ['덧붙일 문장입니다.'])).toBe(base)
  })
  it('넘치는 문장은 건너뛰고 다음 문장을 본다(문장을 자르지 않는다)', () => {
    const out = padMetaDescription('가'.repeat(100), ['나'.repeat(80) + '.', '짧은 문장.'])
    expect(out).toBe('가'.repeat(100) + ' 짧은 문장.')
  })
})

describe('markdownSentences', () => {
  it('제목·목록·이미지를 버리고 문단의 완결 문장만', () => {
    const md = '# 제목\n\n![사진](https://x/y.png)\n\n교환권은 **기프티콘**처럼 쓰는 상품입니다. [유어딜](/)에서 살 수 있어요!\n\n- 목록 항목입니다.\n'
    expect(markdownSentences(md)).toEqual(['교환권은 기프티콘처럼 쓰는 상품입니다.', '유어딜에서 살 수 있어요!'])
  })
})

describe('표면별 길이', () => {
  it('/pass 짧은 설명이 140자 이상으로', () => {
    const s = passDetailDescription({ name: '닭도리탕', restaurant_name: '달빛한스푼', price: 31000, original_price: 35000, restaurant_address: '서울 서초구 반포대로 1', category: 'meal_voucher' })
    expect(s.length).toBeGreaterThanOrEqual(140)
    expect(s).toContain('식사 이용권입니다.')
  })
  it('/map 서버 메타 ≥ 140자, 클라 글자와 같다', () => {
    const d = CONSUMER_SURFACE_SEO['/map'].description
    expect(d.length).toBeGreaterThanOrEqual(140)
    expect(readFileSync('src/pages/RestaurantMapPage.tsx', 'utf8')).toContain(d)
  })
  it('블로그: 짧은 요약 + 본문 문장', () => {
    const payload = JSON.stringify({ data: { title: '교환권 가이드', slug: 'x', summary: '교환권이 무엇인지 쉽게 정리했습니다.', content: '교환권은 카페 쿠폰과 같은 기프티콘입니다. 유어딜에서는 딜로 결제합니다. 받은 바코드를 매장에서 보여 주면 됩니다. 유효기간 안에만 쓰면 됩니다. 선물하기도 할 수 있습니다.' } })
    const m = buildBlogPostMeta(payload, 'https://urdeal.kr')!
    expect(m.description.startsWith('교환권이 무엇인지 쉽게 정리했습니다.')).toBe(true)
    expect(m.description.length).toBeGreaterThan(80)
    expect(m.description.length).toBeLessThanOrEqual(META_DESC_MAX)
  })
  it('클라 블로그 상세가 같은 함수를 쓴다', () => {
    expect(readFileSync('src/pages/BlogDetailPage.tsx', 'utf8')).toMatch(/padMetaDescription\(stripBold\(post\.summary\), markdownSentences\(post\.content\)\)/)
  })
})
