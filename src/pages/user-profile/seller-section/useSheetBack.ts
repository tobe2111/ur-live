/** 🔙 창 하나를 `sheet-history` 에 등록한다 — 팝업(`Sheet`)과 보통 화면(`FullPage`)이 같이 쓴다. */
import { useEffect, useRef, useState } from 'react'
import { listenPop, sheetHistory, type SheetHandle } from './sheet-history'

/**
 * @param levels 이 창이 차지하는 단계 수(자신 1 + 돌아갈 창 + 안에서 들어간 단계)
 * @param back 시스템 뒤로가기가 왔을 때 한 단계 되돌린다
 * @returns 더 깊은 곳에서 돌아와 열린 창인가 — 그러면 새로 들어오는 움직임을 주지 않는다
 */
export function useSheetBack(levels: number, back: () => void): boolean {
  const [returned] = useState(() => sheetHistory.depth >= levels)
  const latest = useRef(back)
  latest.current = back
  const handle = useRef<SheetHandle | null>(null)

  useEffect(() => {
    listenPop()
    const h: SheetHandle = { levels, back: () => latest.current() }
    handle.current = h
    sheetHistory.open(h)
    return () => { handle.current = null; sheetHistory.close(h) }
    // 등록은 창이 사는 동안 한 번이다. 단계가 바뀌는 것은 아래가 맡는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { if (handle.current) sheetHistory.setLevels(handle.current, levels) }, [levels])
  return returned
}
