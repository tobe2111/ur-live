/**
 * 🏨 숙소 탭 — **큐레이션 줄** (2026-09-24 대표 문서 ④).
 *
 * ## 무엇을 요구받았나
 * 대표가 스테이폴리오를 예시로 들며: *"최대 5만원 쿠폰으로 떠나는 남쪽여행"* 같은 **제목 + 가로 캐러셀**,
 * *"주말에 떠나는 숙소보다는 … 클릭하고 싶은 멘트로 변경"*, *"숙소 사진 크게 넣기"*.
 * 확인해 보니 `/stays` 에는 큐레이션 섹션이 **하나도 없었다** — 상단 칩 + 4열 그리드가 전부다.
 *
 * ## ⚠️ 두 지시가 부딪히는 자리 — 카드를 새로 만들지 않는다
 * 2026-09-03 대표 지시 *"여기 UI도 통일화 해야지"* 로 숙소 목록을 **홈과 같은 `GroupBuyFeedCard`** 로
 * 통일했다(그때 이유: *"같은 서비스가 화면마다 다른 카드를 쓰면 반드시 갈린다"* — 네 번째 카드 세대였다).
 * 이번 "사진 크게" 를 새 카드로 풀면 그 결정을 뒤집고 **다섯 번째 세대**를 만든다.
 * ⇒ **카드는 그대로 두고 폭만 키운다.** 캐러셀 한 장이 화면의 68%(모바일)라 4열 그리드(약 25%)보다
 * 사진이 2.7배 커진다. 카드는 계속 한 벌이다.
 *
 * ## 📏 제목은 지어내지 않는다
 * 큐레이션 카피는 데이터에서 **참인 것만** 쓴다(`10만원 아래` = `price_from < 100000`,
 * `강원` = `region_sido`). "서울에서 한 시간" 류는 거리 보장을 못 하므로 쓰지 않는다 —
 * 같은 날 `/introduce` 에서 지어낸 수치를 걷어낸 것과 같은 규칙이다.
 *
 * ## 요청 0
 * 이미 받아 둔 검색 결과를 **클라에서 가른다.** 새 API·새 쿼리가 없다(숙소 49건, 한 번에 온다).
 * 섹션에 3장이 못 차면 그 줄은 **스스로 사라진다**(두 장짜리 캐러셀은 캐러셀이 아니다).
 */
import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import GroupBuyFeedCard from '@/pages/main-home/GroupBuyFeedCard'
import { stayRegionLabel } from '@/shared/stay-address'
import { STAYS_LIST, STAY_SOLO_IMG_W, stayCellClass, buildStayCurations, stayCardHref, onlyOneShown, type StaySearchItem } from '@/shared/stays-list'
import { stayListPrice } from '@/shared/stay-list-price'

