/**
 * 💬 결제하다 돌아온 손님에게 이유를 알리는 줄 (2026-12-23). 결제 버튼 바로 위에 두고, 손님이 닫을 때까지 남긴다.
 *   종전 이용권은 3초 토스트라 놓치면 끝이었고, 장바구니·교환권은 아예 말이 없었다. 문장은 `shared/pay-fail` 하나.
 */
import { lazy, Suspense, useEffect, useState } from 'react'

const Body = lazy(() => import('./PayFailNoticeBody'))
type Failed = { code: string | null; message: string | null }

const KEYS = ['fail', 'code', 'message', 'orderId'] as const

/** 주소의 `?fail=1` 을 한 번 읽고 지운다(새로고침하면 다시 안 뜬다). */
export function usePayFail() {
  const [info, setInfo] = useState<Failed | null>(() => {
    if (typeof window === 'undefined') return null
    const q = new URLSearchParams(window.location.search)
    return q.get('fail') === '1' ? { code: q.get('code'), message: q.get('message') } : null
  })
  useEffect(() => {
    const u = new URL(window.location.href)
    if (u.searchParams.get('fail') !== '1') return
    KEYS.forEach((k) => u.searchParams.delete(k))
    window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash)
  }, [])
  return { info, close: () => setInfo(null) }
}

export default function PayFailNotice({ info, close, className }: { info: Failed | null; close: () => void; className?: string }) {
  return info ? <Suspense fallback={null}><Body {...info} close={close} className={className} /></Suspense> : null
}
