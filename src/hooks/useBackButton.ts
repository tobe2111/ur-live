import { useEffect, useRef } from 'react'

/**
 * 🔙 휴대폰 뒤로가기로 창 하나만 닫는다.
 *
 * 창이 열리면 이력 칸을 하나 쌓아, 뒤로가기가 페이지를 떠나는 대신 창을 닫게 한다.
 * 🩸 2026-12-24 라이브 자료로 실측한 두 가지를 고쳤다:
 *   ① 창 위에 창(배송지 폼 → 주소 검색)에서 뒤로가기 한 번에 **둘 다** 닫혀 적던 내용이 사라졌다.
 *      창마다 `popstate` 를 따로 들었기 때문이다(window 에서는 capture 도 순서를 못 바꾼다) → 쌓인 순서를 여기서 갖고 **맨 위만** 닫는다.
 *   ② `onBack` 이 렌더마다 새 함수라 글자를 칠 때마다 칸이 하나씩 더 쌓였다 → 열릴 때 한 번만 쌓는다.
 */
type Layer = { current: () => void }
const stack: Layer[] = []
let swallow = false

const push = () => { try { window.history.pushState({ ...(window.history.state || {}), modalOpen: true }, '') } catch { /* 이력이 없는 환경 */ } }

function onPop() {
  if (swallow) { swallow = false; return }
  const top = stack[stack.length - 1]
  if (!top) return
  top.current()
  // 닫지 않고 안에서 한 단계만 물러난 창(단계형)은 다음 뒤로가기도 받아야 한다.
  setTimeout(() => { if (stack.includes(top)) push() }, 0)
}

/**
 * @param tidy 버튼으로 닫을 때 쌓아 둔 칸도 치운다. 창 안의 링크로 **다른 주소로 떠나는 중**이면 치우지 않는다(그 이동까지 되돌린다)
 *   — 창 안 링크는 `replace` 로 걸어야 쌓아 둔 칸 자리에 새 주소가 들어간다.
 */
export function useBackButton(isOpen: boolean, onBack: () => void, tidy = false) {
  const latest = useRef(onBack)
  latest.current = onBack
  useEffect(() => {
    if (!isOpen) return
    let popped = false
    const layer: Layer = { current: () => { popped = true; latest.current() } }
    if (stack.length === 0) window.addEventListener('popstate', onPop)
    stack.push(layer)
    push()
    return () => {
      const i = stack.indexOf(layer)
      if (i >= 0) stack.splice(i, 1)
      if (stack.length === 0) window.removeEventListener('popstate', onPop)
      if (!tidy || popped || !(window.history.state as { modalOpen?: boolean } | null)?.modalOpen) return
      // 우리가 부른 뒤로가기는 아래 창이 듣고 닫히면 안 된다. 검색창(iframe) 칸만 빠지면 소식이 안 오므로 잠깐만 기다린다.
      if (stack.length > 0) { swallow = true; setTimeout(() => { swallow = false }, 400) }
      window.history.back()
    }
  }, [isOpen, tidy])
}
