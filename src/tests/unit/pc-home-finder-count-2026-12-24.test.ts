/**
 * 🦦 PC 홈 찾기 판의 숫자 — "부산에서 쓸 이용권이 n개 있어요" 는 지역 집계(`/api/regions`) 그대로다 (2026-12-24).
 *   막는 것: ① 그림과 다른 지역의 수를 말함 ② 전국인데 한 지역 수만 말함 ③ 모르는데 숫자를 지어냄.
 *   못 보는 것: 말풍선이 그려지는 모양(렌더해서 본다).
 */
import { describe, it, expect } from 'vitest'
import { countForScene } from '@/pages/pc-home/useRegionStats'
import { regionHeroFor } from '@/shared/home-region-hero'
import { stripStorePrefix } from '@/utils/deal-title'
import { availableActs, introLines } from '@/pages/pc-home/udal-guide'

const S = [['서울', 57], ['부산', 21], ['세종', 2], ['충남', 3]].map(([sido, count]) => ({ sido, count, indexable: true, sigungu: [] })) as never

describe('찾기 판 숫자', () => {
  it('그림이 가리키는 지역의 수 · 충남세종은 둘을 더한다 · 전국은 합계', () => {
    expect(countForScene(S, regionHeroFor({ regionKey: '부산' }))).toBe(21)
    expect(countForScene(S, regionHeroFor({ regionKey: '충남세종' }))).toBe(5)
    expect(countForScene(S, regionHeroFor({}))).toBe(83)
  })
  it('모르면 0 이고, 0 이면 유달이가 숫자를 말하지 않는다', () => {
    expect(countForScene([], regionHeroFor({}))).toBe(0)
    expect(countForScene(S, null)).toBe(0)
    expect(availableActs({ picks: [], popular: [], count: 0 })).not.toContain('bring')
    expect(introLines(regionHeroFor({}), 0).join(' ')).not.toMatch(/\d/)
  })
})

describe('대괄호 매장명도 제목에서 뺀다', () => {
  it('[플레이가비] 부산 … → 부산 … · 다른 이름의 대괄호는 그대로 · 이름뿐이면 원제목', () => {
    expect(stripStorePrefix('[플레이가비] 부산 영도 독채', '플레이가비')).toBe('부산 영도 독채')
    expect(stripStorePrefix('[평일] 런치 세트', '플레이가비')).toBe('[평일] 런치 세트')
    expect(stripStorePrefix('[플레이가비]', '플레이가비')).toBe('[플레이가비]')
  })
})
