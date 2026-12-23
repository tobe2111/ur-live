import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { beginHero, markHeroSettled } from '@/lib/hero-settled'
import { DEAL_HERO_VT } from '@/lib/deal-vt-name'
import { X, ChevronLeft, ChevronRight } from 'lucide-react'
import { Z } from '@/constants/z-index'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { getWarmImage } from '@/utils/image-warm'
import { useTranslation } from '@/lib/i18n-lite'
// 📦 2026-11-02: 크게 보기(폰)는 누를 때만 받는다 — 상세 첫 화면 무게 예산(surface-budgets)을 넘겼다(+1.6KB).
const DetailLightboxMobile = lazy(() => import('./DetailLightboxMobile'))
import {
  DETAIL_DESKTOP_QUERY, DETAIL_HERO_ASPECT, DETAIL_HERO_DESKTOP_WIDTH, DETAIL_HERO_MOBILE_WIDTH, DETAIL_THUMB_WIDTH,
  DETAIL_PC_HERO_RATIO_MULTI, DETAIL_PC_HERO_RATIO_SINGLE, DETAIL_PC_THUMB_RATIO,
  detailCropUrl, detailHeroMobileUrl, detailPlainUrl,
  DETAIL_MOBILE_THUMBS, DETAIL_MOBILE_THUMB_CLS, DETAIL_MOBILE_THUMB_RATIO, DETAIL_MOBILE_THUMB_ROW_CLS, DETAIL_THUMB_PLACEHOLDER,
  detailMobileThumbUrl, showMobileThumbs,
} from '@/shared/detail-hero-image'
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) } // 움직임 CSS 를 이 부품이 불러올 때 한 번 꽂는다 — 공유 모듈로 빼면 묶음기가 화면마다 청크를 하나 더 만든다(2026-11-02 실측)
injectMotionCss('ur-m-lightbox', `@keyframes ur-lb-bg { from { opacity: 0; } to { opacity: 1; } }@keyframes ur-lb-img { from { opacity: 0; transform: scale(.92); } to { opacity: 1; transform: none; } }.ur-lb-in { animation: ur-lb-bg .22s ease-out both; }.ur-lb-in .ur-lb-pic { animation: ur-lb-img .3s cubic-bezier(.2,1,.3,1) backwards; }.ur-lb-out { animation: ur-lb-bg .18s ease-in reverse both; }.ur-lb-out .ur-lb-pic { animation: ur-lb-img .18s ease-in reverse both; }@media (prefers-reduced-motion: reduce){.ur-lb-in,.ur-lb-out,.ur-lb-in .ur-lb-pic,.ur-lb-out .ur-lb-pic{animation:none!important}}`)

/**
 * 🖼️ 2026-08-19 (대표 시안 — 그루폰 상세): 이용권 상세 갤러리.
 *
 * **사진이 여러 장일 때만** 그루폰처럼 [좌 대형 + 우 썸네일 스택]으로 편다(PC lg+).
 * 1장이면 예전과 똑같은 단일 대형 — 없는 사진을 있는 척 칸으로 채우지 않는다.
 * 모바일은 손가락으로 넘기는 게 정석이라 **기존 스와이프+도트를 그대로 둔다**(검증된 UX).
 *
 * 썸네일이 4장을 넘으면 마지막 칸에 `+N` 을 얹고, 누르면 전체 사진 모달이 열린다(그루폰의
 * "See all images"). 모달 안에서는 좌우 키/버튼으로 넘긴다.
 */

interface Props {
  images: string[]
  alt: string
  /** 이미지 위에 얹는 배지(할인·카테고리·마감) — 레이아웃마다 위치가 달라 부모가 넘긴다. */
  badges?: React.ReactNode
  /** 사진이 아예 없을 때 그릴 것(카테고리 이모지). */
  fallback?: React.ReactNode
  /** 🎬 2026-10-26 — 사진 위에 떠 있는 버튼(매장 영상 등). 대형 사진 **밖**에 두어 버튼 안 버튼이 안 생긴다. */
  overlay?: React.ReactNode
}

/** PC 우측 썸네일 칸 수 — 그루폰은 2칸. 그 이상은 `+N` 으로 접는다. */
const PC_THUMBS = 2

/** 🎬 17차 ⑦ — 흐림→선명 시작값과 도착 처리(키프레임이 아니라 전환이라 움직임 묶음 규칙 밖 — filter 는 이 한 곳). */
const BLUR_START = { filter: 'blur(10px)', transform: 'scale(1.04)', transition: 'filter .45s ease, transform .45s ease' } as const
const sharpen = (e: React.SyntheticEvent<HTMLImageElement>) => { e.currentTarget.style.filter = 'none'; e.currentTarget.style.transform = 'none' }

