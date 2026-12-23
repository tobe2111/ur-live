/** 🖼️ PC 홈 아래 띠의 폰은 실제 이용권만 보여 준다 (2026-12-24 대표 "이거 변경해주고"). */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { pickPhoneDeals } from '@/pages/pc-home/PcHomeAppBand'

const d = (id: number, o: Record<string, unknown> = {}) => ({ id, name: `이용권 ${id}`, price: 1000 * id, image_url: `/p${id}.webp`, restaurant_name: `가게 ${id}`, ...o })

describe('폰에 넣을 이용권', () => {
  it('사진이나 가격이 없는 것, 같은 가게와 같은 사진은 건너뛴다', () => {
    const list = [d(1), d(2, { image_url: '' }), d(3, { price: 0 }), d(4, { restaurant_name: '가게 1' }), d(5, { image_url: '/p1.webp' }), d(6), d(7), d(8), d(9), d(10)]
    expect(pickPhoneDeals(list).map((x) => x.id)).toEqual([1, 6, 7, 8, 9])
  })
  it('모자라면 지어내지 않고 폰을 그리지 않는다', () => {
    expect(pickPhoneDeals([d(1), d(2), d(3), d(4)])).toEqual([])
    const src = readFileSync('src/pages/pc-home/PcHomeAppBand.tsx', 'utf-8')
    expect(src).toContain('{deals.length > 0 && (')
    for (const fake of ['스타벅스', '감성네일', '연남 브런치', '4.9']) expect(src).not.toContain(fake)
  })
})
