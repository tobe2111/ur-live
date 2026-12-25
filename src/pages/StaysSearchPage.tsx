/**
 * 🛡️ 2026-05-18: 사용자 숙소 검색/목록 (PR 3/6).
 *
 * 필터: 지역 / 체크인-체크아웃 / 인원 / 가격대 / 숙소 타입 / 정렬
 * 🖥️ 2026-07-16 (대표 신고 "숙소 테마 안 맞음"): 다크 고정 → 라이트 기본 + dark: 대응(앱 테마 정합).
 *   + PC(lg+) 풀너비(pc-fullbleed) · 카드 그리드 확장(2→4열).
 */
import GroupBuyFeedCard from '@/pages/main-home/GroupBuyFeedCard'
import StayCurations from './stays/StayCurations'
import StaysNextOpen from './stays/StaysNextOpen'
import { stayRegionLabel } from '@/shared/stay-address'
import { DEAL_GRID_GAP } from '@/shared/deal-card-grid'
import { TicketStubIcon, StayLineIcon, PinIcon, PeopleIcon } from '@/components/icons/urdeal-icons'
import { MAP_VOUCHER_DEFS } from '@/pages/restaurant-map/voucher-types'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useTranslation } from '@/lib/i18n-lite'
import SEO from '@/components/SEO'
import { CONSUMER_SURFACE_SEO } from '@/shared/seo/consumer-surfaces'
import { Search, SlidersHorizontal, X } from 'lucide-react'
import { useStaysSearch } from '@/hooks/queries/useStaysSearch'
import { stayYmd } from '@/shared/stays-early'
import { stayDateText } from '@/shared/stay-day-prices'
import { STAYS_LIST, stayCardHref, stayDateChipLabel, onlyOneShown } from '@/shared/stays-list'
import { Select } from '@/components/ui/select'
import { stayListPrice } from '@/shared/stay-list-price'
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) } // 움직임 CSS 를 이 부품이 불러올 때 한 번 꽂는다 — 공유 모듈로 빼면 묶음기가 화면마다 청크를 하나 더 만든다(2026-11-02 실측)
// 🎬 2026-11-03 15차 ⑨ — 지역·숙소 종류 칩은 생길 때 톡 튀고, × 로 뺄 때 작아지며 사라진다.
// 🎬 2026-11-03 14차 ⑤ — 조건을 바꿔 결과가 새로 오면 카드가 위에서부터 차례로 떠오른다(첫 화면은 그대로 — 사진이 늦게 보이면 안 된다).
injectMotionCss('ur-m-staysearch', `@keyframes ur-ss-in { from { opacity: 0; transform: translateY(12px); } }.ur-ss-grid > *:nth-child(-n+8) { animation: ur-ss-in .4s cubic-bezier(.2,.9,.3,1) backwards; }.ur-ss-grid > *:nth-child(2) { animation-delay: 50ms; }.ur-ss-grid > *:nth-child(3) { animation-delay: 100ms; }.ur-ss-grid > *:nth-child(4) { animation-delay: 150ms; }.ur-ss-grid > *:nth-child(5) { animation-delay: 200ms; }.ur-ss-grid > *:nth-child(6) { animation-delay: 250ms; }.ur-ss-grid > *:nth-child(7) { animation-delay: 300ms; }.ur-ss-grid > *:nth-child(8) { animation-delay: 350ms; }@keyframes ur-ss-chip { 0% { opacity: 0; transform: scale(.6); } 60% { opacity: 1; transform: scale(1.08); } 100% { transform: none; } }.ur-ss-chip { animation: ur-ss-chip .32s cubic-bezier(.3,1.3,.5,1); }@media (prefers-reduced-motion: reduce){.ur-ss-grid > *,.ur-ss-chip{animation:none!important}}`)
/** 🎬 17차 ⑥ — 다시 시도 화살표 회전. */
const spinRetry = (e: React.MouseEvent<HTMLButtonElement>) => { try { if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return } catch { return } e.currentTarget.querySelector('svg')?.animate?.([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], { duration: 700, iterations: 2, easing: 'cubic-bezier(.4,0,.2,1)' }) }
/** 🎬 15차 ⑨ — 조건 칩을 뺄 때 작아지며 사라진 뒤 실제로 뺀다(동작 줄이기면 바로). */
function popOutThen(el: HTMLElement, done: () => void) {
  try { if (!el.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { done(); return } } catch { done(); return }
  el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.6)' }], { duration: 180, easing: 'ease-in', fill: 'forwards' }).finished.then(done, done)
}

