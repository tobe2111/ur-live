/**
 * 🔙 **뒤로가기 = 한 단계** — 창과 브라우저 이력을 맞추는 판정 (2026-09-28 사고 → 2026-12-22 새 규약).
 *
 * 2026-09-28: 시트를 갈아 끼울 때 먼저 닫힌 A 의 `back()` 이 방금 열린 B 를 닫았다(도구를 골라도 전체 도구로 튕김).
 * 2026-12-22: 칸이 하나뿐이라 숙소 목록 → 숙소에서 뒤로가기 한 번이면 마이까지 나갔다.
 * ⇒ 단계 수와 칸 수를 한 틱 뒤에 맞춘다. 여기서는 **브라우저를 흉내 낸 이력** 위에서 그 판정을 잰다
 *   (jsdom 의 실제 이력 위에서는 `full-page-2026-12-22.test.tsx` 가 잰다).
 */
import { describe, it, expect } from 'vitest'
import { createSheetHistory, type SheetHandle } from '@/pages/user-profile/seller-section/sheet-history'

/** 브라우저처럼 군다: `go` 는 나중에 도착하고, 쌓으면 앞쪽 칸이 지워진다. */
function world() {
  let stack = [0], at = 0, moves = 0
  const ticks: Array<() => void> = [], travels: Array<() => void> = []
  const h = createSheetHistory({
    push: (n) => { stack = [...stack.slice(0, at + 1), n]; at++ },
    go: (d) => { moves++; travels.push(() => { at += d; h.popped(stack[at]) }) },
    current: () => stack[at],
    defer: (fn) => { ticks.push(fn) },
  })
  const settle = () => { while (ticks.length || travels.length) (ticks.shift() ?? travels.shift()!)() }
  return {
    h, settle, tick: () => { while (ticks.length) ticks.shift()!() },
    /** 사람이 뒤로가기를 눌렀다 */
    userBack: () => { if (at === 0) throw new Error('마이를 떠났다'); at--; h.popped(stack[at]); settle() },
    /** 앱이 다른 주소로 갔다 */
    navigateAway: () => { stack = [...stack.slice(0, at + 1), 0]; at++ },
    get at() { return at }, get moves() { return moves }, get stack() { return stack },
  }
}
const win = (levels: number, back: () => void = () => {}): SheetHandle => ({ levels, back })

describe('시트 히스토리 — 뒤로가기 한 번에 한 단계', () => {
  it('열면 한 칸, 닫으면 도로 뺀다', () => {
    const w = world(), a = win(1)
    w.h.open(a); w.settle(); expect(w.at).toBe(1)
    w.h.close(a); w.settle(); expect(w.at, '안 빼면 그 뒤 뒤로가기를 한 번 먹는다').toBe(0)
  })

  it('🔴 갈아 끼우기(A 닫힘 → B 열림)에서는 이력을 안 만지고 B 도 안 닫힌다 — 이게 그 버그였다', () => {
    const w = world(), a = win(1); let closed = 0
    w.h.open(a); w.settle()
    w.h.close(a); w.h.open(win(1, () => { closed++ })); w.settle()
    expect(w.moves, '갈아 끼우는데 이력을 뺐다 넣었다').toBe(0); expect(w.at).toBe(1); expect(w.stack).toEqual([0, 1]); expect(closed).toBe(0)
  })

  it('🔴 닫힌 칸이 빠지는 중에 새 창이 열려도 그 창이 스스로 닫히지 않는다', () => {
    const w = world(), a = win(1); let closed = 0
    w.h.open(a); w.settle()
    w.h.close(a); w.tick()                        // go(-1) 을 불렀고 아직 도착 전
    w.h.open(win(1, () => { closed++ })); w.settle()
    expect(closed).toBe(0); expect(w.at, '새 창의 칸이 없으면 뒤로가기가 마이를 떠난다').toBe(1)
  })

  it('🔴 안에서 두 단계 들어갔으면 뒤로가기 한 번은 한 단계만', () => {
    const w = world(); let step = 1; let closed = false
    const page: SheetHandle = win(1, () => {
      if (step > 1) { step--; w.h.setLevels(page, step) } else { closed = true; w.h.close(page) }
    })
    w.h.open(page); w.settle()
    step = 2; w.h.setLevels(page, 2); w.settle(); expect(w.at).toBe(2)
    w.userBack(); expect([step, closed]).toEqual([1, false])
    w.userBack(); expect(closed).toBe(true); expect(w.at).toBe(0)
  })

  it('전체 도구 → 도구 → 뒤로 → 전체 도구 → 뒤로 → 마이', () => {
    const w = world(); const log: string[] = []
    const tools: SheetHandle = win(1, () => { log.push('마이'); w.h.close(tools) })
    const page: SheetHandle = win(2, () => { log.push('전체 도구'); w.h.close(page); w.h.open(tools) })
    w.h.open(tools); w.settle()
    w.h.close(tools); w.h.open(page); w.settle(); expect(w.at).toBe(2)
    w.userBack(); w.userBack()
    expect(log).toEqual(['전체 도구', '마이']); expect(w.at).toBe(0)
  })

  it('🔴 뒤로가기를 물리치면(묻는 중) 칸을 바로 도로 쌓는다', () => {
    const w = world(); let asked = 0
    const page = win(1, () => { asked++; w.h.restore() })
    w.h.open(page); w.settle()
    w.userBack(); expect(w.at, '안 쌓으면 다음 뒤로가기가 마이를 떠난다').toBe(1)
    w.userBack(); expect(asked).toBe(2)
  })

  it('앱이 다른 주소로 간 뒤 창이 닫히면 이력을 건드리지 않는다 (그 이동을 되돌려 버린다)', () => {
    const w = world(), a = win(1)
    w.h.open(a); w.settle(); w.navigateAway()
    w.h.close(a); w.settle(); expect(w.at).toBe(2)
  })
})
