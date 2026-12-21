import { useEffect, useRef, useState } from 'react'
import { slideCatUnderline } from './cat-underline'
import { HOME_H1, CONSUMER_SURFACE_SEO } from '@/shared/seo/consumer-surfaces'
import { useCurrentDong } from '@/hooks/useCurrentDong'
import { Link, useNavigate } from 'react-router-dom'
import { Search } from 'lucide-react'
import SEO, { organizationJsonLd, webSiteJsonLd } from '@/components/SEO'
import UrDealLogo from '@/components/brand/UrDealLogo'
import CompanyInfoFooter from '@/components/main/CompanyInfoFooter'
import SellOnUrdealRow from './SellOnUrdealRow'
import MapPill from './MapPill'
import BackToTop from './BackToTop' // 🎬 2026-11-02 시안 6차 맨 위로 버튼
import { useNotificationSheet } from '@/components/notifications/useNotificationSheet'
import GroupBuyFeed from '@/pages/main-home/GroupBuyFeed'
import { useHomeQuerySync } from '@/pages/main-home/useHomeQuerySync'
import { homeCategoryOf } from '@/shared/home-query'
import HomeSections from '@/components/home/HomeSections'
import { resolveHomeNear, syncNearCookie } from '@/components/home/home-near'
import UrShortsRail from '@/components/home/UrShortsRail'
import HomeBannerStrip from '@/components/home/HomeBannerStrip'
import PcHomeLocationBar, { readHomeRegion, homeStartLoc, type HomeRegion } from '@/pages/pc-home/PcHomeLocationBar'
import { DEAL_CATS, HOME_TAB_LINKS, HOME_EXTRA_TABS, type DealCategory } from '@/pages/pc-home/PcHomeRail'
import { ShortsIcon, BellIcon, BagIcon } from '@/components/icons/urdeal-icons'
import { URSHORTS_BROWSE_PATH } from '@/shared/urshorts'
import { HOME_SHOWCASE_ENABLED, SHIPPING_DEALS_OPEN, SHOPPING_TAB_HIDDEN, VOUCHER_CART_UI_ENABLED } from '@/shared/feature-flags'
// 🧹 2026-12-21: `consumer-entry-visibility` 와 같은 판정을 여기서 바로 계산한다 — 그 모듈은 생활 서비스 플래그까지 끌고 와
//   홈 청크 규칙(`home-chunk-diet`)을 넘는다. 값이 갈리지 않게 시험이 둘을 대조한다.
const CART_ENTRY_VISIBLE = !SHOPPING_TAB_HIDDEN || VOUCHER_CART_UI_ENABLED || SHIPPING_DEALS_OPEN
import { homeLocationLabel } from '@/pages/pc-home/home-location-label'
import { homeLocLabelCookie } from '@/shared/home-loc-label-cookie'
import { regionHeroFor, REGION_HERO_FADE_LIGHT, REGION_HERO_FADE_DARK, HOME_HERO_COOKIE, homeHeroCookieValue } from '@/shared/home-region-hero'
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) } // 움직임 CSS 를 이 부품이 불러올 때 한 번 꽂는다 — 공유 모듈로 빼면 묶음기가 화면마다 청크를 하나 더 만든다(2026-11-02 실측)
// 🎬 2026-11-02 13차 ① — 사진 머리를 지나 나타나는 고정 막대가 툭 생기지 않고 위에서 스르르 내려온다(고정 위치라 아래 내용은 안 밀린다).
injectMotionCss('ur-m-cbar', `@keyframes ur-cbar-in { from { transform: translateY(-100%); } }.ur-cbar-in { animation: ur-cbar-in .26s cubic-bezier(.2,.9,.3,1); }@media (prefers-reduced-motion: reduce){.ur-cbar-in{animation:none!important}}`)

