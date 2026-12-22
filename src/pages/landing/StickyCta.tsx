/**
 * 📱 폰 하단 고정 버튼 (서비스 소개 · 입점 안내 · 소개 파트너). 본문의 같은 버튼이 화면에 보이는 동안에는 숨는다.
 *
 * 2026-12-22 대표 "응 겹친 버튼이랑 … 모두 고쳐줘": 첫 화면부터 떠 있어 바로 위 본문 버튼을 덮었고, 같은 버튼이 한 화면에
 * 두 벌 보였다. 본문 버튼 묶음에 `data-landing-cta` 를 달면 그것이 안 보일 때만 나타난다. PC 는 머리글 버튼이 맡는다.
 */
import { useEffect, useState, type ReactNode } from 'react'

export function StickyCta({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const targets = document.querySelectorAll('[data-landing-cta]')
    if (typeof IntersectionObserver === 'undefined' || targets.length === 0) { setShown(true); return }
    const visible = new Set<Element>()
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) { if (e.isIntersecting) visible.add(e.target); else visible.delete(e.target) }
      setShown(visible.size === 0)
    })
    targets.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [])
  return (
    <div data-shown={shown} className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-[#1D1F29]/95 backdrop-blur-md border-t border-rule px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))] transition-[transform,visibility] duration-200 motion-reduce:transition-none data-[shown=false]:translate-y-full data-[shown=false]:invisible">
      {children}
    </div>
  )
}