/**
 * 📅 2026-10-19 — 달력은 이 파일 안에서 그린다(유어딜 세트와 같은 24 그리드 · 획 1.6 · 둥근 끝).
 *   lucide `Calendar`·`CalendarDays` 둘이 숙소 목록 첫 화면에 아이콘 묶음(br 10KB)을 끌고 왔다.
 *   공용 세트(urdeal-icons)에 넣으면 모든 화면 첫 페인트가 무거워지므로 여기만.
 */
function CalendarGlyph({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <rect x="3.8" y="5.2" width="16.4" height="15" rx="2.4" /><path d="M3.8 9.8h16.4M8.2 3.2v3.6M15.8 3.2v3.6" />
    </svg>
  )
}

// 📦 눌렀을 때만 받는다 — 첫 화면은 칩 글자만 있으면 된다.
const StayDateGuestPicker = lazy(() => import('./stay-detail/StayDateGuestPicker'))

const PROPERTY_TYPE_LABELS: Record<string, string> = {
  hotel: '호텔', motel: '모텔', pension: '펜션', guesthouse: '게스트하우스',
  resort: '리조트', glamping: '글램핑', house: '주택',
}

// 📅 2026-10-15: 한국 시간 — 종전 toISOString()(UTC)은 한국 0~9시에 체크인을 어제로 잡았다(shared/stays-early.ts).
function todayIso() { return stayYmd(0) }
function tomorrowIso() { return stayYmd(1) }

function buildQs(filters: Record<string, string | number>): string {
  const qs = new URLSearchParams()
  Object.entries(filters).forEach(([k, v]) => { if (v !== '' && v !== 0) qs.set(k, String(v)) })
  return qs.toString()
}