/**
 * 📱 모바일 메인 (2026-08-19 대표 확정 — 그루폰 모바일 홈 시안).
 *
 * ## 무엇이 바뀌었나
 * 모바일 홈은 **지도**였다(`RestaurantMapPage`). 대표 지시: *"이건 그루폰 페이지인데 모바일
 * 메인으로 해서 우리도 이걸 메인으로 해줘. 지금은 맵 링크잖아. 대신 변경되는 페이지에서
 * 맵으로 이동하기 버튼이 있어야겠지?"* ⇒ 메인은 **딜 피드**, 지도는 **상단 배너**로 간다.
 * (하단 탭 5개는 그대로 — 대표 확정 "안 넣기 — 상단 배너만".)
 *
 * ## 🧩 PC 홈과 같은 재료를 쓴다
 * 카드(`GroupBuyFeed`)·편성 섹션(`HomeSections`)·배너·위치바를 **PC 홈과 공유**한다.
 * 모바일용으로 따로 만들면, 이 레포가 이미 여러 번 겪은 대로 **한쪽만 개선되는** 상태로 간다
 * (숙소 상세가 정확히 그랬다). 여기서 모바일 고유인 것은 레이아웃(2열·세로 흐름)뿐이다.
 *
 * ⚠️ 지도로 가는 길을 **반드시** 남긴다 — 홈이 지도였으므로, 배너가 사라지면 사용자는 지도를
 *    찾을 방법이 없어진다(하단 탭에도 지도가 없다). 그래서 가드로 고정한다.
 */
