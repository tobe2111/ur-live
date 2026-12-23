/**
 * 작은 것 셋이 묻혀 있었다 〔2026-12-23〕 — 다크에서 켜진 스위치의 동그라미가 까맣고(마이 설정 · 단골 알림), 지도 필터 개수는 흰 바탕에 흰 글자였다.
 * 못 막는 것: 다른 파일에 새로 생기는 같은 조합(렌더 대비 검사 `contrast` 잡의 몫).
 */
import { describe, it, expect } from 'vitest'
import { readCode } from '../helpers/source-text'

describe('스위치 동그라미는 두 테마에서 희다', () => {
  for (const [f, size] of [['src/pages/user-profile/AccountControlsSection.tsx', 'w-[20px] h-[20px]'], ['src/pages/MyFollowsPage.tsx', 'w-5 h-5']] as const) {
    it(f, () => {
      const cls = readCode(f).split('className=').find((c) => c.includes(size) && c.includes('transition-[transform'))
      expect(cls, '스위치 동그라미를 못 찾았다').toBeTruthy()
      expect(cls).toContain('dark:bg-white')
      expect(cls).not.toContain('dark:bg-[#')
    })
  }
})

it('지도 필터 개수: 파란 버튼 위 흰 글자라 바탕은 비친다', () => {
  const s = readCode('src/pages/restaurant-map/SheetFilterBar.tsx')
  const badge = s.slice(s.lastIndexOf('<span', s.indexOf('{activeFilterCount}\n')), s.indexOf('{activeFilterCount}\n'))
  expect(badge).toContain('bg-white/25')
  expect(badge).not.toMatch(/bg-white(?!\/)/)
})