// 🏨 2026-10-19 큐레이션 규칙·치수 클래스는 `shared/stays-list.ts` 로 옮겼다 — 워커 첫 화면이 같은 것을 쓴다.
export { buildStayCurations, type StayCurationRow } from '@/shared/stays-list'
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) } // 움직임 CSS 를 이 부품이 불러올 때 한 번 꽂는다 — 공유 모듈로 빼면 묶음기가 화면마다 청크를 하나 더 만든다(2026-11-02 실측)
// 🎬 2026-11-02 10차 ④ — 아래에서 **스크롤로 들어오는** 추천 줄만 카드가 왼쪽부터 차례로 떠오른다(한 번).
//   첫 화면에 이미 보이는 줄은 안 움직인다 — 서버가 그려 둔 사진을 지웠다 다시 띄우면 첫 화면이 늦어 보인다.
injectMotionCss('ur-m-stayrow', `@keyframes ur-sc-rise { from { opacity: 0; transform: translateY(14px); } }.ur-sc-on [data-sc] { animation: ur-sc-rise .45s cubic-bezier(.2,.9,.3,1) backwards; animation-delay: calc(var(--i, 0) * 70ms); }@media (prefers-reduced-motion: reduce){.ur-sc-on [data-sc]{animation:none!important}}`)
// 🎬 2026-11-03 19차 ③⑦ — 폰: 옆으로 넘기기 시작하면 맨 앞(스냅) 카드만 또렷하고 나머지는 살짝 작고 흐려진다(가운데 강조).
//   PC: 카드에 마우스를 올리면 커서 쪽으로 살짝 기운다. 서버가 그린 첫 줄은 손대기 전까지 그대로(첫 화면이 안 바뀐다).
injectMotionCss('ur-m-stayfocus', `[data-rail-on] > * { transition: transform .25s ease, opacity .25s ease; transform: scale(.94); opacity: .7; }[data-rail-on] > [data-focus] { transform: none; opacity: 1; }.ur-tilt { transition: transform .15s ease-out; transform-style: preserve-3d; }@media (prefers-reduced-motion: reduce){[data-rail-on] > *{transform:none!important;opacity:1!important;transition:none!important}}`)
/** 🎬 19차 ③ — 줄을 넘기면 왼쪽 끝(스냅 자리)에 가장 가까운 칸에 data-focus. 폰(lg 미만)만. */
function onRailScroll(e: React.UIEvent<HTMLDivElement>) {
  const row = e.currentTarget
  try { if (window.matchMedia?.('(min-width: 1024px)').matches || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return } catch { return }
  if (row.dataset.raf) return
  row.dataset.raf = '1'
  requestAnimationFrame(() => {
    delete row.dataset.raf
    row.setAttribute('data-rail-on', '')
    const left = row.getBoundingClientRect().left + parseFloat(getComputedStyle(row).paddingLeft || '0')
    let best: Element | null = null, bd = Infinity
    for (const c of Array.from(row.children)) { const d = Math.abs(c.getBoundingClientRect().left - left); if (d < bd) { bd = d; best = c } }
    for (const c of Array.from(row.children)) { if (c === best) c.setAttribute('data-focus', ''); else c.removeAttribute('data-focus') }
  })
}
/** 🎬 19차 ⑦ — PC 마우스만: 커서 쪽으로 최대 6° 기울기. */
function onTiltMove(e: React.PointerEvent<HTMLDivElement>) {
  if (e.pointerType !== 'mouse') return
  try { if (!window.matchMedia?.('(min-width: 1024px)').matches || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return } catch { return }
  const el = e.currentTarget, r = el.getBoundingClientRect()
  const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5
  el.classList.add('ur-tilt')
  el.style.transform = `perspective(700px) rotateX(${(-y * 8).toFixed(2)}deg) rotateY(${(x * 10).toFixed(2)}deg)`
}
function onTiltLeave(e: React.PointerEvent<HTMLDivElement>) { e.currentTarget.style.transform = '' }

/** 처음엔 화면 밖이었다가 들어올 때만 `ur-sc-on` 을 붙인다. 처음부터 보이면 아무것도 안 한다. */
function useRevealOnEnter<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    let first = true
    const io = new IntersectionObserver(([e]) => {
      if (first) { first = false; if (e.isIntersecting) io.disconnect(); return }
      if (e.isIntersecting && e.boundingClientRect.top > 0) { el.classList.add('ur-sc-on'); io.disconnect() }
    }, { threshold: 0.15 })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return ref
}

export function StayCardRow({
  items, checkIn, checkOut, guests, firstAboveFold = false,
}: { items: StaySearchItem[]; checkIn: string; checkOut: string; guests: number; firstAboveFold?: boolean }) {
  return (
    <div className={STAYS_LIST.row} onScroll={onRailScroll}>
      {items.map((s, i) => (
        <div key={s.id} className={stayCellClass(items.length)} data-sc style={{ '--i': Math.min(i, 5) } as React.CSSProperties} onPointerMove={onTiltMove} onPointerLeave={onTiltLeave}>
          <GroupBuyFeedCard
            p={{
              id: s.id,
              name: s.name,
              price: s.price_from ?? 0, original_price: stayListPrice(s.price_from, 1, s) ?? undefined,
              image_url: s.image_url || '',
              category: 'stay_voucher',
              restaurant_address: stayRegionLabel(s.region_sido, s.region_sigungu, s.address),
              avg_rating: s.avg_rating ?? undefined,
              review_count: s.review_count ?? undefined,
              dominant_color: s.dominant_color ?? null,  // 🎨 없으면 카드가 모든 숙소 색을 다시 뽑아 서버로 보낸다(2026-10-19 실측 — 방문마다 POST 2회)
            } as never}
            /* ⚡ 2026-10-17 첫 화면 첫 줄의 첫 장만 먼저 받는다 — 전부 lazy 였을 때 느린 회선 lazy 여백이
               커서 사진 15장이 같은 순간에 출발했고, 맨 위 사진(LCP)이 회선을 나눠 쓰느라 ~5초에 떴다(라이브). */
            aboveFold={firstAboveFold && i === 0}
            {...(items.length === 1 ? { imgWidth: STAY_SOLO_IMG_W } : {})}
            /* 🔗 날짜·인원을 이어 보낸다 — 빠지면 상세가 오늘 날짜로 다시 잡아 요금이 달라진다. */
            to={stayCardHref(s.id, checkIn, checkOut, guests)}
          />
        </div>
      ))}
    </div>
  )
}

export default function StayCurations({
  items, checkIn, checkOut, guests,
}: { items: StaySearchItem[]; checkIn: string; checkOut: string; guests: number }) {
  const rows = buildStayCurations(items)
  if (rows.length === 0) return null

  return (
    <div className={STAYS_LIST.curations}>
      {rows.map((row, ri) => (
        <RevealSection key={row.key}>
          <h2 className={STAYS_LIST.rowTitle}>{row.title}</h2>
          {/* 가로 스크롤 — 한 장을 크게 보여 주는 것이 목적이라 폭을 % 로 잡는다(사진이 커진다). */}
          <StayCardRow items={row.items} checkIn={checkIn} checkOut={checkOut} guests={guests} firstAboveFold={ri === 0} />
        </RevealSection>
      ))}
      {!onlyOneShown(items) && <div className="flex items-center justify-between pt-2">
        <h2 className="text-[16px] sm:text-[16px] font-semibold tracking-tight text-gray-900 dark:text-white">전체 숙소</h2>
        <Link to="/map" className="text-[12px] font-medium text-gray-500 dark:text-gray-400">지도에서 보기 →</Link>
      </div>}
    </div>
  )
}

/** 🎬 2026-11-03 14차 ⑩ — 숙소 상세 '비슷한 스테이' 도 같은 등장을 쓴다(그래서 내보낸다). */
export function RevealSection({ children, className }: { children: React.ReactNode; className?: string }) {
  const ref = useRevealOnEnter<HTMLElement>()
  return <section ref={ref} className={className}>{children}</section>
}
