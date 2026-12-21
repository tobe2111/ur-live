/**
 * 🏡 2026-12-21 숙소 소개를 탭으로 — 머리줄(`[위치]` 등) 하나가 탭 하나(나누기: `stay-intro-sections.ts`).
 * 현정 *"각자 탭이 있으면 좋겠습니다 ! 가독성이 좀 떨어지네요"* → 대표 *"예쁘게 만들어줘. 퀄리티 있게 모션그래픽도 들어가게끔"*.
 *
 * 움직임 세 가지(전부 `prefers-reduced-motion` 이면 끈다):
 *   ① 고른 탭으로 파란 알약이 미끄러진다(살짝 튕김) ② 글은 고른 방향에서 밀려 들어오고 줄마다 한 박자씩 떠오른다
 *   ③ 글을 옆으로 밀면 다음·이전 탭(폰).
 * 안 고른 탭의 글도 DOM 에 둔다(`hidden`) — 페이지 안 찾기·검색 로봇이 전부 읽게. `hidden` 이 풀리면 애니메이션이 처음부터 다시 돈다.
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { PinIcon, StayLineIcon, StarIcon, HeartIcon, CouponIcon, InfoIcon, ClockIcon } from '@/components/icons/urdeal-icons'
import type { StayIntroSection } from './stay-intro-sections'

const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) } // 이 부품이 불러올 때 한 번(공유 모듈로 빼면 화면마다 청크가 하나 더 생긴다 — MyStaysPage 와 같은 방식)
injectMotionCss('ur-m-stay-intro', `
.ur-intro-pill{transition:transform .42s cubic-bezier(.3,1.35,.45,1),width .42s cubic-bezier(.3,1.35,.45,1)}
.ur-intro-tab{transition:color .25s ease}
@keyframes ur-intro-in-y{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@keyframes ur-intro-in-r{from{opacity:0;transform:translateX(18px)}to{opacity:1;transform:none}}
@keyframes ur-intro-in-l{from{opacity:0;transform:translateX(-18px)}to{opacity:1;transform:none}}
@keyframes ur-intro-line{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@keyframes ur-intro-dot{0%{transform:scale(0)}70%{transform:scale(1.5)}100%{transform:scale(1)}}
.ur-intro-panel{animation:ur-intro-in-y .36s cubic-bezier(.2,.9,.3,1) both}
[data-dir="1"] .ur-intro-panel{animation-name:ur-intro-in-r}
[data-dir="-1"] .ur-intro-panel{animation-name:ur-intro-in-l}
.ur-intro-line{animation:ur-intro-line .4s cubic-bezier(.2,.9,.3,1) both;animation-delay:calc(var(--i,0)*45ms + 70ms)}
.ur-intro-dot{animation:ur-intro-dot .45s cubic-bezier(.3,1.4,.5,1) both;animation-delay:calc(var(--i,0)*45ms + 120ms)}
@media (prefers-reduced-motion:reduce){.ur-intro-pill,.ur-intro-tab{transition:none!important}.ur-intro-panel,.ur-intro-line,.ur-intro-dot{animation:none!important}}
`)

/** 머리줄 이름으로 아이콘을 고른다 — 모르는 이름은 아이콘 없이. 활성 = 면, 비활성 = 선(디자인 규칙).
 *  면으로 채우면 속 그림이 사라지는 것(정보 'i'·시계 바늘·침대·쿠폰 %)은 선 그대로 둔다 — 실측(2026-12-21 미리보기: '소개' 가 흰 원 하나로 보였다). */
function tabIcon(title: string, on: boolean): ReactNode {
  const p = { size: 16, 'aria-hidden': true as const, className: 'shrink-0' }
  if (/위치|오시는|교통|주변/.test(title)) return <PinIcon {...p} filled={on} />
  if (/객실|침실|룸|구성/.test(title)) return <StayLineIcon {...p} />
  if (/편의|시설|어메니티/.test(title)) return <StarIcon {...p} filled={on} />
  if (/반려|애견|펫|강아지/.test(title)) return <HeartIcon {...p} filled={on} />
  if (/옵션|추가|요금|가격/.test(title)) return <CouponIcon {...p} />
  if (/시간|체크|입실|퇴실/.test(title)) return <ClockIcon {...p} />
  if (/소개|안내|공지|주의/.test(title)) return <InfoIcon {...p} />
  return null
}

const BULLET = /^\s*[·•∙‧\-–]\s*/

