import type { KeyboardEvent } from 'react'

/**
 * ⌨️ 긴 등록 화면에서 칸 하나를 적고 누른 키보드 '이동·완료'(Enter)가 **등록 버튼**이 되지 않게 한다.
 *
 * 🩸 2026-12-24 라이브 실측: 이용권 등록 마지막 단계의 수량 칸에서 그 키를 누르면 이용권이 바로 올라갔다.
 *   폼 안의 입력칸에서 Enter 는 브라우저가 제출로 친다. 여기서는 키보드만 닫는다 — 올리는 것은 버튼만.
 * 쓰는 법: `<form onKeyDown={noEnterSubmit}>`. 검색·로그인처럼 한두 칸짜리 폼에는 쓰지 않는다(거기선 Enter 가 맞다).
 */
export function noEnterSubmit(e: KeyboardEvent<HTMLElement>) {
  const el = e.target as HTMLElement
  if (e.key !== 'Enter' || e.defaultPrevented || el.tagName !== 'INPUT') return
  if (/^(submit|button|reset|image|file)$/.test((el as HTMLInputElement).type)) return
  e.preventDefault()
  el.blur()
}
