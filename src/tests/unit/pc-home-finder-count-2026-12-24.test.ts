/** 🏷️ 카드 제목에서 매장명을 두 번 말하지 않는다 (2026-12-24). */
import { describe, it, expect } from 'vitest'
import { stripStorePrefix } from '@/utils/deal-title'

describe('대괄호 매장명도 제목에서 뺀다', () => {
  it('[플레이가비] 부산 … → 부산 … · 다른 이름의 대괄호는 그대로 · 이름뿐이면 원제목', () => {
    expect(stripStorePrefix('[플레이가비] 부산 영도 독채', '플레이가비')).toBe('부산 영도 독채')
    expect(stripStorePrefix('[평일] 런치 세트', '플레이가비')).toBe('[평일] 런치 세트')
    expect(stripStorePrefix('[플레이가비]', '플레이가비')).toBe('[플레이가비]')
  })
})