/** 글을 줄로 — `·` 로 시작하는 줄은 점 목록, 나머지는 문단. 빈 줄은 간격. */
function PanelBody({ body }: { body: string }) {
  let i = 0
  return (
    <div className="space-y-2">
      {body.split('\n').map((raw, k) => {
        const line = raw.trimEnd()
        if (!line.trim()) return <div key={k} aria-hidden="true" className="h-1" />
        const n = i++
        const style = { '--i': n } as React.CSSProperties
        if (BULLET.test(line)) {
          return (
            <div key={k} className="ur-intro-line flex gap-3" style={style}>
              <span aria-hidden="true" className="ur-intro-dot mt-[11px] w-[5px] h-[5px] rounded-full bg-brand shrink-0" style={style} />
              <span className="text-[15px] leading-[1.72] text-gray-700 dark:text-gray-200">{line.replace(BULLET, '')}</span>
            </div>
          )
        }
        return <p key={k} className="ur-intro-line text-[15px] leading-[1.72] text-gray-600 dark:text-gray-300" style={style}>{line}</p>
      })}
    </div>
  )
}

export default function StayIntroTabs({ sections }: { sections: StayIntroSection[] }) {
  const [active, setActive] = useState(0)
  const [dir, setDir] = useState(0)
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null)
  const rowRef = useRef<HTMLDivElement>(null)
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])
  const touch = useRef<{ x: number; y: number } | null>(null)

  const go = (i: number) => {
    if (i < 0 || i >= sections.length || i === active) return
    setDir(i > active ? 1 : -1)
    setActive(i)
  }

  // 알약 자리 재기 + 고른 탭이 줄 밖이면 줄만 옆으로 민다(페이지는 안 움직인다).
  useLayoutEffect(() => {
    const measure = () => {
      const b = tabRefs.current[active]
      if (b) setPill({ x: b.offsetLeft, w: b.offsetWidth })
    }
    measure()
    const row = rowRef.current; const b = tabRefs.current[active]
    if (row && b && (b.offsetLeft < row.scrollLeft || b.offsetLeft + b.offsetWidth > row.scrollLeft + row.clientWidth)) {
      row.scrollTo?.({ left: Math.max(0, b.offsetLeft - 24), behavior: 'smooth' })
    }
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [active, sections])

  return (
    <div className="mt-3" data-stay-intro-tabs>
      <div ref={rowRef} className="-mx-4 px-4 overflow-x-auto scrollbar-hide">
        <div role="tablist" aria-label="숙소 소개" className="relative inline-flex gap-1 p-1 rounded-full bg-gray-100 dark:bg-white/[0.06]">
          {pill && (
            <span aria-hidden="true" className="ur-intro-pill absolute top-1 bottom-1 left-0 rounded-full bg-brand pointer-events-none"
              style={{ width: pill.w, transform: `translateX(${pill.x}px)` }} />
          )}
          {sections.map((s, i) => {
            const on = i === active
            return (
              <button key={`${i}-${s.title}`} ref={(el) => { tabRefs.current[i] = el }} type="button" role="tab"
                id={`stay-intro-tab-${i}`} aria-selected={on} aria-controls={`stay-intro-panel-${i}`} onClick={() => go(i)}
                className={`ur-intro-tab relative z-[1] shrink-0 inline-flex items-center gap-1 h-9 px-4 rounded-full text-[13px] font-medium whitespace-nowrap ${on && !pill ? 'bg-brand text-white' : on ? 'text-white' : 'text-gray-600 dark:text-gray-300'}`}>
                {/* 선택 면 = 브랜드 — 재기 전엔 버튼 자신이, 잰 뒤엔 미끄러지는 알약(bg-brand)이 칠한다. */}
                {tabIcon(s.title, on)}
                {s.title}
              </button>
            )
          })}
        </div>
      </div>
      <div data-dir={dir} className="mt-5 min-h-[96px]"
        onTouchStart={(e) => { const t = e.touches[0]; touch.current = { x: t.clientX, y: t.clientY } }}
        onTouchEnd={(e) => {
          const s = touch.current; touch.current = null
          if (!s) return
          const t = e.changedTouches[0]; const dx = t.clientX - s.x; const dy = t.clientY - s.y
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(active + (dx < 0 ? 1 : -1))
        }}>
        {sections.map((s, i) => (
          <div key={`${i}-${s.title}`} role="tabpanel" id={`stay-intro-panel-${i}`} aria-labelledby={`stay-intro-tab-${i}`}
            hidden={i !== active} className="ur-intro-panel">
            <PanelBody body={s.body} />
          </div>
        ))}
      </div>
    </div>
  )
}
