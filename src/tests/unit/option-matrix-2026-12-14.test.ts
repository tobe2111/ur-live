/**
 * 🧩 2026-12-14 2축 옵션 — 쇼핑 기본 기능 갭 #6.
 *
 * 지키는 것: 조합 행 모양("축1 / 축2")을 화면이 알아보고 두 줄로 나눠 고른다 · 판매자는 조합을 한 번에 만든다 ·
 *   주문·재고·환불 경로는 option_id 하나 그대로(이 기능이 그 경로를 건드리지 않는다).
 * 못 막는 것: 실제 화면에서 두 줄 고르기의 손맛 — 배포 뒤 상품 하나로 확인.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { parseOptionMatrix, buildOptionCombinations, parseAxisValues, MAX_OPTION_COMBINATIONS } from '@/shared/option-matrix'

describe('조합 만들기', () => {
  it('두 축의 모든 조합 · 구분자 문자는 값에서 지운다', () => {
    const rows = buildOptionCombinations('색상', parseAxisValues('블랙, 화이트, 블랙'), '사이즈', parseAxisValues('S,M\nL'), { stock: 5 })
    expect(rows).toHaveLength(6)
    expect(rows[0]).toEqual({ option_type: '색상 / 사이즈', option_value: '블랙 / S', price_adjustment: 0, stock: 5 })
    expect(parseAxisValues('A/B, ,C')).toEqual(['AB', 'C'])
  })
  it('상한 100조합 · 빈 축이면 0', () => {
    const many = Array.from({ length: 20 }, (_, i) => `v${i}`)
    expect(buildOptionCombinations('a', many, 'b', many, { stock: 1 })).toHaveLength(MAX_OPTION_COMBINATIONS)
    expect(buildOptionCombinations('a', [], 'b', ['x'], { stock: 1 })).toHaveLength(0)
  })
})

describe('화면이 알아보기', () => {
  const rows = buildOptionCombinations('색상', ['블랙', '화이트'], '사이즈', ['S', 'M'], { stock: 3 }).map((r, i) => ({ ...r, id: i + 1 }))
  it('조합 행이면 두 축으로 나눈다', () => {
    const m = parseOptionMatrix(rows)!
    expect(m.axes).toEqual(['색상', '사이즈'])
    expect(m.first).toEqual(['블랙', '화이트'])
    expect(m.second).toEqual(['S', 'M'])
    expect(m.find('화이트', 'M')?.id).toBe(4)
    expect(m.find('화이트', 'XL')).toBeUndefined()
  })
  it('옛 한 축 옵션·섞인 옵션은 한 줄 목록 그대로(null)', () => {
    expect(parseOptionMatrix([{ option_type: '색상', option_value: '블랙' }, { option_type: '색상', option_value: '화이트' }])).toBeNull()
    expect(parseOptionMatrix([...rows, { option_type: '색상', option_value: '레드', id: 9 }])).toBeNull()
    expect(parseOptionMatrix(rows.slice(0, 1))).toBeNull()
  })
})

describe('배선', () => {
  it('구매 화면은 조합이면 두 줄 고르기를 쓴다(기본·픽업 둘 다)', () => {
    const p = readFileSync('src/pages/product-detail/PurchasePicker.tsx', 'utf8')
    expect(p).toMatch(/const matrix = parseOptionMatrix\(options\)/)
    expect(p.match(/<OptionMatrixPicker /g)?.length).toBe(2)
  })
  it('판매자 옵션 폼에 조합 만들기가 붙어 있다', () => {
    expect(readFileSync('src/components/ProductOptionForm.tsx', 'utf8')).toMatch(/<OptionMatrixBuilder /)
  })
})
