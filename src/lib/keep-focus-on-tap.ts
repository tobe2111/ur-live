import type { MouseEvent } from 'react'

/**
 * ⌨️ 입력 중에 위쪽 제목을 접는 화면(`.ur-kb-scope`)의 버튼이 첫 누름에 안 눌리던 것을 막는다.
 *
 * 🩸 2026-12-24 라이브 실측(/store/new 직접 적기): 버튼을 누르는 순간 입력칸이 포커스를 잃고 → 접혔던 제목이 돌아와 화면이 밀리고 →
 *   손을 뗄 때는 다른 자리라 누른 것으로 치지 않았다. 버튼을 누르는 동안 입력칸이 포커스를 쥐고 있으면 화면이 안 움직인다.
 * 쓰는 법: `ur-kb-scope` 를 건 칸에 `onMouseDown={keepFocusOnTap}`.
 */
export function keepFocusOnTap(e: MouseEvent) {
  if ((e.target as Element).closest?.('button, a')) e.preventDefault()
}
