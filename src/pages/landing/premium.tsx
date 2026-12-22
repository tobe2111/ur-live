/**
 * 💎 랜딩 고급화 키트 — `/partners` · `/influencer` · `/about` 이 같이 쓴다 (2026-11-01).
 *
 * 대표: *"아직 좀 아쉬움이 남는데 더 고급스럽게 하려면?"* → 시안 여섯 가지 → *"전부 세 페이지에 모두 적용해줘."*
 *
 * ■ 부품
 *   `PhotoHero`       ① 실사진 + 글 두 칸 첫 화면
 *   `DeviceStage`     ③ 실제 폰 모양 두 대 + 화면 영상(라이브 녹화)
 *   `ToneScroll`      ④ 스크롤 따라 바탕·글자색이 함께 바뀌는 묶음
 *   `GiantNumber`     ⑤ 큰 숫자 하나
 *
 * ■ 규칙(`motion.tsx` 와 같다): 라이브러리 없음 · transform·opacity 만 · 동작 줄이기면 끈다 ·
 *   **숨긴 채로 기다리는 글자는 없다**(JS 가 없거나 늦으면 끝 상태로 보인다).
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { prefersReducedMotion } from './motion'
import './premium.css'
import { LANDING_PHOTOS } from '@/shared/landing-photo' // 📸 워커 preload·서버 첫 화면과 같은 주소·위치·대체문구(2026-11-09 · 2026-11-10)

/**
 * ① 실사진 첫 화면(2026-12-22) — 사진은 아무것도 덮지 않고, 글은 옆(PC)·아래(폰) 밝은 바탕에 놓인다.
 * 사진 주소는 `LANDING_PHOTOS` 한 곳에서 고른다(실제 매장 촬영본으로 바꿀 때 한 줄만 바뀐다).
 */
export { LANDING_PHOTOS } // 값은 shared/landing-photo.ts(워커 첫 화면과 공유, 2026-11-10)

export function PhotoHero({ photo, className = '', children }: {
  photo: keyof typeof LANDING_PHOTOS
  className?: string
  children: ReactNode
}) {
  const p = LANDING_PHOTOS[photo]
  return (
    <section data-photo-hero={photo} className={`ur-photo-hero bg-warm text-ink ${className}`}>
      <img src={p.src} alt={p.alt} width={1080} height={1080} decoding="async"
        // React 18 은 `fetchPriority` 를 모른다(경고) — 소문자 속성으로 그대로 넘긴다
        {...({ fetchpriority: 'high' } as Record<string, string>)}
        className="ur-photo-hero-img" style={{ objectPosition: p.position }} />
      {children}
    </section>
  )
}

/** ③ 화면 하나 — 영상이 있으면 영상(포스터 먼저), 없으면 캡처. */
export type DeviceScreen = { shot: string; video?: string; alt: string; tag: string }

function Device({ screen, className = '' }: { screen: DeviceScreen; className?: string }) {
  const ref = useRef<HTMLVideoElement | null>(null)
  // 영상은 화면에 들어왔을 때만 재생한다(안 보이는 동안 배터리·데이터를 쓰지 않는다). 동작 줄이기면 포스터만.
  useEffect(() => {
    const v = ref.current
    if (!v || prefersReducedMotion() || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => {
      // intentional: 자동 재생을 막은 브라우저(저전력 모드 등)는 포스터가 그대로 보인다 — 오류가 아니다
      if (e.isIntersecting) { v.play().catch(() => {}) } else v.pause()
    }, { threshold: 0.2 })
    io.observe(v)
    return () => io.disconnect()
  }, [])
  return (
    <div className={`ur-device ${className}`}>
      <div className="ur-device-screen">
        {screen.video ? (
          <video ref={ref} src={screen.video} poster={screen.shot} muted loop playsInline preload="none"
            aria-label={screen.alt} width={430} height={930} />
        ) : (
          <img src={screen.shot} alt={screen.alt} width={430} height={930} loading="lazy" decoding="async" />
        )}
      </div>
      <span className="ur-device-tag">{screen.tag}</span>
    </div>
  )
}

export function DeviceStage({ back, front, className = '' }: {
  back: DeviceScreen
  front: DeviceScreen
  className?: string
}) {
  return (
    <div className={`ur-device-stage relative h-[420px] sm:h-[520px] lg:h-[620px] ${className}`}>
      <div className="absolute left-[4%] top-[8%] w-[43%] max-w-[16.5rem]">
        <Device screen={back} className="ur-device-back" />
      </div>
      <div className="absolute right-[4%] top-0 z-[2] w-[43%] max-w-[16.5rem]">
        <Device screen={front} className="ur-device-front" />
      </div>
    </div>
  )
}

/**
 * ④ 스크롤 따라 바뀌는 바탕 — 안쪽 `[data-tone]` 중 화면 가운데를 지나는 것의 색으로 바탕·글자가 함께 바뀐다.
 * 첫 색은 맨 처음 `[data-tone]` 이라 마운트 전후로 색이 튀지 않는다(`initial` 을 그 값과 맞춘다).
 */
export type Tone = 'ink' | 'paper' | 'tint'

export function ToneScroll({ initial, className = '', children }: { initial: Tone; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null)
  const [tone, setTone] = useState<Tone>(initial)
  useEffect(() => {
    const root = ref.current
    if (!root || typeof IntersectionObserver === 'undefined') return
    const zones = Array.from(root.querySelectorAll<HTMLElement>('[data-tone]'))
    const io = new IntersectionObserver((ents) => {
      for (const e of ents) if (e.isIntersecting) setTone(e.target.getAttribute('data-tone') as Tone)
    }, { rootMargin: '-50% 0px -50% 0px', threshold: 0 })
    zones.forEach((z) => io.observe(z))
    return () => io.disconnect()
  }, [])
  return <div ref={ref} data-tone-active={tone} className={`ur-tone ${className}`}>{children}</div>
}

/** ⑤ 큰 숫자 — `value` 는 숫자 부분, `unit` 은 작게. 뜻(`label`)은 화면 읽기 프로그램에 그대로 준다. */
export function GiantNumber({ value, unit, label }: { value: string; unit?: string; label: string }) {
  return (
    <>
      <span className="sr-only">{label}</span>
      <p aria-hidden className="ur-giant select-none">{value}{unit ? <small>{unit}</small> : null}</p>
    </>
  )
}
