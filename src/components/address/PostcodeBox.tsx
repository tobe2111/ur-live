/** 📮 우편번호 검색창 자체 — 부모가 준 칸을 꽉 채운다. 못 불러오면 `onFail`(손으로 적는 길로 넘긴다). */
import { useEffect, useRef, useState } from 'react'
import { loadPostcode, postcodeCtor, type PostcodeData } from '@/lib/kakao-postcode'
import { useTranslation } from '@/lib/i18n-lite'

// 카카오 창은 색을 글자로만 받는다. 여기 따로 적지 않고 우리 토큰에서 읽어 넘긴다(뿌리가 `light-island` 라 다크에서도 밝은 값이다).
const themeOf = (el: Element) => {
  const css = getComputedStyle(el)
  const v = (name: string) => css.getPropertyValue(name).trim()
  const [paper, text, brand] = [v('--surface'), v('--ink'), v('--brand')]
  return { bgColor: paper, searchBgColor: paper, contentBgColor: paper, pageBgColor: paper, outlineColor: paper, textColor: text, queryTextColor: text, postcodeTextColor: brand, emphTextColor: brand }
}

export default function PostcodeBox({ onPick, onFail }: { onPick: (d: PostcodeData) => void; onFail: () => void }) {
  const { t } = useTranslation()
  const box = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  const cb = useRef({ onPick, onFail })
  cb.current = { onPick, onFail }

  useEffect(() => {
    let alive = true
    loadPostcode().then(() => {
      const Postcode = postcodeCtor()
      if (!alive || !box.current || !Postcode) return
      // 🩸 2026-10-25 대표 신고(오류 화면) — 검색창은 React 자식이 **없는** 빈 칸에만 붙이고, 그 칸의 내용을 직접 지우지 않는다.
      setReady(true)
      new Postcode({ width: '100%', height: '100%', hideMapBtn: true, hideEngBtn: true, theme: themeOf(box.current), oncomplete: (d: PostcodeData) => cb.current.onPick(d) }).embed(box.current)
    }).catch(() => { if (alive) cb.current.onFail() })
    return () => { alive = false }
  }, [])

  return (
    <div className="light-island relative h-full w-full bg-surface">
      {!ready && <p className="absolute inset-x-0 top-0 py-12 text-center text-[13px] text-ink-soft">{t('addressField.loading', { defaultValue: '주소 검색을 불러오는 중' })}</p>}
      <div ref={box} className="h-full w-full" />
    </div>
  )
}
