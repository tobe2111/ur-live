/** ❓ 질문·답의 한국어는 질문 화면(CONCEPT_FAQ)에만 실린다. 모든 화면이 받는 ko 묶음에 또 싣지 않는다 (2026-12-24). */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { collectDefaultValueUses, koDefaultOnlyKeys } from '../../../scripts/i18n-split.mjs'
import { CONCEPT_FAQ } from '@/shared/seo/concept-content'

const ko = JSON.parse(readFileSync('public/locales/ko/translation.json', 'utf-8'))
const uses = collectDefaultValueUses(process.cwd())
const moved = koDefaultOnlyKeys(ko, uses).filter((k) => /^faq\.[qa]\d+$/.test(k))
const same = new Map(CONCEPT_FAQ.flatMap((f) => [[f.key, f.question], [f.key.replace('.q', '.a'), f.answer]] as [string, string][]))

describe('ko 묶음에서 뺀 질문·답', () => {
  it('숙소 답 넷을 포함해 대부분 빠진다', () => {
    expect(moved.length).toBeGreaterThanOrEqual(25)
    for (const n of [17, 18, 19, 20]) expect(moved).toContain(`faq.a${n}`)
  })
  it('뺀 글은 화면 기본값과 한 글자도 다르지 않다', () => {
    const shown = moved.filter((k) => same.has(k)) // 배송 질문은 데이터에만 있고 지금 화면엔 안 나온다
    expect(shown.length).toBeGreaterThanOrEqual(20)
    for (const k of shown) expect(same.get(k), k).toBe(ko.faq[k.slice(4)])
  })
  it('ko 파일 글이 기본값과 다르면 남긴다', () => {
    const other = { ...ko, faq: { ...ko.faq, a18: '다른 글' } }
    expect(koDefaultOnlyKeys(other, uses)).not.toContain('faq.a18')
  })
})