/**
 * 🖐️ 2026-11-22 (대표 *"사진 넘기는거 초반에 넘기려해도 잘 안넘어가"*): 첫 ~2초 동안 손님이 만지는 것은 **서버가 그린 첫 화면**
 *   (`#ur-first-screen`, 10-27 부터 넘길 수 있다)이다. 앱이 뜨면 그 화면을 통째로 갈아끼우는데, 우리 사진 줄은 **늘 첫 장**에서
 *   시작해서 넘긴 사진이 1번으로 되돌아갔다(실측: 폰 4G·CPU 4배, 2.1초에 교체 — 그 전에 넘긴 것은 전부 사라짐).
 *   ⇒ 갈아끼우기 직전(첫 렌더 — 아직 서버 화면이 DOM 에 있다)에 거기서 몇 번째 사진이었는지 읽어 그 장에서 시작한다.
 *   서버 화면이 없으면(앱 안에서 이동) 읽을 것도 없다 → 0. 레이아웃은 이미 그려진 뒤라 읽기 비용이 거의 없다.
 */
// 🖐️ 2026-11-22 ② 교체 순간 사진이 **아직 미끄러지는 중**이면(라이브: 1.5초에 넘기면 2.1초 교체 때 반쯤 와 있었다) 반올림이
//   첫 장으로 떨어졌다. 서버 화면 사진 줄의 마지막 움직임 방향을 적어 두고, 중간에 걸렸으면 **가던 쪽** 장을 고른다.
let ssrSwipeDir = 0
if (typeof document !== 'undefined') {
  const last = new WeakMap<EventTarget, number>()
  document.addEventListener('scroll', (e) => {
    const t = e.target as HTMLElement | null
    if (!t || typeof t.closest !== 'function' || !t.closest('#ur-first-screen')) return
    const prev = last.get(t) ?? 0
    if (t.scrollLeft !== prev) ssrSwipeDir = t.scrollLeft > prev ? 1 : -1
    last.set(t, t.scrollLeft)
  }, { capture: true, passive: true })
}
function serverSwipedIndex(): number {
  try {
    const s = document.querySelector('#ur-first-screen [style*="scroll-snap-type"]') as HTMLElement | null
    if (!s) return 0
    const left = s.scrollLeft
    if (!(left > 0)) return 0
    const pos = left / Math.max(1, s.clientWidth)
    const frac = pos - Math.floor(pos)
    if (frac < 0.1 || frac > 0.9) return Math.round(pos)
    // 미끄러지는 중 — 방향을 알면 가던 쪽, 모르면 앞으로(첫 화면은 늘 첫 장에서 시작하니 처음 2초의 넘김은 거의 다 앞으로다).
    return ssrSwipeDir < 0 ? Math.floor(pos) : Math.ceil(pos)
  } catch { return 0 }
}

