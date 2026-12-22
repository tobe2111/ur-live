/**
 * 🔙 **뒤로가기 = 한 단계** — 열린 창과 창 안 이동을 브라우저 이력과 맞춘다 (2026-12-22, 옛 "칸 하나" 규약을 대체).
 *
 * ## 옛 규약과 그 한계
 * 2026-09-28 규약은 "열려 있는 동안 칸 하나" 였다. 시트를 갈아 끼울 때 스스로 닫히던 사고는 막았지만, 창 안에서 두 단계
 * 들어가도 칸은 하나라 **뒤로가기 한 번에 마이까지 나갔다**(숙소 목록 → 숙소 → 뒤로 = 마이, 라이브 실측). 보통 화면이 된
 * 지금(대표 *"응 보통 화면으로 바꿔줘 · 가장 이상적으로"*) 뒤로가기는 **보이는 것 하나만** 되돌려야 한다.
 *
 * ## 규약 — 세지 말고 맞춘다
 * 창마다 자기 단계 수(`levels`)를 말한다: 자신 1 + 돌아갈 창(`under`) + 안에서 들어간 단계.
 * 그 합(want)과 쌓아 둔 칸(have)을 **한 틱 뒤 한 번** 맞춘다. 갈아 끼우기는 합이 그대로라 아무 일도 안 한다 —
 * "닫기냐 갈아 끼우기냐" 를 묻지 않으므로 그 판정을 틀릴 수가 없다.
 *
 * - 칸마다 번호(`urSheetN`)를 적어 둔다 → `popstate` 때 지금 몇 번 칸인지 **세지 않고 읽는다**.
 * - 우리가 부른 `go(-n)` 은 나중에 도착한다. 그동안은 아무것도 쌓지 않고 기다린다 — 안 기다리면 그 `popstate` 를
 *   방금 연 창이 자기 뒤로가기로 알아듣고 스스로 닫힌다(2026-09-28 사고의 다른 얼굴).
 * - 줄일 때는 **지금 칸이 우리 것일 때만** 되돌린다. 그 사이 앱이 다른 주소로 갔으면 건드리지 않는다(이동을 되돌려 버린다).
 *
 * ⚠️ 이 모듈은 판정만 한다. 브라우저를 만지는 넷(`HistoryEnv`)은 밖에서 받는다 — 그래야 시험이 jsdom 의 이력에 기대지 않는다.
 */
export type SheetHandle = {
  /** 이 창이 차지하는 단계 수 */
  levels: number
  /** 뒤로가기가 왔다 — 한 단계만 되돌린다(안쪽 한 칸, 없으면 닫기) */
  back: () => void
}

export type HistoryEnv = {
  /** 지금 주소 그대로 번호 n 칸을 쌓는다 */
  push: (n: number) => void
  go: (delta: number) => void
  /** 지금 칸의 번호. 우리 칸이 아니면 0 */
  current: () => number
  /** 한 틱 뒤에 부른다 */
  defer: (fn: () => void) => void
}

export function createSheetHistory(env: HistoryEnv) {
  const sheets: SheetHandle[] = []
  let have = 0
  let queued = false
  let returning = false // 우리가 부른 go 가 아직 도착하지 않았다
  const want = () => sheets.reduce((sum, s) => sum + s.levels, 0)

  function reconcile() {
    queued = false
    if (returning) return
    const w = want()
    if (w > have) { while (have < w) env.push(++have) }
    else if (w < have) {
      if (env.current() === have) { returning = true; env.go(w - have) }
      have = w
    }
  }
  const schedule = () => { if (!queued) { queued = true; env.defer(reconcile) } }

  return {
    open(s: SheetHandle) { sheets.push(s); schedule() },
    close(s: SheetHandle) {
      const i = sheets.indexOf(s)
      if (i >= 0) sheets.splice(i, 1)
      schedule()
    },
    /** 창 안에서 한 단계 들어가거나 나왔다 */
    setLevels(s: SheetHandle, levels: number) { if (s.levels !== levels) { s.levels = levels; schedule() } },
    /** 브라우저가 이력을 움직였다(`popstate`) — n 은 도착한 칸의 번호 */
    popped(n: number) {
      have = n
      if (returning) { returning = false; schedule(); return }
      if (n >= want()) { schedule(); return } // '앞으로' — 되돌릴 것이 없다
      sheets[sheets.length - 1]?.back()
    },
    /** 뒤로가기를 물리쳤다(저장 안 한 내용 확인) — 칸을 바로 도로 쌓는다. 안 쌓으면 다음 뒤로가기가 마이를 떠난다 */
    restore: reconcile,
    /** 창이 다 닫혔고 우리가 부른 이동도 끝났는가 */
    get idle() { return !sheets.length && !queued && !returning },
    /** 지금 쌓여 있는 칸 수. 새 창이 이보다 얕으면 '돌아온' 것이다 */
    get depth() { return have },
    get size() { return sheets.length },
  }
}

const KEY = 'urSheetN'
const read = () => { try { return Number((window.history.state as Record<string, unknown> | null)?.[KEY]) || 0 } catch { return 0 } }

/** 앱 전체가 같이 쓰는 하나. 창이 여럿이어도 이력은 하나다. */
export const sheetHistory = createSheetHistory({
  // 라우터가 적어 둔 값(idx·key)은 그대로 둔다 — 지우면 바깥 라우터가 이 칸을 낯선 이동으로 읽는다.
  push: (n) => { try { window.history.pushState({ ...(window.history.state ?? {}), [KEY]: n }, '') } catch { /* 이력 접근 불가 */ } },
  go: (d) => { try { window.history.go(d) } catch { /* 이력 접근 불가 */ } },
  current: read,
  defer: (fn) => queueMicrotask(fn),
})

let listening = false
/** 한 번 듣기 시작하면 끄지 않는다 — 창이 다 닫힌 뒤에 도착하는 우리 이동도 여기서 받아야 한다. */
export function listenPop(): void {
  if (listening) return
  listening = true
  window.addEventListener('popstate', () => sheetHistory.popped(read()))
}

/**
 * 🚪 창을 닫으면서 **다른 주소로** 간다. 닫힘이 끝난 뒤에 떠난다.
 *
 * 🩸 2026-12-22 라이브 실측: 전체 도구 → 사용처리를 눌러도 계산대로 안 가고 마이에 남았다. 창이 닫히며 부르는 `history.go()` 가
 *   방금 시작한 이동을 **취소했다**(에러 0). 그래서 창을 닫는 자리에서 `location.assign` 을 바로 부르지 않는다.
 * 창을 안 닫고 떠나는 호출도 있다 — 그때는 잠깐(80ms) 보고 바로 간다.
 */
export function leaveAfterClose(to: string): void {
  const from = Date.now()
  const go = () => {
    const waited = Date.now() - from
    if (sheetHistory.idle || (sheetHistory.size > 0 && waited > 80) || waited > 800) window.location.assign(to)
    else window.setTimeout(go, 16)
  }
  go()
}
