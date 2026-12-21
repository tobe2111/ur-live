import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

// ✂️ 2026-12-21 화면 정리 11번 — 관리자 첫 화면 '처리 대기 작업'에서 없는 길·안 쓰는 길을 뺀다.
const s = readFileSync('src/pages/AdminPage.tsx', 'utf8')

describe('관리자 처리 대기 작업', () => {
  it('화면이 없는 제조사 승인(/admin/suppliers) 칸이 없다', () => {
    expect(s).not.toContain("link: '/admin/suppliers'")
  })
  it('택배를 안 받는 동안 미발송·반품 칸은 0건일 때만 숨는다(건이 생기면 다시 보인다)', () => {
    expect(s).toContain('const SHIPPING_ADMIN_TASKS = !SHOPPING_TAB_HIDDEN || SHIPPING_DEALS_OPEN')
    expect(s).toContain(".filter((task: { value: number; quietWhenZero?: boolean }) => !task.quietWhenZero || task.value > 0)")
    expect(s.match(/quietWhenZero: !SHIPPING_ADMIN_TASKS/g)?.length).toBe(2)
  })
})
