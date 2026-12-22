import { describe, it, expect } from 'vitest'
import { NAV_GROUPS } from '@/components/admin/admin-nav-config'

// 📚 2026-12-21 화면 정리 12번 — 관리자 메뉴: 자료는 접힌 묶음으로, 영어 라벨은 한국어로, 가게로 통일.
const group = (t: string) => NAV_GROUPS.find((g) => g.title === t)
const labels = NAV_GROUPS.flatMap((g) => g.items.map((i) => i.label))

describe('관리자 메뉴 정리', () => {
  it('운영 묶음은 매일 여는 상황판만, 읽을거리는 접힌 자료 묶음으로', () => {
    const ops = group('운영')!.items.map((i) => i.path)
    const docs = group('자료')!
    expect(docs.defaultCollapsed).toBe(true)
    for (const p of ['/admin/operations-guide', '/admin/ai-team', '/admin/platform-model', '/admin/proposals', '/admin/env-readiness']) {
      expect(ops).not.toContain(p)
      expect(docs.items.map((i) => i.path)).toContain(p)
    }
  })
  it('유어애즈 묶음은 접혀서 시작한다', () => {
    expect(group('🎯 유어애즈 · 운영')!.defaultCollapsed).toBe(true)
  })
  it('영어 라벨·셀러/매장 이름이 남지 않는다', () => {
    expect(labels).not.toContain('KT Alpha (교환권)')
    expect(labels).not.toContain('셀러 관리')
    expect(labels).toEqual(expect.arrayContaining(['KT 교환권', '가게 관리', '가게 검수', '가게 소유자', '가게 커미션']))
  })
})
