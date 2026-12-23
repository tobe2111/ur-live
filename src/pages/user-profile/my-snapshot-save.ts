import { MY_SNAP_KEY, MY_SNAP_MAX_CHARS, MY_SNAP_MAX_WIDTH, mySnapOwner, type MySnap } from '@/shared/my-snapshot'

/** 📸 마이 마지막 화면을 적는 쪽 — 화면이 다 뜬 뒤에만 받는다(`useMySnapshot`). 규칙은 `shared/my-snapshot.ts`. */
const DROP = 'script,iframe,object,embed,video,audio,[role="dialog"],[data-full-page],[data-nosnap]'

/** 지금 화면을 저장할 HTML 로 — 숫자가 든 글자는 자리만 남기고 숨긴다. */
export function buildSnapshotHtml(page: HTMLElement, nav: HTMLElement | null): string {
  const wrap = document.createElement('div')
  for (const el of [page, nav]) if (el) wrap.appendChild(el.cloneNode(true))
  wrap.querySelectorAll(DROP).forEach((n) => n.remove())
  wrap.querySelectorAll('*').forEach((n) => {
    for (const a of [...n.attributes]) if (/^(on|id$|data-testid$|aria-live$)/i.test(a.name)) n.removeAttribute(a.name)
  })
  const walk = document.createTreeWalker(wrap, NodeFilter.SHOW_TEXT)
  const live: Text[] = []
  while (walk.nextNode()) { const x = walk.currentNode as Text; if (/\d/.test(x.data) && x.parentElement?.tagName !== 'STYLE') live.push(x) }
  // 숫자만 지우면 '원'·'장' 만 덩그러니 남는다 — 그 값이 든 글자 상자를 통째로 숨긴다. 긴 글이면 그 글자만.
  const len = (e: Element) => (e.textContent || '').length
  for (const x of live) {
    let el = x.parentElement
    if (!el) continue
    while (el.parentElement && el.parentElement !== wrap && len(el.parentElement) - len(el) <= 2 && el.parentElement.childElementCount <= 2) el = el.parentElement
    if (len(el) <= 24) { el.style.visibility = 'hidden'; continue }
    const s = document.createElement('span')
    s.style.visibility = 'hidden'
    x.replaceWith(s)
    s.appendChild(x)
  }
  // 부품이 넣은 모양(예: 겹쳐 그리는 그림의 자리)은 같이 담고, 움직임은 멈춘다.
  const css = [...document.querySelectorAll('style[id^="ur-m-"]')].map((x) => x.textContent || '').join('\n')
  return `<style>${css}\n#ur-first-screen[data-snap] *{animation:none!important;transition:none!important}</style>${wrap.innerHTML}`
}

function read(key: string): string { try { return localStorage.getItem(key) || '' } catch { return '' } }

export function saveMySnapshot(page: HTMLElement | null): boolean {
  try {
    if (!page?.isConnected || window.innerWidth >= MY_SNAP_MAX_WIDTH || window.location.pathname !== '/user/profile') return false
    if (document.querySelector('[role="dialog"],[data-full-page]')) return false // 창이 열린 채로는 적지 않는다
    const w = mySnapOwner(read('user_id'), read('agency_console_token')) // 이번 탭에서만 쓰는 에이전시 로그인은 적지 않는다
    if (!w) return false
    const nav = document.querySelector<HTMLElement>('[data-bottom-nav]')
    const snap: MySnap = { w, t: Date.now(), h: page.offsetHeight, html: buildSnapshotHtml(page, nav) }
    if (snap.html.length > MY_SNAP_MAX_CHARS) return false
    localStorage.setItem(MY_SNAP_KEY, JSON.stringify(snap))
    return true
  } catch { return false }
}
