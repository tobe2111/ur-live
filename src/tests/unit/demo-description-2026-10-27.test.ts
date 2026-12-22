/**
 * ✍️ 2026-10-27 (대표 "AI 연결했으면 데모 이용권 상품 구성 및 설명도 더 자세히"): 데모 매장은 **실제 가게**라
 *   확인 못 한 사실을 쓰면 남의 가게에 대해 거짓말을 하게 된다. 금지어에 걸리면 글을 버린다.
 * 못 보는 것: 실제 AI 출력 품질(라이브 회차의 하트비트 `descWritten` + 눈 판정).
 */
import { describe, it, expect } from 'vitest'
import { parseDescReply, descPrompt } from '@/worker/cron/demo-description'
import { readCode } from '../helpers/source-text'

const ok = JSON.stringify({ items: ['곱창 모둠 2인분', '볶음밥 1인분'] })

describe('AI 데모 설명', () => {
  it('정상 응답은 상품 구성 글머리로', () => {
    const r = parseDescReply(ok)
    expect(r?.description).toBe('• 곱창 모둠 2인분\n• 볶음밥 1인분')
  })
  it.each([
    ['영업시간', '영업시간 오전 11시부터'],
    ['주차', '주차 가능'],
    ['금액', '1인 15,000원 상당'],
    ['수상', '미슐랭 소개 메뉴'],
  ])('확인 못 한 사실(%s)이 있으면 버린다', (_k, line) => {
    expect(parseDescReply(JSON.stringify({ items: ['곱창 모둠 2인분', line] }))).toBeNull()
  })
  it('형식이 틀리면 버린다', () => {
    expect(parseDescReply('좋은 가게예요')).toBeNull()
    expect(parseDescReply(JSON.stringify({ items: ['하나'] }))).toBeNull()
  })
  it('프롬프트가 지어내기 금지를 말한다', () => {
    const p = descPrompt({ category: 'meal_voucher', offerName: 'A', offerDesc: 'B' })
    expect(p).toMatch(/지어내지 마라/)
    expect(p).toMatch(/영업시간, 주차/)
  })
  it('가게를 묘사하지 않는다. 시범 상품에는 소개할 실제 가게가 없다 (2026-12-22)', () => {
    expect(descPrompt({ category: null, offerName: 'A', offerDesc: 'B' })).toMatch(/가게를 묘사하지 마라/)
    expect(readCode('src/worker/cron/demo-description.ts')).not.toMatch(/long_description|image_url/)
  })
  it('사진 정비 크론에 배선되고, 동네딜 데모만 대상이다', () => {
    expect(readCode('src/worker/cron/demo-image-rehost.ts')).toMatch(/writeDemoDescriptions\(env\)/)
    expect(readCode('src/worker/cron/demo-description.ts')).toMatch(/slug LIKE 'demo-deal-%'/)
  })
})