export default function StaysSearchPage() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const [showFilters, setShowFilters] = useState(false)
  /** 🗓️ 날짜·인원 칩은 숙소 상세와 같은 달력을 바로 띄운다(종전: 큰 검색 필터 창의 옛 날짜 칸). */
  const [picking, setPicking] = useState<'date' | 'guest' | null>(null)

  const gridShown = useRef(false) // 🎬 14차 ⑤ — 첫 결과는 움직이지 않는다
  const pastLink = (params.get('check_in') || '9') < todayIso() // 지난 날(오후 4시 뒤의 오늘 포함)이 붙은 링크는 첫날로
  const [filters, setFilters] = useState({
    region: params.get('region') || '',
    check_in: (!pastLink && params.get('check_in')) || todayIso(),
    check_out: (!pastLink && params.get('check_out')) || tomorrowIso(),
    guests: Number(params.get('guests')) || 2,
    property_type: params.get('property_type') || '',
    // 🛡️ 2026-05-18: 판매 모드 필터 — 'date' (날짜 지정) / 'voucher' (기간 무관) / '' (전체).
    sale_mode: params.get('sale_mode') || '',
    min_price: Number(params.get('min_price')) || 0,
    max_price: Number(params.get('max_price')) || 0,
    sort: params.get('sort') || 'recent',
  })

  // 🛡️ 2026-06-01 Tier2: 수동 load → React Query. queryQs 가 바뀔 때만 재요청.
  //   자동검색은 4개 필터(체크인/아웃/인원/정렬), 나머지는 '적용' 버튼에서 commit (기존 동작 유지).
  const [queryQs, setQueryQs] = useState(() => buildQs(filters))
  const { data: items = [], isLoading: loading, isError, refetch } = useStaysSearch(queryQs)

  /* 🏨 2026-09-24 (대표 문서 ④): 큐레이션 줄은 **아무 조건도 안 건 기본 진입**에서만 보인다.
     지역·타입·가격·판매모드를 건 사람은 "고른 결과"를 보러 온 것이라 그 위에 다른 제안을
     끼워 넣으면 방해가 된다(날짜·인원·정렬은 기본값이 늘 있으므로 판정에서 뺀다). */
  const curated = !filters.region && !filters.property_type && !filters.sale_mode && !filters.min_price && !filters.max_price

  useEffect(() => {
    setQueryQs(buildQs(filters))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.check_in, filters.check_out, filters.guests, filters.sort])

  function apply() {
    const next = new URLSearchParams()
    Object.entries(filters).forEach(([k, v]) => { if (v !== '' && v !== 0) next.set(k, String(v)) })
    setParams(next)
    setShowFilters(false)
    setQueryQs(buildQs(filters))
  }


  return (
    <div className={STAYS_LIST.root}>
      {/* 🏷️ 2026-07-20 (대표 — "숙소 공구 표현 맞나?"): '공구' 프레이밍 폐기(즉시판매 전환·명칭 SSOT) → '숙소'. */}
      <SEO title={CONSUMER_SURFACE_SEO['/stays'].title} description={CONSUMER_SURFACE_SEO['/stays'].description} url="/stays" />

      {/* Sticky Top Bar */}
      <div className={STAYS_LIST.bar}>
        <div className={STAYS_LIST.titleRow}>
          <Link to="/" className={STAYS_LIST.back}>←</Link>
          <h1 className={STAYS_LIST.h1}>
            <StayLineIcon size={17} />
            {t('map.voucher.stay', { defaultValue: '숙소' })}
          </h1>
          <button
            onClick={() => setShowFilters(true)}
            className={STAYS_LIST.filterBtn}
            aria-label="필터"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
        </div>

        {/* 🧭 2026-07-20 v2 (대표 신고 "카테고리 클릭하면 가끔 저절로 동네딜로 넘어감" 전수조사): 1차 수리가
            칩을 /map?category= 로 보냈는데, 홈 칩과 똑같이 생긴 칩이 동네딜 **지도**로 점프해 "저절로 동네딜"
            체감의 원인이 됨 → 홈 카테고리 필터(`/?category=`) 복귀로 정정(PC PcHomePage·모바일 지도 홈 둘 다
            ?category 초기화 지원). 라벨은 홈 카테고리와 SSOT 정합. 지도는 명시적 '지도에서 보기' 링크만. */}
        <div className={STAYS_LIST.chipRow}>
          {MAP_VOUCHER_DEFS.map((v) => {
            const active = v.key === 'stay_voucher'
            const Icon = v.icon
            return (
              <Link
                key={v.key}
                to={v.key === 'stay_voucher' ? '/stays' : v.key === 'all' ? '/' : `/?category=${v.key}`}
                aria-current={active ? 'page' : undefined}
                className={`${STAYS_LIST.chip} ${active ? STAYS_LIST.chipOn : STAYS_LIST.chipOff}`}
              >
                <Icon size={15} />
                {t(v.labelKey, { defaultValue: v.defaultLabel })}
              </Link>
            )
          })}
        </div>

        {/* Quick filters bar */}
        <div className={STAYS_LIST.quickRow}>
          <button onClick={() => setPicking('date')} className={STAYS_LIST.quick}>
            <CalendarGlyph className="w-3 h-3" /> {stayDateChipLabel(filters.check_in, filters.check_out)}
          </button>
          <button onClick={() => setPicking('guest')} className={STAYS_LIST.quick}>
            <PeopleIcon className="w-3 h-3" /> 성인 {filters.guests}명
          </button>
          {filters.region && (
            <button onClick={(e) => popOutThen(e.currentTarget, () => setFilters((f) => ({ ...f, region: '' })))} className="ur-ss-chip flex items-center gap-2 px-3 py-2 bg-blue-50 dark:bg-blue-500/20 text-blue-600 dark:text-blue-300 rounded-full text-[12px] whitespace-nowrap">
              <PinIcon className="w-3 h-3" /> {filters.region} ×
            </button>
          )}
          {filters.property_type && (
            <button onClick={(e) => popOutThen(e.currentTarget, () => setFilters((f) => ({ ...f, property_type: '' })))} className="ur-ss-chip flex items-center gap-2 px-3 py-2 bg-blue-50 dark:bg-blue-500/20 text-blue-600 dark:text-blue-300 rounded-full text-[12px] whitespace-nowrap">
              {PROPERTY_TYPE_LABELS[filters.property_type]} ×
            </button>
          )}
        </div>
      </div>

      {/* Results */}
      <div className={STAYS_LIST.results}>
        {loading ? (
          <div className="text-center py-20 text-gray-500 dark:text-gray-400 text-[15px]">검색 중...</div>
        ) : isError ? (
          // 🛡️ 2026-06-26 (소비자 감사 P0): fetch 실패를 '검색결과 없음'(재고 없음)으로 위장하지 않음 — 재시도.
          <div className="text-center py-20">
            <Search className="w-10 h-10 text-gray-400 dark:text-gray-600 mx-auto mb-3" />
            <p className="text-[15px] text-gray-600 dark:text-gray-300 mb-1">검색을 불러오지 못했어요</p>
            <p className="text-[12px] text-gray-500 dark:text-gray-500 mb-5">네트워크 상태를 확인해주세요.</p>
            {/* 🎬 2026-11-03 17차 ⑥ — 누르면 화살표가 한 바퀴 돌며 다시 불러오는 중임을 보여 준다(여러 번 누르지 않게). */}
            <button onClick={(e) => { spinRetry(e); refetch() }} className="px-5 h-10 rounded-lg text-[15px] font-bold bg-brand text-white inline-flex items-center gap-2"><svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5" /></svg>다시 시도</button>
          </div>
        ) : items.length === 0 ? (
          // 🧭 2026-07-20 (대표 — 빈 화면이 막다른 골목): 차가운 '검색 결과 없음' → 안내 + 다른 딜 CTA.
          <div className="text-center py-20">
            <Search className="w-10 h-10 text-gray-400 dark:text-gray-600 mx-auto mb-3" />
            <p className="text-[15px] font-bold text-gray-700 dark:text-gray-200 mb-1">{stayDateText(filters.check_in)}에는 빈 숙소가 없어요</p>
            <p className="text-[12px] text-gray-500 dark:text-gray-400 mb-5">날짜나 인원을 바꿔 보세요.</p>
            <button onClick={() => setPicking('date')} className="px-5 py-2 rounded-full bg-brand text-white text-[15px] font-bold">날짜 바꾸기</button>
            <Link to="/map" className="block mt-8 text-[13px] font-medium text-gray-500 dark:text-gray-400">지도에서 동네딜 보기 →</Link>
          </div>
        ) : items.some((s) => s.next_check_in) ? (
          <StaysNextOpen items={items} checkIn={filters.check_in} checkOut={filters.check_out} guests={filters.guests} onPickDates={() => setPicking('date')} />
        ) : (
          // 🖥️ 2026-07-16 (풀너비): 모바일 1열 → PC 최대 4열(교환권 그리드와 정합).
          /* 🏨 2026-09-03 (대표 "여기 UI도 통일화 해야지"): 숙소 목록도 **홈과 같은 카드**로.
             이 화면은 네 번째 카드 세대였다 — 테두리 카드 + hover 그림자 + 사진 위 배지 2개
             (숙소타입·앰버 별) + 편의시설 pill + 구분선 가격. 같은 서비스가 화면마다 다른 카드를
             쓰면 반드시 갈린다(홈 섹션↔피드, 유어샵에 이어 네 번째).

             ⚠️ 옮기면서 **줄인 것**을 밝힌다:
               · 숙소타입·성급 → 사진 위 배지에서 **본문 맨 위 한 줄**로(사진을 가리지 않는다 —
                 2026-08-31 "할인율이 사진 안으로 들어가면 안돼" 와 같은 자리 규칙).
               · 편의시설 pill 3개 → **뺐다**. 카드에서 고르는 기준이 아니고(세 개가 다 '무료 주차·
                 와이파이·조식' 이라 변별력이 없다) 상세에 전부 있다.
             `/1박~` 표기는 카드가 `stay_voucher` 카테고리로 이미 처리한다(단위가 빠지면 뜻이 달라진다). */
          <>
          {curated && <StayCurations items={items} checkIn={filters.check_in} checkOut={filters.check_out} guests={filters.guests} />}
          {!(curated && onlyOneShown(items)) && <div key={JSON.stringify(filters)} ref={(el) => { if (el) queueMicrotask(() => { gridShown.current = true }) }} className={`grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 ${DEAL_GRID_GAP}${gridShown.current ? ' ur-ss-grid' : ''}`}>
            {items.map((s, i) => {
              const typeLabel = s.property_type ? (PROPERTY_TYPE_LABELS[s.property_type] || s.property_type) : ''
              const starLabel = s.star_rating ? `${s.star_rating}성급` : ''
              return (
                <GroupBuyFeedCard
                  key={s.id}
                  p={{
                    id: s.id,
                    name: s.name,
                    price: s.price_from ?? 0, original_price: stayListPrice(s.price_from, 1, s) ?? undefined,
                    image_url: s.image_url || '',
                    category: 'stay_voucher',
                    // 📍 상세와 같은 SSOT — 카드가 "강원 속초시" 라 해 놓고 상세가 "양양군" 이면
                    //    같은 숙소가 두 지역에 있는 것처럼 보인다(라이브 50건 중 12건이 그 상태였다).
                    restaurant_address: stayRegionLabel(s.region_sido, s.region_sigungu, s.address),
                    avg_rating: s.avg_rating ?? undefined,
                    review_count: s.review_count ?? undefined,
                    dominant_color: s.dominant_color ?? null,  // 🎨 없으면 카드가 모든 숙소 색을 다시 뽑아 서버로 보낸다(2026-10-19 실측 — 방문마다 POST 2회)
                  } as never}
                  /* ⚡ 2026-10-17 큐레이션 줄이 없을 때(필터 적용)만 격자 첫 줄 두 장이 첫 화면이다. */
                  aboveFold={!curated && i < 2}
                  flags={
                    (typeLabel || starLabel) ? (
                      <p className="text-[12px] font-medium leading-none mb-1 text-gray-900 dark:text-gray-100">
                        {[typeLabel, starLabel].filter(Boolean).join(' · ')}
                      </p>
                    ) : null
                  }
                  /* 🔗 날짜·인원을 반드시 이어 보낸다 — 빠지면 상세가 오늘 날짜로 다시 잡아 요금이 달라진다. */
                  to={stayCardHref(s.id, filters.check_in, filters.check_out, filters.guests)}
                />
              )
            })}
          </div>}
          </>
        )}
      </div>

      {picking && (
        <Suspense fallback={null}>
          <StayDateGuestPicker only={picking} checkIn={filters.check_in} checkOut={filters.check_out} guests={filters.guests} onClose={() => setPicking(null)}
            onApply={(v) => {
              setFilters((f) => ({ ...f, check_in: v.checkIn, check_out: v.checkOut, guests: v.guests }))
              const p = new URLSearchParams(params); p.set('check_in', v.checkIn); p.set('check_out', v.checkOut); p.set('guests', String(v.guests)); setParams(p, { replace: true })
            }} />
        </Suspense>
      )}

      {/* Filters Modal */}
      {showFilters && (
        <div
          className="fixed inset-0 z-[10600] flex items-end sm:items-center justify-center ur-veil p-2 sm:p-4"
          onClick={() => setShowFilters(false)}
          role="presentation"
        >
          <div className="ur-glass w-full sm:max-w-md ur-pop-card max-h-[90dvh] overflow-y-auto ur-dialog-in" onClick={(e) => e.stopPropagation()}>
            <div className="sticky top-0 bg-white dark:bg-[#11141C] flex items-center justify-between px-5 py-4 border-b border-gray-100 dark:border-[#2C2F35]">
              <h3 className="text-[15px] font-bold">검색 필터</h3>
              <button onClick={() => setShowFilters(false)} aria-label="닫기" className="p-2 rounded hover:bg-gray-100 dark:hover:bg-white/[0.06]"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label className="block text-[12px] font-medium text-gray-700 dark:text-gray-300 mb-2">지역</label>
                <input
                  type="text"
                  value={filters.region}
                  onChange={(e) => setFilters({ ...filters, region: e.target.value })}
                  placeholder="서울 / 제주 / 부산 등"
                  className="w-full px-3 py-2 bg-gray-50 dark:bg-[#1D1F29] border border-line rounded-lg text-[15px] text-gray-900 dark:text-white focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-gray-700 dark:text-gray-300 mb-2">숙소 타입</label>
                <div className="grid grid-cols-4 gap-2">
                  {Object.entries(PROPERTY_TYPE_LABELS).map(([v, l]) => (
                    <button key={v} onClick={() => setFilters({ ...filters, property_type: filters.property_type === v ? '' : v })}
                      className={`p-2 rounded-lg text-[12px] font-medium ${filters.property_type === v ? 'bg-brand text-white' : 'bg-gray-100 dark:bg-[#1D1F29] text-gray-700 dark:text-gray-300'}`}>
                      {l}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-gray-700 dark:text-gray-300 mb-2">판매 방식</label>
                <div className="grid grid-cols-3 gap-2">
                  {/* 🎨 2026-09-03: 이모지 → 선 아이콘 · 선택은 **브랜드 블루**(구 로즈 `bg-brand` 잔재).
                      아이콘 컨셉은 유어딜 아이콘 세트(선/면) — 유틸리티만 lucide. */}
                  {([
                    { v: '', l: '전체', Icon: null },
                    { v: 'date', l: '날짜 지정', Icon: CalendarGlyph },
                    { v: 'voucher', l: '숙소 이용권', Icon: TicketStubIcon },
                  ] as const).map((m) => (
                    <button key={m.v} type="button"
                      onClick={() => setFilters({ ...filters, sale_mode: m.v })}
                      className={`inline-flex items-center justify-center gap-1 p-2 rounded-lg text-[12px] font-medium ${filters.sale_mode === m.v ? 'bg-brand text-white' : 'bg-gray-100 dark:bg-[#1D1F29] text-gray-700 dark:text-gray-300'}`}>
                      {m.Icon && <m.Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
                      {m.l}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-gray-700 dark:text-gray-300 mb-2">정렬</label>
                <Select value={filters.sort} onChange={(e) => setFilters({ ...filters, sort: e.target.value })} className="w-full px-3 py-2 bg-gray-50 dark:bg-[#1D1F29] border border-line rounded-lg text-[15px] text-gray-900 dark:text-white">
                  <option value="recent">최신 등록</option>
                  <option value="price_asc">가격 낮은순</option>
                  <option value="price_desc">가격 높은순</option>
                  <option value="rating">평점 높은순</option>
                </Select>
              </div>
              <button onClick={apply} className="w-full py-3 bg-brand text-white text-[15px] font-bold rounded-lg hover:bg-brand">검색</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