export default function DetailGallery({ images: rawImages, alt, badges, fallback, overlay }: Props) {
  const { t } = useTranslation()
  const [active, setActive] = useState(() => Math.min(serverSwipedIndex(), Math.max(0, rawImages.length - 1)))
  const [lightbox, setLightbox] = useState(false)
  // 🎬 2026-11-02 시안 5차 "사진 크게 보기": 열 때 커지며 나타나고, 닫을 때 작아지며 사라진다.
  //   폰은 대표 확정 ③B 팝업(DetailLightboxMobile)이 손가락 따라가기를 따로 맡는다 — 여기선 열고 닫힘만.
  const [closing, setClosing] = useState(false)
  const closeLightbox = useCallback(() => {
    let reduce = false
    try { reduce = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches } catch { /* 미지원 */ }
    if (reduce) { setLightbox(false); return }
    setClosing(true)
    window.setTimeout(() => { setLightbox(false); setClosing(false) }, 180)
  }, [])
  const touchX = useRef<number | null>(null)
  const galRef = useRef<HTMLDivElement | null>(null)
  /**
   * 🎬 2026-11-03 17차 ② — 폰 큰 사진 **시차**: 화면을 내리면 사진이 글보다 천천히(0.4배) 올라가 깊이감이 생긴다.
   *   사진 칸(바깥)은 그대로 두고 안쪽 가로 스크롤 줄만 transform 으로 내린다 — 자리는 안 바뀌어 아래가 밀리지 않는다.
   *   사진 높이를 지나면 멈추고, PC·동작 줄이기에선 안 한다.
   */
  useEffect(() => {
    const el = galRef.current
    if (!el || typeof window === 'undefined') return
    try { if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || window.matchMedia?.('(min-width: 1024px)').matches) return } catch { return }
    let raf = 0
    // 🎬 19차 ④ — 맨 위에서 더 당기면 사진이 늘어난다(아래 끝을 붙잡고 커진다). iOS 는 튕김이 scrollY 를 음수로 만들고,
    //   그 밖에선 손가락 끌림으로 잰다. 놓으면 제자리로 돌아간다. 자리는 transform 만 써서 아래 글이 안 밀린다.
    let pull = 0, startY: number | null = null
    const paint = () => {
      const h = el.offsetHeight || 0
      const sy = window.scrollY
      const stretch = sy < 0 ? -sy : pull
      if (stretch > 0) { el.style.transformOrigin = '50% 100%'; el.style.transform = `scale(${(1 + Math.min(stretch, 160) / Math.max(h, 1)).toFixed(3)})`; return }
      const y = Math.min(Math.max(sy, 0), h); el.style.transform = y > 0 ? `translateY(${Math.round(y * 0.4)}px)` : ''
    }
    const onScroll = () => {
      if (raf) return
      raf = requestAnimationFrame(() => { raf = 0; paint() })
    }
    const onStart = (e: TouchEvent) => { startY = window.scrollY <= 0 ? e.touches[0]?.clientY ?? null : null; el.style.transition = '' }
    const onMove = (e: TouchEvent) => { if (startY == null) return; const dy = (e.touches[0]?.clientY ?? startY) - startY; pull = dy > 0 && window.scrollY <= 0 ? dy * 0.5 : 0; onScroll() }
    const onEnd = () => { if (pull > 0) { el.style.transition = 'transform .3s cubic-bezier(.2,1,.3,1)'; pull = 0; paint() } startY = null }
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('touchstart', onStart, { passive: true })
    window.addEventListener('touchmove', onMove, { passive: true })
    window.addEventListener('touchend', onEnd, { passive: true })
    window.addEventListener('touchcancel', onEnd, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll); window.removeEventListener('touchstart', onStart); window.removeEventListener('touchmove', onMove)
      window.removeEventListener('touchend', onEnd); window.removeEventListener('touchcancel', onEnd)
      if (raf) cancelAnimationFrame(raf); el.style.transform = ''; el.style.transition = ''
    }
  }, [])
  /** 🎬 17차 ⑦ — 둘째 장부터는 도착할 때 흐렸다가 선명해진다(첫 장은 빨리 보여야 하므로 그대로). 동작 줄이기면 안 한다. */
  const blurUp = useMemo(() => { try { return !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches } catch { return false } }, [])

  /**
   * 💀 2026-08-19 (대표 확정 B): **원본까지 죽은 사진**을 목록에서 뺀다.
   *
   * 라이브에 실제로 있었다(보드람치킨 id 2822 — 커버 `t1.daumcdn.net/cfile/…` 가 403, 갤러리 4장은 정상).
   * ⚠️ 여기 사진들은 CSS `background-image` 로 그려서 **오류 이벤트가 아예 없다** — 그래서 지금까지
   *    빈 칸으로 남았다. 레이아웃을 건드리지 않고 감지만 하려고, 지금 보이는 사진과 **똑같은 URL** 의
   *    숨은 `<img>` 한 장을 얹는다. 브라우저가 같은 요청을 재사용하므로 **추가 트래픽 0**.
   */
  const [dead, setDead] = useState<Set<string>>(() => new Set())
  const images = useMemo(() => rawImages.filter((u) => !dead.has(u)), [rawImages, dead])

  const has = images.length > 0
  const multi = images.length > 1
  const main = has ? images[Math.min(active, images.length - 1)] : ''

  const onGalScroll = () => {
    const el = galRef.current
    if (!el) return
    const i = Math.round(el.scrollLeft / el.clientWidth)
    if (i !== active) setActive(i)
  }

  // 🔁 2026-11-02 (②A — 작은 사진이 따라온다): 작은 사진이나 크게 보기에서 고른 사진으로 **큰 사진도** 옮긴다.
  //   스크롤이 active 를 정하고(onGalScroll), 여기는 어긋났을 때만 민다 — 서로 부르지 않는다.
  // ⚡ 2026-11-04 (대표 *"계속 최적화"*) — **첫 진입(첫 사진)에서는 재지 않는다.** `scrollLeft`·`clientWidth` 를 읽는 순간
  //   브라우저가 페이지 전체 배치를 그 자리에서 계산해 첫 화면에 긴 작업 하나가 생겼다(CPU×4 프로파일 66ms — 이 줄).
  //   처음엔 늘 첫 사진·맨 왼쪽이라 맞출 것이 없다. 사람이 사진을 고른 뒤(active 변경)·크게 보기에서 돌아올 때만 잰다.
  const syncedOnce = useRef(false)
  // 🖐️ 2026-11-22: 서버 화면에서 넘겨 둔 장으로 **그리기 전에** 옮긴다(useEffect 면 첫 장이 한 번 보였다가 넘어간다).
  useLayoutEffect(() => {
    const el = galRef.current
    if (el && active > 0) { syncedOnce.current = true; el.scrollLeft = active * el.clientWidth }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps -- 처음 한 번만(그 뒤는 아래 효과가 맡는다)
  useEffect(() => {
    const el = galRef.current
    if (!el || lightbox) return
    if (!syncedOnce.current) { syncedOnce.current = true; if (active === 0) return }
    const cur = Math.round(el.scrollLeft / Math.max(1, el.clientWidth))
    if (cur !== active) el.scrollLeft = active * el.clientWidth
  }, [active, lightbox])

  const step = useCallback((delta: number) => {
    setActive((cur) => (cur + delta + images.length) % images.length)
  }, [images.length])

  // 모달에서 ← → 로 넘기고 Esc 로 닫는다(키보드만 쓰는 사용자도 사진을 다 볼 수 있어야 한다).
  useEffect(() => {
    if (!lightbox) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeLightbox()
      else if (e.key === 'ArrowRight') step(1)
      else if (e.key === 'ArrowLeft') step(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lightbox, step, closeLightbox])

  /**
   * 🎯 2026-08-31 (대표 승인 — "너가 얘기해준 가장 이상적인 방법들로"): 모바일 히어로 프레임.
   *
   * ## 왜 3:2 인가, 그리고 왜 스마트 크롭인가
   * 원래 정사각(1:1)이었다. 대표가 "지금 비율이 가장 이상적일까? 그루폰은 세로가 짧잖아" 물어
   * **네이버 사진 70장을 직접 쟀다**: 세로가 더 긴 것 37% · 정사각 21% · 4:3 23% · 3:2 11% · 16:9 7%.
   * **중앙값이 정확히 1:1** 이라, 그루폰처럼 16:9 로 가면 열 장 중 여섯이 위아래로 잘려 나간다.
   * ⇒ 프레임은 3:2 로 (가격이 첫 화면에 들어올 만큼 짧고 16:9 보다 덜 잘라낸다),
   *   **자를 위치는 `gravity=auto`** 로 Cloudflare 가 피사체를 찾게 한다. 비율이 제각각인 게
   *   그때부터 문제가 아니게 된다 — 라이브 실측으로 동작 확인(center 대비 다른 곳을 자른다).
   *
   * 📐 2026-12-23 대표 "사진 세로부분이 좀 짧은 느낌?" → **4:3**(`DETAIL_HERO_ASPECT`). 자르는 방식은 그대로다.
   *
   * ⚠️ 프레임을 딜마다 바꾸지 않는다. 높이가 딜마다 다르면 목록→상세가 덜컹거리고 CLS 가 생긴다.
   * ⚠️ PC(대형/썸네일)는 **아직 그대로**다 — 그쪽은 프로브 `<img>` 와 URL 을 공유해 트래픽 0 을
   *   유지하는 구조라(아래 주석), 옵션을 한쪽만 바꾸면 요청이 두 배가 된다. 별도로 다룬다.
   */
  /**
   * 🧵 2026-09-02 (대표 "사진 로딩이 느리다 · 클릭하면 반응이 늦다"): URL 을 **SSOT 한 곳**에서 만든다.
   *   라이브 워터폴에서 같은 히어로를 세 변형(preload 900 · 감시 <img> 1200 · 슬라이드 900×600 크롭)으로
   *   받고 있었다 — 08-31 크롭 도입 때 슬라이드만 바뀌고 나머지 둘은 옛 폭에 남아서다. 함수가 하나면
   *   갈릴 수 없다(`shared/detail-hero-image` — 워커 preload 도 같은 함수를 쓴다).
   */
  const heroUrl = detailHeroMobileUrl

  /**
   * 🔥 두 겹 배경 — `url(고해상), url(카드에서 이미 받은 것)`. 앞이 위다. 아래 겹은 브라우저 캐시라
   *   클릭 즉시 그려지고, 위 겹이 도착하면 덮는다(추가 요청 0 — `utils/image-warm`).
   */
  const layered = (hi: string, src: string) => {
    const lo = getWarmImage(src)
    return lo && lo !== hi ? `url("${hi}"), url("${lo}")` : `url("${hi}")`
  }

  /**
   * 🖥️ PC 사진 URL — **여기 한 곳**에서 만든다. 배경(`bg`)과 감시 `<img>`(`probes`)가 같은 함수를
   *   부르므로 URL 이 갈릴 수 없다(갈리면 브라우저가 재사용을 못 해 요청이 두 배가 된다).
   */
  const pcHeroUrl = (src: string) =>
    detailCropUrl(src, DETAIL_HERO_DESKTOP_WIDTH, multi ? DETAIL_PC_HERO_RATIO_MULTI : DETAIL_PC_HERO_RATIO_SINGLE)
  const pcThumbUrl = (src: string) => detailCropUrl(src, DETAIL_THUMB_WIDTH, DETAIL_PC_THUMB_RATIO)

  const bg = (src: string, url: string) => ({
    backgroundColor: DETAIL_THUMB_PLACEHOLDER, // 2026-11-09 라이트에서 검은 상자로 뜨던 것 — 서버 첫 화면과 같은 값(shared)
    backgroundImage: src ? layered(url, src) : undefined,
    backgroundSize: 'cover' as const,
    backgroundPosition: 'center' as const,
  })

  const rest = images.length - 1 - PC_THUMBS // 썸네일 칸에 다 못 넣고 남는 장수

  /**
   * 🕵️ **지금 화면에 실제로 그려지는 사진 전부**를 감시한다 — 대형 1장 + PC 썸네일 2장.
   *
   * ⚠️ 2026-08-19 정정: 이전 판은 **대형 사진만** 감시했다. 그런데 라이브 실측(활성 50개 · 갤러리
   *   226장)에서 앱 경로로도 죽는 7장 중 **6장이 커버가 아닌 갤러리 사진**이었다 — 즉 실패는
   *   주로 *썸네일 칸*에서 났고, 거기엔 감시가 없어 회색 칸으로 남았다(대표 신고
   *   "눌러보면 사진이 안 뜨는 경우가 있어"). 실패 호스트: 인스타 CDN·siksinhot·daumcdn 등 403,
   *   alba.kr 415.
   *
   * 폭(`width=`)을 **실제 렌더와 같게** 맞춘다 — 다르면 리사이저 URL 이 달라져 요청이 재사용되지
   * 않고 진짜 추가 트래픽이 된다(PC 대형 1200 · 썸네일 600 · 모바일은 3:2 크롭 900 한 장).
   */
  const isDesktop = useMediaQuery(DETAIL_DESKTOP_QUERY)
  const probes = useMemo(() => {
    const list: Array<{ src: string; url: string }> = []
    if (!main) return list
    // 📱 모바일은 숨은 프로브가 **필요 없다** — 2026-10-11 부터 슬라이드를 진짜 <img> 로 그리므로
    //    그 <img> 자신의 onError 가 죽은 사진을 잡는다(그 전엔 CSS 배경이라 오류 이벤트가 없어서
    //    같은 URL 의 1×1 숨은 <img> 를 따로 얹어야 했다). PC 는 아직 배경이라 프로브가 그대로 필요하다.
    if (!isDesktop) return list
    list.push({ src: main, url: pcHeroUrl(main) })
    for (const t of images.slice(1, 1 + PC_THUMBS)) list.push({ src: t, url: pcThumbUrl(t) })
    return list
  }, [main, images, isDesktop])

  /**
   * 🖼️ 2026-11-09 대표 승인(상세 잠금 *"허가 — 진행"*) — 이 갤러리가 서 있는 동안 아래쪽(지도·리뷰·다녀온 사람들)은 큰 사진을 기다린다.
   *   `useLayoutEffect` 다 — 캐시에 있던 사진은 `useEffect` 보다 먼저 `load` 를 쏠 수 있어(그러면 대기가 1.5초 타이머까지 간다),
   *   커밋 직후 시작하고 이미 다 받은 사진이면 바로 푼다. 떠날 때도 푼다(다음 화면이 기다리지 않게).
   */
  const firstImg = has ? images[0] : ''
  useLayoutEffect(() => {
    if (!firstImg) return
    beginHero()
    const first = galRef.current?.querySelector('img')
    if (first?.complete && first.naturalWidth > 0) markHeroSettled()
    return () => markHeroSettled()
  }, [firstImg])

  return (
    <>
      {/* 화면에 보이지 않는다. 위 `bg()` 와 **같은 URL** 이라 브라우저가 요청을 재사용한다(추가 트래픽 0).
          실패하면 그 사진을 목록에서 빼고 다음 사진이 자동으로 그 자리에 올라온다. */}
      {probes.map(({ src, url }) => (
        <img
          key={url}
          src={url}
          alt=""
          aria-hidden="true"
          loading="eager"
          style={{ position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' }}
          onError={() => setDead((prev) => (prev.has(src) ? prev : new Set(prev).add(src)))}
        />
      ))}

      {/* 📱 모바일 — 기존 스와이프 갤러리(불변).
          🖥️ 2026-11-09: PC(`isDesktop`)에선 **렌더하지 않는다** — `lg:hidden` 은 숨기기만 하고 안의 `<img>` 는 받아진다(라이브 PC 실측:
          1280 폭 큰 사진 뒤에 960 폭 폰 히어로가 또 내려왔다 — 상세마다 수백 KB 낭비). PC 블록(아래)은 배경 이미지라 폰에선 안 받는다. */}
      {!isDesktop && (
      <div className={`relative lg:hidden overflow-hidden`}>
        <div ref={galRef} onScroll={onGalScroll} className="scrollbar-hide" style={{ display: 'flex', overflowX: 'auto', aspectRatio: DETAIL_HERO_ASPECT, scrollSnapType: 'x mandatory' }}>
          {(has ? images : ['']).map((src, i) => {
            // 💰 보이는 장면 ±1 만 받는다. 이전엔 5장을 한꺼번에 요청해(각 136~220KB, 콜드 2~4s)
            //    첫 사진이 나머지 넷과 대역폭을 나눴다 — 카드(`DealCardMedia` seen 집합)와 같은 원칙.
            const near = Math.abs(i - active) <= 1
            const hi = src && near ? heroUrl(src, DETAIL_HERO_MOBILE_WIDTH) : ''
            return (
              <div key={i} className="flex items-center justify-center text-[60px]"
                /* 🎬 2026-11-02 시안 D3: 목록 카드 사진이 이 첫 장으로 이어져 커진다(lib/deal-view-transition). */
                data-vt-hero={i === 0 ? '' : undefined}
                role={src ? 'button' : undefined} aria-label={src ? t('pass.gallery.enlarge', { defaultValue: '사진 크게 보기' }) : undefined}
                onClick={() => { if (src) { setActive(i); setLightbox(true) } }}
                /* ⚠️ position 은 **인라인**이다 — 절대배치 <img> 의 포함 블록은 구조 요건이라
                   유틸 클래스(`relative`)가 번들에 있느냐에 맡기지 않는다. 서버 첫 화면도 같은 자리. */
                style={{ position: 'relative', flex: '0 0 100%', scrollSnapAlign: 'center',
                  viewTransitionName: i === 0 ? DEAL_HERO_VT : undefined,
                  backgroundColor: '#1D1F29',
                  /* 🔥 두 겹 배경은 **밑깔개로 남긴다** — 카드에서 이미 받은 저해상이 클릭 즉시 그려지고,
                     그 위에 아래 <img> 가 도착하면 덮는다(종전과 같은 체감, 추가 요청 0). */
                  backgroundImage: hi ? layered(hi, src) : undefined,
                  backgroundSize: 'cover', backgroundPosition: 'center' }}>
                {/* 🔎 2026-10-11 (대표 "허가 — 진행"): 배경이 아니라 **진짜 <img>** 로 그린다.
                    구글 이미지는 CSS 배경을 못 본다 — 그래서 이 사진이 *목록 페이지*(제목이 일반적인)
                    에만 귀속되고, 정작 제목이 이용권 명칭인 이 상세 페이지엔 붙지 못했다.
                    ⚠️ URL 은 위 배경 윗겹과 **같은 함수·같은 값**이라 요청이 재사용된다(추가 트래픽 0). */}
                {hi && (
                  <img
                    src={hi}
                    alt={alt}
                    loading="eager"
                    fetchPriority={i === 0 ? 'high' : 'auto'}
                    decoding="async"
                    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', ...(i > 0 && blurUp ? BLUR_START : null) }}
                    onLoad={i > 0 ? (blurUp ? sharpen : undefined) : markHeroSettled /* 🖼️ 2026-11-09 큰 사진이 왔다 → 아래쪽을 받는다(lib/hero-settled) */}
                    onError={() => { if (i === 0) markHeroSettled(); setDead((prev) => (prev.has(src) ? prev : new Set(prev).add(src))) }}
                  />
                )}
                {!src && fallback}
              </div>
            )
          })}
        </div>
        {badges}
        {overlay}
        {multi && (
          <div style={{ position: 'absolute', right: 16, bottom: 19, display: 'flex', alignItems: 'center', gap: 5 }}>
            {images.map((_, i) => (
              <span key={i} style={{ height: 5, borderRadius: 99, transition: 'width .25s, background .25s', width: i === active ? 16 : 5, background: i === active ? '#fff' : 'rgba(255,255,255,.5)' }} />
            ))}
          </div>
        )}
      </div>
      )}

      {/* 🖼️ 2026-10-27 (대표 "이용권 상세페이지도 그루폰처럼 … 사진 하나밖에 안 보여"): 모바일 큰 사진 아래
          썸네일 2칸 — 그루폰 모바일 상세. 3장 이상일 때만. 마지막 칸은 남은 장수(+N), 누르면 전체 화면.
          서버 첫 화면(`detail-ssr-body`)도 같은 상수로 같은 줄을 그린다(마운트 때 안 밀린다). */}
      {!isDesktop && showMobileThumbs(images.length) && (
        <div className={`lg:hidden ${DETAIL_MOBILE_THUMB_ROW_CLS}`}>
          {/* 🔁 2026-11-02 대표 확정 **②A**(*"옆으로 넘기는 경우, 아래 이미지들도 순차적으로 변경"*): 종전엔 늘 2·3번째
              고정이었다. 이제 **지금 큰 사진의 다음 두 장**을 보여 준다(마지막 칸은 남은 장수 +N → 크게 보기).
              첫 장면(active 0)은 종전과 같은 2·3번째라 서버 첫 화면(`detail-ssr-body`)과 그대로 맞는다. */}
          {Array.from({ length: DETAIL_MOBILE_THUMBS }, (_, i) => (active + 1 + i) % images.length).map((idx, i) => {
            const src = images[idx]
            const left = images.length - 1 - DETAIL_MOBILE_THUMBS
            const isLast = i === DETAIL_MOBILE_THUMBS - 1 && left > 0
            return (
              <button key={`${i}-${src}`} type="button" onClick={() => { setActive(idx); if (isLast) setLightbox(true) }}
                aria-label={isLast ? t('pass.gallery.allPhotosEnlarge', { defaultValue: '전체 사진 {{count}}장 크게 보기', count: images.length }) : t('pass.gallery.viewPhotoN', { defaultValue: '사진 {{n}} 보기', n: idx + 1 })}
                className={DETAIL_MOBILE_THUMB_CLS}
                style={{ aspectRatio: String(DETAIL_MOBILE_THUMB_RATIO), ...bg(src, detailMobileThumbUrl(src)) }}>
                {isLast && (
                  <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-white text-[15px] font-bold">+{left}</span>
                )}
              </button>
            )
          })}
        </div>
      )}
      {/* 🖥️ PC — 사진이 여러 장이면 그루폰식 [좌 대형 + 우 썸네일], 1장이면 단일 대형. */}
      <div className="hidden lg:block relative">
        <div className={multi ? 'grid grid-cols-[minmax(0,2.1fr)_minmax(0,1fr)] gap-2' : ''}>
          <button
            type="button"
            onClick={() => has && setLightbox(true)}
            aria-label={has ? t('pass.gallery.enlarge', { defaultValue: '사진 크게 보기' }) : alt}
            className="relative block w-full text-[60px] flex items-center justify-center cursor-zoom-in"
            /* 📐 2026-08-19 (대표 확정 — 상세 1안): 제목·별점이 사진 **위**로 올라갔으므로 사진이
               화면을 통째로 먹으면 안 된다. 1장짜리도 정사각(=800px 높이) 대신 16:9 로 눕힌다.
               모바일 스와이프(위 블록)는 1:1 그대로 — 세로 화면에선 정사각이 맞다. */
            style={{ aspectRatio: multi ? '4 / 3' : '16 / 9', ...bg(main, pcHeroUrl(main)) }}
          >
            {!has && fallback}
            {/* 배지·그라데이션은 **대형 사진 기준**으로 얹는다(그리드 전체를 덮으면 썸네일까지 어두워진다). */}
            {badges}
          </button>

          {multi && (
            <div className="grid grid-rows-2 gap-2">
              {images.slice(1, 1 + PC_THUMBS).map((src, i) => {
                const isLast = i === PC_THUMBS - 1 && rest > 0
                return (
                  <button
                    key={src}
                    type="button"
                    onClick={() => (isLast ? setLightbox(true) : setActive(i + 1))}
                    aria-label={isLast ? t('pass.gallery.allPhotosView', { defaultValue: '전체 사진 {{count}}장 보기', count: images.length }) : t('pass.gallery.viewPhotoOrdinal', { defaultValue: '사진 {{n}}번째 보기', n: i + 2 })}
                    className="relative w-full h-full cursor-pointer"
                    style={bg(src, pcThumbUrl(src))}
                  >
                    {isLast && (
                      <span className="absolute inset-0 flex flex-col items-center justify-center bg-black/55 text-white text-[13px] font-medium">
                        <span className="text-[16px] font-semibold">+{rest}</span>
                        {t('pass.gallery.allPhotosCount', { defaultValue: '전체 사진 {{count}}장', count: images.length })}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          )}
        </div>
        {overlay}
      </div>

      {/* 🔍 전체 사진 모달 — 그루폰의 "See all images". */}
      {lightbox && (
        <div
          className={`fixed inset-0 bg-black/75 lg:bg-black/90 flex items-center justify-center ${closing ? 'ur-lb-out' : 'ur-lb-in'}`}
          style={{ zIndex: Z.MODAL_BODY }}
          onClick={closeLightbox}
          role="dialog"
          aria-modal="true"
          aria-label={t('pass.gallery.lightboxAria', { defaultValue: '{{alt}} 사진 {{count}}장', alt, count: images.length })}
        >
          <button type="button" onClick={closeLightbox} aria-label={t('pass.gallery.close', { defaultValue: '닫기' })}
            className="hidden lg:flex absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 text-white items-center justify-center hover:bg-white/25">
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
          {/* 📱 폰 — 대표 확정 ③B 가운데 팝업(손가락을 따라 밀리고 옆 사진을 미리 받는다). */}
          <Suspense fallback={null}>
            <DetailLightboxMobile images={images} active={Math.min(active, images.length - 1)} alt={alt}
              onActive={setActive} onClose={closeLightbox}
              fullUrl={detailPlainUrl} placeholderUrl={(src) => heroUrl(src, DETAIL_HERO_MOBILE_WIDTH)}
              onDead={(src) => setDead((prev) => (prev.has(src) ? prev : new Set(prev).add(src)))} />
          </Suspense>
          <div className="ur-lb-pic hidden lg:block relative w-full max-w-[1100px] px-5" onClick={(e) => e.stopPropagation()}
            onTouchStart={(e) => { touchX.current = e.touches[0]?.clientX ?? null }}
            onTouchEnd={(e) => {
              const x0 = touchX.current; touchX.current = null
              const x1 = e.changedTouches[0]?.clientX
              if (x0 != null && x1 != null && Math.abs(x1 - x0) > 40 && multi) step(x1 < x0 ? 1 : -1)
            }}>
            {/* 🖼️ 2026-08-19 (대표 신고 — "사진이 너무 커서 잘리는 문제" + "사진 클릭 시 안 나오는 문제가 다수"):
                두 결함이 한 줄에 겹쳐 있었다. 이전엔 `aspectRatio: 4/3` 배경(cover)이라
                  ① 1100px 폭 × 4:3 = **825px 높이** → 노트북 화면(뷰포트 ~800)에서 위아래가 화면 밖으로 나갔고,
                  ② `cover` 라 사진 자체도 가장자리가 **잘려** 보였다(전체 사진을 보려고 연 자리인데),
                  ③ 배경 이미지라 **404 여도 오류 이벤트가 없어** 그냥 검은 화면이었다 — "눌러도 안 나온다".
                ⇒ `<img object-contain max-h-[85vh]>` 로 바꾼다: 화면 안에 들어오고, 사진이 안 잘리고,
                  실패하면 onError 로 그 사진을 목록에서 뺀다(다음 사진이 올라온다). */}
            <img
              src={detailPlainUrl(main, 1600)}
              alt={alt}
              className="w-full max-h-[85vh] object-contain rounded-xl bg-black/40"
              onError={() => setDead((prev) => (prev.has(main) ? prev : new Set(prev).add(main)))}
            />
            {multi && (
              <>
                <button type="button" onClick={() => step(-1)} aria-label={t('pass.gallery.prev', { defaultValue: '이전 사진' })}
                  className="hidden lg:flex absolute left-6 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white/15 text-white items-center justify-center hover:bg-white/30">
                  <ChevronLeft className="w-6 h-6" aria-hidden="true" />
                </button>
                <button type="button" onClick={() => step(1)} aria-label={t('pass.gallery.next', { defaultValue: '다음 사진' })}
                  className="hidden lg:flex absolute right-6 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white/15 text-white items-center justify-center hover:bg-white/30">
                  <ChevronRight className="w-6 h-6" aria-hidden="true" />
                </button>
                <div className="mt-3 hidden lg:flex items-center justify-center gap-2 flex-wrap">
                  {images.map((src, i) => (
                    <button key={src} type="button" onClick={() => setActive(i)} aria-label={t('pass.gallery.photoOrdinal', { defaultValue: '{{n}}번째 사진', n: i + 1 })}
                      className={`w-14 h-14 rounded-md ${i === active ? 'ring-2 ring-white' : 'opacity-60 hover:opacity-100'}`}
                      style={bg(src, detailCropUrl(src, 160, 1))} />
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  )
}
