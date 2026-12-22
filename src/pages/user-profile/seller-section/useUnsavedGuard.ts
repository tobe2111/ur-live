/**
 * ✍️ 쓰던 내용이 있으면 나가기 전에 묻는다 (2026-12-22 — 소개글을 쓰다 바깥을 누르면 묻지도 않고 사라졌다, 라이브 실측).
 *
 * 화면마다 "바뀌었나" 를 따로 적지 않고 **글자 칸을 직접 본다** — 셀러 화면은 60개가 넘고, 적는 방식은 새 화면이 늘 빠진다.
 *   쓰던 것: 사람이 손댄 글자 칸의 지금 값이 처음 값과 다르다(도로 지웠으면 쓰던 것이 아니다 · 검색칸은 뺀다)
 *   잊는다: 저장이 됐다(`api` 의 쓰기 요청이 성공 — 사진 올리기는 저장이 아니다) · 안에서 다른 화면으로 넘어갔다
 *
 * ⚠️ 못 잡는 것: 스위치·날짜·사진만 바꾼 경우(대개 누르는 즉시 저장된다). 놓쳐도 종전과 같다.
 */
import { useCallback, useEffect, useRef } from 'react'
import api from '@/lib/api'
import { confirmDialog } from '@/components/ui/confirm-dialog'

type TextField = HTMLInputElement | HTMLTextAreaElement
const TEXT_TYPES = new Set(['', 'text', 'number', 'tel', 'email', 'url', 'password'])

/** 내용으로 치는 글자 칸인가. 찾는 칸은 내용이 아니다. */
export function isContentField(el: EventTarget | null): el is TextField {
  const n = el as HTMLInputElement | null
  if (!n?.tagName) return false
  if (n.tagName !== 'TEXTAREA' && !(n.tagName === 'INPUT' && TEXT_TYPES.has(n.getAttribute('type') ?? ''))) return false
  return !/검색|찾기|search/i.test(['placeholder', 'aria-label', 'role', 'inputmode'].map((a) => n.getAttribute(a) ?? '').join(' '))
}
/** 저장으로 치는 요청인가. 사진 올리기·읽음 표시는 쓰던 글을 저장하지 않는다. */
export function isSaveRequest(method?: string, url?: string): boolean {
  return /^(post|put|patch|delete)$/i.test(method ?? '') && !/upload|image|photo|\/read|track|refresh|preview/i.test(url ?? '')
}

export function useUnsavedGuard(on: boolean, pageKey?: string) {
  /** 손댄 칸 → 처음 값과 마지막 값(칸이 화면에서 사라진 뒤에도 비교하려고 마지막 값을 같이 둔다) */
  const touched = useRef(new Map<TextField, { first: string; last: string }>())
  const asking = useRef(false)

  useEffect(() => { touched.current.clear() }, [pageKey])
  useEffect(() => {
    if (!on) return
    const id = api.interceptors.response.use((r) => {
      if (isSaveRequest(r.config?.method, r.config?.url)) touched.current.clear()
      return r
    })
    return () => { api.interceptors.response.eject(id) }
  }, [on])

  const onInput = useCallback((e: React.FormEvent) => {
    const el = e.target
    if (!on || !isContentField(el)) return
    const seen = touched.current.get(el)
    // `defaultValue` 는 React 가 마지막으로 그린 값이다 — 첫 입력 순간에는 아직 손대기 전 값이다.
    touched.current.set(el, { first: seen ? seen.first : el.defaultValue, last: el.value })
  }, [on])

  /** 나가도 되면 `go` 를 부르고 true. 쓰던 것이 있으면 묻고 false(나가겠다고 하면 그때 `go`). */
  const leave = useCallback((go: () => void): boolean => {
    const writing = [...touched.current].some(([el, v]) => (el.isConnected ? el.value : v.last) !== v.first)
    if (!writing) { go(); return true }
    if (!asking.current) {
      asking.current = true
      void confirmDialog({ title: '저장하지 않고 나갈까요?', message: '쓰던 내용이 사라져요.', confirmText: '나가기', cancelText: '계속 쓰기', danger: true })
        .then((ok) => { asking.current = false; if (ok) { touched.current.clear(); go() } })
    }
    return false
  }, [])
  return { onInput, leave }
}