export default function MobileHomePage() {
  const navigate = useNavigate()
  // 🔔 벨 → 올라오는 시트(페이지 이동 X). 배선은 `NotificationSheet` 머리말.
  const bell = useNotificationSheet()
  // 누르는 동안만 아이콘을 채운다(하단 탭의 "활성 = 면" 과 같은 말) — 손을 떼거나 벗어나면 선으로 돌아간다.
  const [pressed, setPressed] = useState<'search' | 'bell' | 'cart' | null>(null)
  const pressProps = (k: 'search' | 'bell' | 'cart') => ({
    onPointerDown: () => setPressed(k),
    onPointerUp: () => setPressed(null),
    onPointerLeave: () => setPressed(null),
    onPointerCancel: () => setPressed(null),
  })
  const [region, setRegion] = useState<HomeRegion>(() => (homeStartLoc() ? {} : readHomeRegion()))
  /**
   * 🧭 2026-09-05 (대표 "주말에 떠나는 숙소 섹션 아래의 일반 이용권들은 기본 디폴트가 현재 위치에서
   *   가까운 순대로"): **새로 묻지 않는다** — 지도 홈·위치바가 저장해 둔 마지막 측위만 읽는다
   *   (`readCachedLoc`, 키 `ur_last_loc_v1`). 홈에 들어왔다고 권한 팝업을 띄우는 건 과하고,
   *   거부하면 아무것도 못 하므로 결국 기존 동작으로 돌아온다.
   *   ⇒ 위치를 한 번이라도 잡은 사람은 재방문부터 첫 페인트가 '가까운 순', 아니면 지금과 동일.
   */
  const [userLoc, setUserLoc] = useState<{ lat: number; lng: number } | null>(() => homeStartLoc())
  // 🧭 2026-08-30 (대표 "홈에선 현재 위치가 어딘지도 나와야지"): 좌표 → 동네 이름.
  //   서버 엔드포인트는 2026-07-07 부터 있었는데 **아무도 안 부르고 있었다**(useCurrentDong 주석).
  const dong = useCurrentDong(userLoc)
  /**
   * 📍 2026-10-13 (대표 — 위치를 정하면 맨 위가 그 지역에서 가까운 이용권, 시안 확정 "1,2 섞어서"):
   *   내 위치 → 그 좌표, 지역만 고름 → 시/도 중심. 편성 섹션이 이걸로 정렬된다(어드민 수동 섹션은 그대로).
   *   쿠키도 맞춘다 — 다음 하드로드에서 워커가 같은 위치로 섹션 시드를 받아 첫 화면부터 동네 것이 뜬다.
   */
  const near = resolveHomeNear({ userLoc, dongLabel: dong?.dong, regionKey: region.regionKey })
  useEffect(() => { syncNearCookie(near.key, near.label) }, [near.key, near.label])
  // 🧭 2026-11-10 — 주소의 `?category=` 를 **첫 렌더부터** 읽는다(PC 홈과 같다). 종전엔 'all' 로 시작해 한 프레임 동안 전체 홈(편성 1,700px)을
  //   그렸다가 `useHomeQuerySync` 의 effect 가 카테고리로 바꿔 화면이 통째로 올라왔다 — 라이브 실측 CLS 0.78~0.83(`/meal-vouchers` 리다이렉트도 이 주소).
  const [category, setCategory] = useState<DealCategory>(() => (typeof window !== 'undefined' ? homeCategoryOf(window.location.search) : null) ?? 'all')
  /**
   * 🧭 **위치가 저장된 지역을 이긴다** (2026-09-08 대표 *"여기엔 거리순, 가장 가까운 순이 먼저 떠야해"*).
   *
   * 🩸 이전 판은 `readCachedLoc() && !readHomeRegion().regionKey` 였다. 그래서 **예전에 지역을 골라 둔
   *   사람**은 위치가 잡혀 있어도 영영 '인기순'이었는데, 헤더는 `located` 를 우선해 "동탄5동"을 띄운다.
   *   화면은 "당신은 동탄에 있다"고 말하고 목록은 저장된 지역으로 걸러 인기순으로 줄 세운 셈이다.
   *   그 지역에 딜이 0건이면 전체 폴백까지 걸려 **동탄5동 아래 서울 강남 딜**이 떴다(대표 실측).
   *
   * ⇒ 좌표가 있으면 저장된 지역은 **적용하지 않는다**(localStorage 는 그대로 둔다 — 지역을 다시 고르면
   *   `handleRegion` 이 위치를 비우고 그 지역으로 간다). 헤더가 이미 내리는 판단을 목록도 내리게 하는 것뿐이다.
   *
   * ⚠️ 좌표가 없으면 거리순은 **만들 수 없다** → 그때만 '인기순'. 홈에서 위치를 새로 묻지는 않는다
   *   (2026-09-05 결정 유지 — 화면 열자마자 권한 팝업은 과하다).
   * 📌 여기 있던 "지역을 고른 사람에겐 가까운 순을 안 씌운다" 규칙은 이 결정으로 폐기됐다. 겹침 걱정은
   *   위 `region` 초기화가 해결한다 — 좌표가 있으면 지역을 아예 안 씌우므로 두 기준이 겹칠 일이 없다.
   *   섹션 '더보기'(`/?sort=popular`)는 `useHomeQuerySync` 가 그 위를 덮는다(더보기 = 인기순 유지).
   */
  const [sort, setSort] = useState<'popular' | 'newest' | 'discount' | 'near'>(
    () => (homeStartLoc() ? 'near' : 'popular'),
  )

  /**
   * 🔗 2026-08-27 (대표 신고 — "지금 인기 이용권의 더보기 클릭도 안되고"): 섹션 '더보기'는
   *   `/?sort=popular` 같은 **쿼리 전용 이동**인데, 그 반영이 PC 홈에만 있었다. 모바일은 같은
   *   링크를 받고도 쿼리를 안 읽어서 **폰에서 누르면 정말 아무 일도 안 일어났다.**
   *   두 홈이 같은 섹션·같은 링크를 쓰므로 로직도 한 곳(`useHomeQuerySync`)에서 공유한다.
   */
  const gridHeaderRef = useRef<HTMLElement | null>(null)
  useHomeQuerySync({ setCategory, setSort, gridHeaderRef })

  /**
   * 🌆 2026-10-31 대표 시안 8 — 고른 지역(또는 현재 위치) 도시 사진을 상단 배경으로. 사진이 있는 도시만(`region-hero.ts`).
   *   높이는 **종전 헤더 그대로**라 사진이 생겨도 아래가 안 밀린다. 사진은 첫 화면이 다 뜬 뒤(지연 로딩 이미지) 서서히 나타난다.
   *   🌤️ 2026-11-01 대표 *"밝은 사진 + 그라데이션, 지금은 어둡기만"* — `dark` 강제·남색 막을 걷었다. 글자는 테마 색 그대로이고
   *   사진은 아래로 바탕색에 녹는다(라이트=흰색, 다크=다크 바탕색).
   */
  const hero = regionHeroFor({ regionKey: region.regionKey, loc: userLoc })
  // 🍪 2026-11-02 — 서버가 다음 첫 화면에 **같은 사진**을 그리게 남긴다(`regionHeroFromCookieHeader`). 표시용 · 1년.
  useEffect(() => {
    try { document.cookie = `${HOME_HERO_COOKIE}=${homeHeroCookieValue(hero)}; Path=/; Max-Age=31536000; SameSite=Lax` } catch { /* 쿠키 막힘 — 서버는 전국 사진 */ }
  }, [hero?.slug]) // eslint-disable-line react-hooks/exhaustive-deps
  // 🏠 2026-11-03 — 맨 위 위치 이름도 남긴다(서버 첫 화면이 '동탄5동' 을 처음부터 그리게 · `home-loc-label-cookie.ts`). 표시용 · 1년.
  const topLocLabel = homeLocationLabel({ located: !!userLoc, dongLabel: dong?.dong, region })
  useEffect(() => {
    try { document.cookie = homeLocLabelCookie(topLocLabel) } catch { /* 쿠키 막힘 — 서버는 '전국' */ }
  }, [topLocLabel])
  const heroEndRef = useRef<HTMLDivElement | null>(null)
  const [heroPassed, setHeroPassed] = useState(false)
  useEffect(() => {
    const el = heroEndRef.current
    if (!hero || !el || typeof IntersectionObserver === 'undefined') { setHeroPassed(false); return }
    const io = new IntersectionObserver(([e]) => setHeroPassed(!e.isIntersecting && e.boundingClientRect.top < 0))
    io.observe(el)
    return () => io.disconnect()
  }, [hero?.slug]) // eslint-disable-line react-hooks/exhaustive-deps
  const handleLocate = (loc: { lat: number; lng: number }) => { setUserLoc(loc); setRegion({}); setSort('near') }
  // 🎬 2026-11-02 시안 7차 "동네 바꾸기" — 동네를 고르면 아래 목록이 한 번 살짝 올라오며 바뀐 걸 알린다(Web Animations · 동작 줄이기면 안 함).
  const feedRef = useRef<HTMLElement | null>(null)
  const nudgeFeed = () => {
    try { if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return } catch { /* 미지원 */ }
    feedRef.current?.animate?.([{ opacity: 0.4, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 350, easing: 'cubic-bezier(.2,1,.3,1)' })
  }
  const handleRegion = (r: HomeRegion) => { setRegion(r); setUserLoc(null); setSort((s) => (s === 'near' ? 'popular' : s)); nudgeFeed() }

  /** 🌤️ 로고 줄·카테고리 줄 — 사진 머리 안과 스크롤 뒤 고정 막대 **두 곳**이 같은 요소를 쓴다(갈리지 않게). */
  const logoRow = (
        <div className="px-4 h-11 flex items-center justify-between gap-2">
          <Link to="/" aria-label="홈" className="shrink-0 flex items-center"><UrDealLogo size={17} /></Link>
          {/* ⚫ 2026-10-14 (대표 *"메인의 검색, 장바구니, 알림 버튼도 마찬가지로 똑같이"* — 하단 탭과 같은 규칙):
              세 버튼 모두 잉크색 선, **누르는 동안·열려 있는 동안만 면으로 채운다**(알림은 시트가 열려 있으면 채움). */}
          <div className="flex items-center gap-1 text-gray-900 dark:text-white">
            <button onClick={() => navigate('/search')} aria-label="검색" className="p-2 shrink-0" {...pressProps('search')}>
              <Search className="h-[21px] w-[21px]" strokeWidth={1.6} fill={pressed === 'search' ? 'currentColor' : 'none'} />
            </button>
            <button onClick={bell.open} aria-label="알림" className="p-2 shrink-0" {...pressProps('bell')}>
              <BellIcon className="h-[21px] w-[21px]" filled={pressed === 'bell' || bell.isOpen} />
            </button>
            {/* 🧹 2026-12-21: 담을 수 있는 물건이 없는 동안(쇼핑 숨김·이용권 담기 꺼짐) 장바구니는 늘 비어 있었다 — 입구를 감춘다. */}
            {CART_ENTRY_VISIBLE && (
            <button onClick={() => navigate('/cart')} aria-label="장바구니" className="p-2 shrink-0" {...pressProps('cart')}>
              <BagIcon className="h-[21px] w-[21px]" filled={pressed === 'cart'} />
            </button>
            )}
          </div>
        </div>
  )
  const catRow = (
        <>
        {/* 카테고리 — 라벨 SSOT 는 PC 헤더와 같은 `DEAL_CATS`(둘이 갈리지 않게).

            🎬 2026-09-09 (대표 지시 — 캡처에 빨간 박스로 자리를 찍어 줬다): 이 줄 **오른쪽 끝**에
            유어쇼츠 진입점. 그전까지 유어쇼츠로 가는 문은 레일 안 「전체 보기」 하나뿐이었고,
            그 레일은 인기 이용권 다음이라(2026-09-07 확정 — 위로 올리면 첫 딜 표시가 늦어진다)
            거기까지 스크롤한 사람만 존재를 알았다.

            🔴 **진입점은 스크롤 밖에 있어야 한다.** 카테고리는 `overflow-x-auto` 라, 진입점을
               그 안에 넣으면 카테고리가 **하나만 늘어도 같이 밀려 화면 밖으로 사라진다.**
               지금은 다섯 개가 다 들어와 스크롤이 안 생겨서 티가 안 날 뿐이다.
               그래서 줄을 [스크롤 영역][고정 진입점] 두 칸으로 나눈다. */}
        <div className="flex items-end gap-3 px-4">
        <nav aria-label="카테고리" className="flex min-w-0 flex-1 gap-5 overflow-x-auto scrollbar-hide">
          {DEAL_CATS.map(({ key, label }) => {
            const on = category === key
            // 🏠 2026-11-02 생활은 버튼으로 남고 `/life` 로 간다(이용권만 메인에서 빠진다 — deal-cats.ts).
            const to = HOME_TAB_LINKS[key]
            if (to) return (
              <Link key={key} to={to} className="shrink-0 pb-2 text-[15px] transition-colors border-b-2 text-gray-500 dark:text-gray-400 border-transparent">
                {label}
              </Link>
            )
            return (
              <button
                key={key}
                onClick={(e) => { if (!on) { slideCatUnderline(e.currentTarget); nudgeFeed() } setCategory(key) }}
                aria-pressed={on}
                className={`shrink-0 pb-2 text-[15px] transition-colors border-b-2 ${
                  on
                    ? 'font-bold text-gray-900 dark:text-white border-brand'
                    : 'text-gray-500 dark:text-gray-400 border-transparent'
                }`}
              >
                {label}
              </button>
            )
          })}
          {SHIPPING_DEALS_OPEN && HOME_EXTRA_TABS.map(({ label, to }) => (
            <Link key={to} to={to} className="shrink-0 pb-2 text-[15px] transition-colors border-b-2 text-gray-500 dark:text-gray-400 border-transparent">{label}</Link>
          ))}
        </nav>
        {/* 🎬 유어쇼츠 진입점 (대표 확정 2026-09-09 — 자리·아이콘·마침표 전부 시안에서 확정).
            글자를 빼지 않는 이유: 유어쇼츠는 새 이름이라 아이콘만으론 무엇인지 모른다.
            면(알약)을 안 쓰는 이유: 이 줄의 유일한 면이 되어 정작 필터인 카테고리보다 무거워진다
            (09-01 "색이 아니라 무게로").

            🔵 **마침표는 로고 `urdeal.` 과 같은 장치다.** 점을 띄우면 바로 옆 알림 종 때문에
               뱃지("새 것 있음")로 읽혀, 상시로 켜 두면 한 주 만에 배경이 되고 진짜 뱃지의
               신뢰도까지 깎인다. 붙이면 서명이라 안 낡는다.
            ⏳ 반짝임(펄스)은 **일부러 안 넣었다** — `live-pulse`(index.css)가 지도 LIVE 핀에서
               "지금 방송 중"을 뜻하고 있어 같은 손짓이 두 가지를 뜻하게 된다. 새 영상이 쌓이면
               "마지막 방문 이후 새 영상이 있을 때만" 조건으로 얹는다. */}
        <Link
          to={URSHORTS_BROWSE_PATH}
          className="flex shrink-0 items-center gap-2 whitespace-nowrap pb-2 text-[12px] font-medium text-gray-600 dark:text-gray-300"
        >
          <ShortsIcon size={16} />
          유어쇼츠<span className="-ml-[3px] text-brand-text">.</span>
        </Link>
        </div>
        </>
  )

  return (
    <div className="bg-white dark:bg-[#11141C] min-h-[100dvh]">
      {/* 🩸 2026-10-13 — 이 화면엔 제목 요소가 하나도 없었다(아래 2026-08-31 메모대로 **보이는**
          머리글을 일부러 뺀 결과인데, 요소까지 같이 사라졌다). 보이는 디자인은 그대로 두고
          `sr-only` 로 되살린다 — 박스 0이라 레이아웃 무영향이고, 워커 첫 화면과 **같은 값**이라
          마운트 때 제목이 바뀌지 않는다. */}
      <h1 className="sr-only">{HOME_H1}</h1>
      {/* 🔁 2026-10-14 — 제목·설명을 **표에서 읽는다.** 손으로 적어 둔 값이 표와 갈려 있어서
          **같은 URL 이 크롤러에 따라 다른 제목**을 냈다: JS 를 렌더하는 Googlebot 은 helmet 이
          덮은 이 값을, Yeti 는 서버가 주입한 표의 값을 봤다(실측 두 값이 달랐다).
          `jsonLd` 는 홈 전용이라 그대로 넘긴다. */}
      <SEO
        title={CONSUMER_SURFACE_SEO['/'].title}
        description={CONSUMER_SURFACE_SEO['/'].description}
        url="/"
        jsonLd={[organizationJsonLd, webSiteJsonLd]}
      />

      {/* 상단 — 2026-08-31 (대표 "더 대기업 수준의 완성도"): 크롬 4층 → 2층.
          ■ 무엇이 문제였나 (첫 400px 을 세어 보고 알았다)
            컨트롤이 9개였고 **그중 다섯이 전부 같은 형태**였다 — 테두리 두른 둥근 알약
            (지역·현위치·목록/지도·정렬) + 아이콘+라벨 세로 조합(카테고리 5개).
            형태가 하나뿐이면 화면은 "무엇이 중요한지"를 말하지 못한다. 그게 AI 티의 정체다.
          ■ 무엇을 없앴나 — 장식이 아니라 **줄**을 없앴다
            · h2 "가까운 동네 딜" + 부제 "이용권 · 공동구매 · 교환권을 할인가로" → 삭제.
              위치(동네 이름)가 곧 이 화면의 제목이다(당근·배민이 그렇다). 설명 부제는
              정보가 0인데 한 줄을 먹는다.
            · 지역 알약의 테두리·핀 아이콘, 현위치 알약 → 제목 + 옆의 작은 아이콘으로 흡수.
            · 카테고리 아이콘 5개 → 텍스트만. 선 아이콘 + 11px 라벨 조합이 가장 "만들어진" 티가 난다.
              활성은 잉크 + 밑줄로 — 색이 아니라 무게로 말한다(로즈는 하단 탭 하나에만 남긴다). */}
      <div
        data-region-hero={hero?.slug}
        className={hero
          ? 'relative z-30 overflow-hidden ur-region-hero'
          : 'sticky top-0 z-30 bg-white/95 dark:bg-[#11141C]/95 backdrop-blur-md border-b border-gray-100 dark:border-[#2C2F35]'}
      >
        {hero && <RegionHeroBg key={hero.slug} src={hero.src} />}
        {logoRow}
        {/* 위치 = 제목. 🗺️ 2026-10-14 (대표 확정 다안·A) — 옆의 [목록|지도] 전환은 걷었다.
            지도로 가는 길은 화면 아래 떠 있는 **지도 알약**(맨 아래 `MapPill`) 하나다. */}
        <div className="px-4 pt-1 pb-3">
          <div className="min-w-0">
            <PcHomeLocationBar tone="title" value={region} onChange={handleRegion} onLocate={handleLocate} located={!!userLoc} locatedLabel={dong?.dong} />
          </div>
        </div>

        {catRow}
        {/* 🌤️ 2026-11-01 — 이 점이 화면 위로 지나가면 사진 머리를 접고 아래 '고정 두 줄'을 띄운다. */}
        {hero && <div ref={heroEndRef} aria-hidden className="absolute bottom-0 h-px w-full" />}
      </div>
      {/* 🌤️ 2026-11-01 대표 확정(스크롤 시안 ③) — 사진 머리가 있으면 그 머리는 페이지와 함께 스크롤되고,
          지나가면 로고 줄 + 카테고리 줄 두 줄만 단색 바탕으로 위에 고정한다(사진이 화면을 계속 차지하지 않게).
          사진 없는 지역은 종전처럼 머리 전체가 sticky 라 이 막대가 안 뜬다. */}
      {hero && heroPassed && (
        /* 🎨 2026-11-03 대표 *"색 통일이 안됐어 다크모드에서"* — 고정 막대는 페이지 바탕(`bg-warm` = 다크 #11141C)과 같은 색. `bg-surface`(다크 #1D1F29)는 카드 색이라 막대만 밝게 떴다. */
        <div data-home-compact-bar className="fixed inset-x-0 top-0 z-30 bg-warm shadow-lift ur-cbar-in">
          {logoRow}
          <div className="pt-1">{catRow}</div>
        </div>
      )}

      {/* 어드민 편성(섹션·배너) — 카테고리를 고르면 숨긴다(PC 홈과 같은 규칙: 화면 맨 위가 그 카테고리여야 한다). */}
      {HOME_SHOWCASE_ENABLED && category === 'all' && (
        <div className="mt-3">
          {/* 🏠 2026-11-02 대표 확정(모바일 안 1) — 순서: 지역 사진 머리 → 첫 섹션 카드(제목·더보기 없음)
              → 배너 → 지금 인기 이용권 → 유어쇼츠. 종전엔 배너가 첫 섹션 **위**였다(2026-09-05 안 2).
              서버 첫 화면(`worker/utils/home-first-screen.ts`)이 같은 순서로 그린다 — 한쪽만 바꾸면 마운트 때 튄다. */}
          <HomeSections
            bareFirst
            shortsAfter={1}
            midBanner={<><HomeBannerStrip variant="strip" /><HomeBannerStrip variant="inline" /></>}
            shortsRail={<UrShortsRail />}
            near={near}
          />
          <HomeBannerStrip variant="wide" />
        </div>
      )}

      <section ref={feedRef} className="mt-5">
        {/* 🗺️ 지도로 가는 길은 화면 아래 **지도 알약**(`MapPill`)이 갖는다.
            2026-08-30 배너 → 08-31 위치 옆 [목록|지도] 전환 → 10-14 (대표 확정 다안·A) 떠 있는 알약.
            ⚠️ 하단 탭에 지도가 없으므로 그 알약이 **유일한 통로**다 — 지우지 말 것.
            여기 있던 h2("가까운 동네 딜")와 부제는 삭제했다. 위치가 제목을 겸하므로
            같은 말을 두 번 하게 되고, 부제는 정보가 없는데 한 줄을 먹었다. */}
        <div ref={gridHeaderRef as React.RefObject<HTMLDivElement>} className="scroll-mt-24" />
        {/* 실측: 이 피드는 히어로·편성섹션 아래라 첫 행이 접힘 밖(모바일 1,605px / PC 1,385px) */}
        <GroupBuyFeed
          firstScreen={false}
          category={category}
          onCategoryChange={setCategory}
          sort={sort}
          onSortChange={setSort}
          regionKey={region.regionKey}
          districtKey={region.districtKey}
          userLoc={userLoc}
          sectionNearKey={near.key}
        />
      </section>

      {/* 🏪 판매 진입점 — **피드를 다 본 뒤**가 자리다(대표 확정 2026-09-14, 안 1).
            8/26 에 지도 모달에서 뺀 것과 같은 물건이 되지 않으려면 위로 올리면 안 된다.
            사유·노출 규칙은 `./SellOnUrdealRow` 머리주석. */}
      <SellOnUrdealRow />
      {/* 🏢 2026-11-02 대표 *"홈 페이지 맨 밑에 회사 정보들을 넣어줘"* — 폰 홈엔 사업자 표시가 하나도 없었다(PC 의 SiteFooter 에만).
          피드 맨 끝·판매 진입점 다음이 자리다(NOL 과 같은 자리). 값 SSOT `shared/company-info.ts`. */}
      <CompanyInfoFooter className="mt-8" />
      <MapPill />
      <BackToTop />
      {bell.sheet}
    </div>
  )
}

/**
 * 🌆 상단 사진 + 바탕색으로 녹는 그라데이션.
 * 🐢 2026-11-02 대표 확정 *"중간 — 늦추기만 풀기"* — 종전엔 `loading=lazy`·`fetchPriority=low` + 0.5초 페이드라
 *   카드 사진(0.5~0.6초 도착)보다 한참 뒤(1.26초 + 0.5초)에야 맨 위가 찼다(실측). 이제 `lazy` 를 풀고 우선순위는
 *   **기본값**(카드의 `high` 다음)으로 둔다 — 첫 카드 사진과 회선을 다투지 않는 건 그대로다. 페이드 0.2초,
 *   이미 받아 둔 사진(재방문)은 페이드 없이 바로.
 */
function RegionHeroBg({ src }: { src: string }) {
  // 🌆 2026-11-02 서버 첫 화면이 같은 사진을 이미 그렸으면(`data-home-hero` — `worker/utils/home-first-screen.ts`) 보인 상태로
  //   이어받는다. 첫 렌더는 서버 노드가 아직 #root 에 있을 때 돈다 — 페이드부터 다시 하면 사진이 한 번 꺼졌다 켜진다.
  const [shown, setShown] = useState(() => {
    try { return !!document.querySelector(`img[data-home-hero="${CSS.escape(src)}"]`) } catch { return false }
  })
  return (
    <div aria-hidden className="absolute inset-0 -z-10 pointer-events-none">
      <img src={src} alt="" decoding="async" fetchPriority="auto" onLoad={() => setShown(true)}
        ref={(el) => { if (el?.complete && el.naturalWidth > 0 && !shown) setShown(true) }}
        className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-200 ${shown ? 'opacity-100' : 'opacity-0'}`} />
      <div className="absolute inset-0 dark:hidden" style={{ background: REGION_HERO_FADE_LIGHT }} />
      <div className="absolute inset-0 hidden dark:block" style={{ background: REGION_HERO_FADE_DARK }} />
    </div>
  )
}
