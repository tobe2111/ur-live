/**
 * 🛡️ 2026-05-18: 사용자 숙소 상세 + 예약 (PR 3/6).
 *
 * - 헤더 이미지 + 정보 + 위치 + 평점
 * - 객실 목록 (가용/가격/총액 자동 계산)
 * - 객실 선택 → 게스트 정보 입력 → 예약 생성 → /checkout 으로 이동
 */
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { stayDetailTitle } from '@/shared/seo/detail-title'
import { stayMetaDescription } from '@/shared/seo/stay-description'
import { StayLineIcon } from '@/components/icons/urdeal-icons'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import api from '@/lib/api'
import SEO from '@/components/SEO'
import StayStickyBar from './stay-detail/StayStickyBar'
import FcfsApplyBlock from '@/features/group-buy/FcfsApplyBlock'
import { useFcfsDetail } from '@/features/group-buy/useFcfsDetail'
import { SectionTitle, propertyTypeLabel, StayReviews, StayPolicyInfo } from './stay-detail/StayInfoSections'
import StayRoomPicker from './stay-detail/StayRoomPicker'
import { stayListPrice } from '@/shared/stay-list-price'
import { addYmd, mergeStayDayPrices, nearestOpen, stayNextOpenText } from '@/shared/stay-day-prices'
import { onlyRoomId, stayPickParam, readStayPick } from './stay-detail/stay-pick'
import SimilarStays from './stay-detail/SimilarStays'
import DetailGallery from './group-buy/DetailGallery'; import { detailGalleryImages, STAY_GALLERY_MAX } from '@/shared/detail-hero-image'
import StoreShortsPill from './group-buy/StoreShortsPillLazy'
import DetailTitleHeader from './group-buy/DetailTitleHeader'
import DetailBreadcrumb, { stayCrumbs } from '@/components/deal/DetailBreadcrumb'
import DetailFloatingHeader from '@/components/deal/DetailFloatingHeader'
import StayDatePicker from './stay-detail/StayDatePicker'; import type { DayPrice } from './stay-detail/StayDateGuestPicker'
import AmenityGrid from './stay-detail/AmenityGrid'; import { parseAmenities } from './stay-detail/amenity-grid'
import { stayAddressLine, stayRegionLabel } from '@/shared/stay-address'
// 🏨 첫 화면의 치수 클래스는 워커(`stay-detail-ssr-body`)와 **같은 상수**를 쓴다 — 두 벌이면 갈린다.
import { STAY_HEAD, STAY_PAGE_ROOT, STAY_GRID, STAY_BAND } from '@/shared/stay-head'; import StayHeadCard from './stay-detail/StayHeadCard' // 🏨 폰 머리 = 이용권 머리
import RedeemHowTo from './group-buy/RedeemHowTo'; import { STAY_STEPS, STAY_FALLBACK_LABEL, STAY_REDEEM_FALLBACK, STAY_SELF_STEPS, STAY_SELF_LABEL, STAY_SELF_FALLBACK } from './stay-detail/stay-howto'; import { isSelfCheckIn } from './stay-detail/stay-guide' // 🏨 이용 방법 = 이용권 상세와 같은 그림·움직임(그 부품은 이미 이 화면 묶음에 있어 늦게 불러오면 오히려 커진다 — 실측)
import DetailSectionTabs from './group-buy/DetailSectionTabs'; import { stayTabs } from './stay-detail/stay-tabs' // 📑 이용권 상세와 같은 구역 탭
import StayBookingPanel, { cancellationLabel } from './stay-detail/StayBookingPanel'; import StayPcActions from './stay-detail/StayPcActions' // 🏨 PC 찜·담기·공유(폰 머리는 lg:hidden)
import BrandLoader from '@/components/brand/BrandLoader'; import { useOwnerManage, OwnerManageBar, OwnerManageCard } from '@/components/deal/useOwnerManage'
import { peekWarmStay, stayDetailRequest } from './stays/stay-detail-warm'
import { type StayDetail, type AvailRoom, todayIso, tomorrowIso } from './stay-detail/stay-detail-types' // 🏨 합치기 1단계 — 분리
import { useSafeBack } from '@/hooks/useSafeBack'
import { storeAffiliateRef } from '@/utils/affiliate-track'; import { readAffiliateRef } from '@/utils/affiliate-ref-store'
import { useProductViewBeacon } from '@/hooks/useProductViewBeacon'; import { trackFunnel } from '@/lib/funnel'
import { splitStayIntro } from './stay-detail/stay-intro-sections' // 🏡 2026-12-21 소개 탭 — 부품은 아래 lazy(화면 아래쪽 · 첫 화면 무게 예산)
import SellThisCard from '@/components/seeding/SellThisCard' // 🏨 ③ 이용권 상세와 같은 '팔아보기' 한 줄

// 🗺️ 2026-07-21 (대표 "숙소 카카오맵 연결 무조건 되게"): 딜 상세와 동일한 잠금 lazy 패턴 —
//   IntersectionObserver 게이트(RestaurantMiniMap 내부)라 스크롤 도달 전 Kakao SDK 0 fetch.
const RestaurantMiniMap = lazy(() => import('@/components/RestaurantMiniMap'))
// 📦 2026-12-23: 예약 창은 객실을 고를 때 받는다 — 첫 화면에 실을 이유가 없다.
const loadBookingModals = () => import('./stay-detail/StayBookingModals')
const BookingModal = lazy(() => loadBookingModals().then((x) => ({ default: x.BookingModal })))
const MultiBookingModal = lazy(() => loadBookingModals().then((x) => ({ default: x.MultiBookingModal })))
const StayIntroTabs = lazy(() => import('./stay-detail/StayIntroTabs'))
import CreatorContentLazy from './group-buy/creator-content/CreatorContentLazy' // 🎬 2026-11-04 '다녀온 사람들' — 이용권 상세와 같은 칸(lazy 경계는 그 파일)


// 🏨 2026-07-21 (대표 "시설 아이콘이 점으로만 뜸"): 시드가 시설을 **한글**(무료 주차/와이파이/조식 등)로
//   저장하는데 기존 매핑은 영문 키(wifi/parking)만 알아 매칭 실패 → 점(•) 폴백. 한글/영문 **키워드 매칭**으로
//   교체(부분일치) — 시드/수기/미래 표현 다 인식. 미매칭도 점 대신 체크 아이콘(설정된 시설로 보이게).

// 🏨 2026-07-20 (숙소 상세 SSR/OG): worker 가 __SSR_INITIAL_STAYDETAIL__ 로 주입한 payload 를
//   첫 렌더에 동기 소비 → 로더 1프레임 생략(정체성 id 일치 검증 — SPA 로 다른 숙소 이동 시 오소비 방지).
function readStaySeed(productId: number): StayDetail | null {
  try {
    const el = document.getElementById('__SSR_INITIAL_STAYDETAIL__')
    if (!el?.textContent) return null
    const p = (JSON.parse(el.textContent) as { data?: { product?: StayDetail } })?.data?.product
    if (p && Number(p.id) === productId) return p
  } catch { /* 아래 데운 값으로 */ }
  // 🏨 2026-10-15: 목록에서 손가락이 닿을 때 데워 둔 값(`stay-detail-warm`) — 있으면 로더 없이 바로 그린다.
  const w = peekWarmStay(productId)?.data?.product as StayDetail | undefined
  return w && Number(w.id) === productId ? w : null
}

/** 🏨 2026-12-12 메타 설명의 객실 최저가 — 서버 `buildStayDetailMeta` 와 같은 입력(상세 응답 `data.rooms`). */
function readStaySeedRooms(productId: number): unknown {
  try {
    const el = document.getElementById('__SSR_INITIAL_STAYDETAIL__')
    const d = el?.textContent ? (JSON.parse(el.textContent) as { data?: { product?: { id?: unknown }; rooms?: unknown } })?.data : undefined
    if (d && Number(d.product?.id) === productId) return d.rooms
  } catch { /* 아래 데운 값으로 */ }
  const w = peekWarmStay(productId)?.data
  return w && Number((w.product as { id?: unknown } | undefined)?.id) === productId ? w.rooms : undefined
}

export default function StayDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const goBack = useSafeBack('/')
  const [params, setParams] = useSearchParams()
  const productId = Number(id)
  useProductViewBeacon(productId) // 🏨 2026-11-04 조회수 — 이용권 상세와 같은 훅(사장님 분석·인기순이 숙소만 0이었다)
  // 🏪 2026-10-19: 주인이 보면 예약 자리에 [관리하기](이용권·쇼핑과 같은 훅 — 판정은 구매 차단과 같은 서버 함수).
  const { isOwner: own, openManage, sheet: ownerSheet } = useOwnerManage(productId, !!localStorage.getItem('user_id') || !!localStorage.getItem('uid'), 'stay')
  const heroRef = useRef<HTMLDivElement | null>(null)
  // 🎯 2026-10-27 (대표 "통일할 건 통일"): 숙소도 추첨 상품이면 이용권 상세와 같은 응모 칸 + 하단 [응모하기].
  const fcfs = useFcfsDetail(productId)
  const [stay, setStay] = useState<StayDetail | null>(() => readStaySeed(productId))
  const [seoRooms, setSeoRooms] = useState<unknown>(() => readStaySeedRooms(productId))
  const [loading, setLoading] = useState(() => !readStaySeed(productId))
  const [rooms, setRooms] = useState<AvailRoom[]>([])
  const [roomsLoading, setRoomsLoading] = useState(false); const [roomsTried, setRoomsTried] = useState(false) // 📐 첫 객실 조회가 끝났나 — 머리의 가격 줄 자리 예약(StayHeadCard)

  // 🏡 2026-12-21 숙소 점검: 지난 날짜가 붙은 옛 링크는 오늘로 — 종전엔 지난 날짜에 가격을 보여 주고 '예약하기'에서야 거절됐다.
  const pastLink = (params.get('check_in') || '9') < todayIso()
  const [checkIn, setCheckIn] = useState((!pastLink && params.get('check_in')) || todayIso())
  const [checkOut, setCheckOut] = useState((!pastLink && params.get('check_out')) || tomorrowIso())
  const [guests, setGuests] = useState(Number(params.get('guests')) || 2)

  const [bookingOpen, setBookingOpen] = useState(false)
  const [selectedRoom, setSelectedRoom] = useState<AvailRoom | null>(null)

  // 🛡️ 2026-05-19: 다객실 한 결제 — 객실 ID → 수량 map.
  const [cartQty, setCartQty] = useState<Record<number, number>>({})
  const [multiBookingOpen, setMultiBookingOpen] = useState(false)
  // 🛒 2026-12-23: 이용권과 같은 두 단계를 센다 — 숙소는 조회도 예약 누름도 안 세어져 손님이 어디서 그만두는지 안 보였다.
  useEffect(() => { if (productId > 0) trackFunnel('product_viewed', { p: productId }) }, [productId])
  useEffect(() => { if (bookingOpen || multiBookingOpen) trackFunnel('buy_clicked', { p: productId }) }, [bookingOpen, multiBookingOpen, productId])

  // 🛡️ 2026-05-18: 인플 referral — URL ?ref=USER_ID 유지.
  const referrerId = params.get('ref') || params.get('aff') || readAffiliateRef()?.ref || '' // 🏨 ③ 유어샵 담기(?aff)·24시간 저장값도 — 이용권과 같은 꼬리표
  useEffect(() => { storeAffiliateRef(params.get('aff') || params.get('ref')) }, [params])

  // 판매 모드 탭 (both 일 때만 사용자 선택).
  const [activeMode, setActiveMode] = useState<'date' | 'voucher'>(
    (params.get('mode') as 'date' | 'voucher') || 'date'
  )

  // voucher 모드 입력.
  const [voucherType, setVoucherType] = useState<'weekday' | 'weekend'>('weekday')
  const [voucherNights, setVoucherNights] = useState(1)

  /**
   * 🗓️ 달력에 채울 **석 달치** 날짜별 요금. 예약 조회(availability)는 고른 기간만 주므로,
   *   달력을 채우려면 넓은 범위로 한 번 더 물어야 한다. 실패하면 빈 배열 → 달력은 요금 없이 뜬다
   *   (모르는 값을 "최저가"처럼 지어내지 않는다).
   */
  const [dayPrices, setDayPrices] = useState<DayPrice[]>([])
  useEffect(() => {
    if (!Number.isFinite(productId)) return
    const from = todayIso()
    const to = new Date(); to.setDate(to.getDate() + 92)
    const toIso = `${to.getFullYear()}-${String(to.getMonth() + 1).padStart(2, '0')}-${String(to.getDate()).padStart(2, '0')}`
    api.get(`/api/group-buy/stays/${productId}/availability?check_in=${from}&check_out=${toIso}`)
      .then((r) => {
        const rooms = (r.data?.data?.rooms || []) as AvailRoom[]
        setDayPrices(mergeStayDayPrices(rooms))
      })
      .catch(() => setDayPrices([]))
  }, [productId])

  useEffect(() => {
    if (!Number.isFinite(productId)) { navigate('/stays'); return }
    stayDetailRequest(productId)
      .then((body) => {
        if (body?.success) { const sp = body.data?.product as StayDetail; setStay(sp); setSeoRooms(body.data?.rooms) // 🏨 2026-11-04 이용권 상세와 같은 기록 — 구매 흐름(조회) · 최근 본
          import('@/lib/web-vitals-report').then((m) => m.reportFunnel('view', productId)).catch(() => { /* silent */ }); import('@/components/group-buy/recently-viewed').then((m) => m.recordRecentlyViewed({ id: sp.id, name: sp.restaurant_name || sp.name, image_url: sp.image_url, restaurant_name: sp.restaurant_name, price: (sp as { price?: number }).price })).catch(() => { /* silent */ }) } // 📦 늦게 불러온다 — 첫 화면 무게(stayDetail 예산)에 안 들어가게
        // 🏨 2026-07-20 (숙소 상세 SSOT 안전판): stay_info 미보유 stay_voucher(구형 딜 등)는
        //   죽은 화면 대신 일반 딜 상세로 폴백 — canonicalDetailPath 가 숙소를 /stays 로 보내는
        //   단방향 정규화의 역방향 안전판(딜 상세는 숙소로 재리다이렉트 안 하므로 루프 0).
        else navigate(`/pass/${productId}?nostay=1`, { replace: true }) // 🩸 2026-11-03 `nostay` — /pass 가 숙소를 /stays 로 보내므로(②) 표시 없이 보내면 둘이 서로를 끝없이 보낸다
      })
      .catch((err) => {
        const st = (err as { response?: { status?: number } }).response?.status
        if (st && st >= 400 && st < 500) navigate(`/pass/${productId}?nostay=1`, { replace: true }) // 🩸 2026-12-23 내린 숙소: 표시가 없어 /pass 와 끝없이 주고받았다(라이브 20초에 요청 100번 넘게)
      })
      .finally(() => setLoading(false))
  }, [productId, navigate])

  useEffect(() => {
    if (!Number.isFinite(productId)) return
    setRoomsLoading(true)
    // 🛡️ 2026-05-18: ref 도 함께 전송 → backend 가 할인 가격 계산.
    const refQs = referrerId ? `&ref=${encodeURIComponent(referrerId)}` : ''
    api.get(`/api/group-buy/stays/${productId}/availability?check_in=${checkIn}&check_out=${checkOut}&guests=${guests}${refQs}`)
      .then((r) => { if (r.data?.success) setRooms(r.data.data.rooms || []) })
      .catch(() => setRooms([]))
      .finally(() => { setRoomsLoading(false); setRoomsTried(true) })
    const p = new URLSearchParams(params)
    p.set('check_in', checkIn); p.set('check_out', checkOut); p.set('guests', String(guests))
    if (referrerId) p.set('ref', referrerId)
    if (activeMode === 'voucher') p.set('mode', 'voucher')
    setParams(p, { replace: true })
  }, [productId, checkIn, checkOut, guests, referrerId, activeMode]) // eslint-disable-line

  // 🔐 2026-12-23: 예약 정보를 다 적은 뒤에야 로그인으로 보내던 순서를 뒤집었다. 고른 객실은 주소(`pick`)로 들고 갔다가 돌아와 예약 창을 연다.
  const openBooking = (cart: Record<number, number>) => {
    const picked = rooms.filter((r) => (cart[r.room_id] || 0) > 0)
    if (picked.length === 1 && cart[picked[0].room_id] === 1) { setSelectedRoom(picked[0]); setBookingOpen(true) } else if (picked.length) setMultiBookingOpen(true)
  }
  const goLogin = () => {
    const p = new URLSearchParams(params); p.set('pick', stayPickParam(cartQty))
    navigate(`/login?returnUrl=${encodeURIComponent(`/stays/${productId}?${p.toString()}`)}`)
  }
  const hasPick = Object.values(cartQty).some((q) => q > 0)
  useEffect(() => { if (hasPick) void loadBookingModals().catch(() => { /* 누를 때 다시 받는다 */ }) }, [hasPick])
  const startBooking = () => { if (localStorage.getItem('user_id')) openBooking(cartQty); else goLogin() }
  const onlyRoom = onlyRoomId(rooms, guests)
  useEffect(() => { if (rooms.length === 1) setCartQty(onlyRoom ? (q) => (q[onlyRoom] ? q : { [onlyRoom]: 1 }) : {}) }, [rooms.length, onlyRoom])
  const pick = params.get('pick')
  useEffect(() => {
    if (!pick || !rooms.length || !localStorage.getItem('user_id')) return
    const cart = readStayPick(pick, rooms)
    setCartQty(cart); openBooking(cart)
    const p = new URLSearchParams(params); p.delete('pick'); setParams(p, { replace: true })
  }, [pick, rooms]) // eslint-disable-line

  const nights = Math.max(1, Math.round((new Date(checkOut).getTime() - new Date(checkIn).getTime()) / 86400000))
  // 🏨 2026-10-31 공통 시설 + 객실 시설(셀러 폼은 둘을 나눠 저장한다) — 그리드는 둘을 합쳐 판정한다.
  const introSections = splitStayIntro(stay?.description_full)
  const amenitiesArr: string[] = [...parseAmenities(stay?.amenities), ...parseAmenities((stay as { room_amenities?: string | null } | null)?.room_amenities)]

  // 🖼️ 2026-12-20: 대표 사진 + 객실 사진 + 상세 이미지 — 서버 첫 화면과 **같은 함수·같은 상한**(종전엔 여기만 따로 세서 대표 사진만 나왔다).
  const galleryImages: string[] = stay ? detailGalleryImages(stay, STAY_GALLERY_MAX) : []
  // 🖼️ 2026-08-19: 스와이프/화살표/도트 상태는 전부 `DetailGallery`(공용) 안으로 옮겼다 —
  //   숙소만 자체 갤러리를 갖고 있어서 이용권 상세 개편이 여기 안 닿던 문제의 근본 수리.

  // 🚑 2026-07-10 (로딩 전수조사 — 로더 전면 통일) + 2026-07-20 테마 정합: 테마-가변 BrandLoader.
  if (loading) return <BrandLoader fullScreen />
  if (!stay) return <div className="min-h-[100dvh] bg-warm text-gray-900 dark:text-white flex items-center justify-center">숙소를 찾을 수 없습니다</div>

  // 🎨 2026-07-20 (대표 — "테마 설정이 제대로 안된 것 같아" + "PC 버전으로는 보여지지가 않네"):
  //   하드코딩 다크(#11141C) 전면 → 라이트-first + dark: variants(소비자 토글 표면 정합).
  //   PC(lg+)는 pc-fullbleed 등재 + [좌 콘텐츠 / 우 sticky 예약 박스] 2단(딜 상세와 동일 패턴).
  //   선택자/탭은 JSX const 로 1회 정의해 모바일 인라인 + PC 아사이드 두 위치에 렌더(상태 공유).
  const isVoucherMode = stay.sale_mode === 'voucher' || (stay.sale_mode === 'both' && activeMode === 'voucher')
  // 🚫 객실이 있는데 전부 찼다. 객실 목록이 비어 온 것(조회 실패 포함)은 찼다고 단정하지 않는다.
  const soldOut = roomsTried && !isVoucherMode && rooms.length > 0 && !rooms.some((r) => r.available)
  // 🗓️ 2026-12-24 모두 찼으면 같은 박수로 비는 가장 가까운 날을 알려 준다. 인원만 넘친 것은 만실이 아니다(날짜를 바꿔도 안 풀린다).
  const openHit = soldOut ? nearestOpen(dayPrices, checkIn, nights) : null
  const nextOpen = openHit && openHit.checkIn !== checkIn ? { ...openHit, nights } : null
  const goNextOpen = (ci: string) => { setCheckIn(ci); setCheckOut(addYmd(ci, nights)) }
  const cartItems = rooms.filter((r) => (cartQty[r.room_id] || 0) > 0)
  const cartTotalQty = cartItems.reduce((s, r) => s + (cartQty[r.room_id] || 0), 0)
  const cartSubtotal = cartItems.reduce((s, r) => s + r.total_price * (cartQty[r.room_id] || 0), 0)
  // 🏨 담기 전 하단 바가 말할 값 — 팔 수 있는 객실 중 최저 총액. 하나도 없으면 null(바 미렌더).
  const sellableRooms = rooms.filter((r) => r.available && r.total_price > 0)
  const minRoomPrice = sellableRooms.length ? Math.min(...sellableRooms.map((r) => r.total_price)) : null
  // 🏷️ 2026-12-23 (대표 "할인 모습이 안나오네?"): 정가는 기본 1박 값일 때만 — 규칙은 shared/stay-list-price.
  const listPriceOf = (r: { total_price: number; nights: number }) => stayListPrice(r.total_price, r.nights, stay)
  const minRoom = sellableRooms.find((r) => r.total_price === minRoomPrice)
  const minListPrice = minRoom ? listPriceOf(minRoom) : null
  const cartListPrice = cartItems.length > 0 && cartItems.every((r) => listPriceOf(r)) ? cartItems.reduce((s, r) => s + (listPriceOf(r) || 0) * (cartQty[r.room_id] || 0), 0) : null
  const roomsPriceLabel = isVoucherMode ? `숙소 이용권 ${voucherNights}박` : `${nights}박 총액`

  const modeTabs = stay.sale_mode === 'both' ? (
    <div className="flex gap-2">
      {[
        { v: 'date' as const, label: '날짜 지정 예약' },
        { v: 'voucher' as const, label: '숙소 이용권 (날짜 협의)' },
      ].map((m) => (
        <button
          key={m.v}
          type="button"
          onClick={() => setActiveMode(m.v)}
          className={`flex-1 py-2 rounded-lg text-[12px] font-medium transition-colors ${
            activeMode === m.v
              ? 'bg-brand text-white'
              : 'bg-gray-100 dark:bg-white/[0.06] text-gray-500 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-white/[0.1]'
          }`}
        >{m.label}</button>
      ))}
    </div>
  ) : null

  const inputCls = 'w-full px-3 py-2 bg-white dark:bg-[#1D1F29] border border-gray-300 dark:border-[#2C2F35] rounded-lg text-[15px] text-gray-900 dark:text-white'
  /* 🩸 2026-09-14: 날짜 모드는 `FieldCard` 가 표면을 맡으므로 래퍼가 **껍데기**다(트리거 테두리만
     걷고 여기를 남겼더니 화면엔 상자가 두 겹이었다 — 유닛은 초록이고 렌더해 보고서야 보였다).
     ⚠️ 이용권 모드는 자체 표면이 없어 카드 유지. 경위: docs/design/stay-detail-booking-card-2026-09.md */
  const selectorBox = (
    <div className={isVoucherMode
      ? 'rounded-2xl p-5'
      : ''}>
      {isVoucherMode ? (
        <>
          {/* voucher 모드: 평일/주말 + 박수 */}
          <div className="grid grid-cols-2 gap-2 mb-2">
            {!stay.voucher_weekend_only && (
              <button onClick={() => setVoucherType('weekday')}
                className={`p-3 rounded-lg text-[12px] font-medium ${voucherType === 'weekday' ? 'bg-brand text-white' : 'bg-gray-100 dark:bg-[#1D1F29] text-gray-600 dark:text-gray-300'}`}>
                평일권 (월-목)
              </button>
            )}
            {!stay.voucher_weekday_only && (
              <button onClick={() => setVoucherType('weekend')}
                className={`p-3 rounded-lg text-[12px] font-medium ${voucherType === 'weekend' ? 'bg-amber-500 text-white' : 'bg-gray-100 dark:bg-[#1D1F29] text-gray-600 dark:text-gray-300'}`}>
                주말권 (금-토)
              </button>
            )}
          </div>
          <div>
            <label className="block text-[12px] font-medium text-gray-500 dark:text-gray-400 mb-1">박수</label>
            <input type="number" min={1} max={7} value={voucherNights}
              onChange={(e) => setVoucherNights(Math.max(1, Math.min(7, Number(e.target.value) || 1)))}
              className={inputCls} />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-gray-500 dark:text-gray-400 mb-1 mt-2">인원</label>
            <input type="number" min={1} max={20} value={guests}
              onChange={(e) => setGuests(Number(e.target.value) || 1)}
              className={inputCls} />
          </div>
          <p className="text-[12px] text-gray-500 dark:text-gray-400 mt-2">
            결제한 뒤 매장에 전화·문자로 날짜를 잡아요. 유효기간 {stay.voucher_validity_days || 180}일 안에는 쓰기 전이면 전액 환불돼요. 유효기간이 지나면 이용한 것으로 처리돼요(환불 없음).
          </p>
          {stay.house_rules && <p className="text-[12px] text-gray-700 dark:text-gray-200 mt-1 whitespace-pre-line">이용 안내: {stay.house_rules}</p>}
        </>
      ) : (
        <>
          {/* 🏨 2026-08-19 (대표 — "nol 처럼 숙소 일자 정하는 UI"): `<input type="date">` 두 개(=OS 기본
              피커)를 야놀자식 [기간·인원 트리거 → 달력/스테퍼 패널]로 교체. 며칠 묵는지와 그날 요금을
              한 화면에서 고른다. 날짜별 요금은 서버가 준 값만 쓴다(없으면 표시 안 함). */}
          <StayDatePicker
            checkIn={checkIn}
            checkOut={checkOut}
            guests={guests}
            dayPrices={dayPrices}
            maxGuests={rooms.reduce((m, r) => Math.max(m, r.max_guests || 0), 0) || 20}
            baseGuests={rooms.reduce((m, r) => Math.max(m, r.base_guests || 0), 0) || undefined}
            checkInTime={stay.check_in_time}
            checkOutTime={stay.check_out_time}
            onApply={({ checkIn: ci, checkOut: co, guests: g }) => { setCheckIn(ci); setCheckOut(co); setGuests(g) }}
          />
          {/* 🩸 2026-09-14: "N박 · 체크인 … / 체크아웃 …" 한 줄을 지웠다 — 박수는 카드 배지가,
              시각은 카드 각주가 말한다. 두 자리에서 말하면 한쪽만 고쳐져 어긋난다(대표 지적 ④). */}
        </>
      )}
    </div>
  )

  return (
    <div className={STAY_PAGE_ROOT}>
      {/* 🏷️ 2026-10-14: 종전엔 지역이 없었고 react-helmet 이 서버 제목(지역 포함)을 덮어
          **Googlebot 만 지역을 잃고 있었다**(Yeti 는 받았다). 제목·지역은 SSOT 하나. */}
      <SEO title={stayDetailTitle(stay.restaurant_name || stay.name, { sido: stay.region_sido, sigungu: stay.region_sigungu, address: stay.address })} description={stayMetaDescription(stay, seoRooms)} url={`/stays/${stay.id}`} noindex={(stay as { search_hidden?: boolean }).search_hidden === true} />

      <div className={STAY_HEAD.shell}>
      {/* 🏷️ 2026-08-19 (대표 — "숙소 이용권은 이용권 상세페이지가 함께 개선이 안됐네.
          앞으로는 이런 개선은 다른 카테고리와 함께 개선이 되어야 해"):
          제목·별점·주소를 사진 **위**로 올리고(이용권 상세와 동일), 갤러리도 **같은 컴포넌트**를 쓴다.
          그 전까지 숙소는 자체 스와이프 갤러리라, 이용권 상세를 그루폰식으로 고쳐도 여기엔 안 닿았다. */}
      {/* 🔘 이용권 상세와 **같은 컴포넌트**(대표 "왜 계속 다르게 하는거지?"). 경위는 detail-hero-crop.test.ts */}
      <DetailFloatingHeader
        productId={stay.id} title={stay.restaurant_name || stay.name}
        shareDescription={stayRegionLabel(stay.region_sido, stay.region_sigungu, stay.address) || '숙소 이용권'}
        shareImageUrl={stay.image_url || ''} shareLink={`https://urdeal.kr/stays/${stay.id}`}
        myUserId={localStorage.getItem('user_id') || ''} heroRef={heroRef} onBack={goBack}
        overPhoto
      />
      {/* 📱 2026-10-27 (대표 "통일할 건 통일"): 폰에선 사진이 맨 위 — 이용권 상세와 같다(빵부스러기는 PC 만). */}
      <div className="hidden lg:block"><DetailBreadcrumb items={stayCrumbs(propertyTypeLabel(stay.property_type))} overlayHeader /></div>


      <div className={STAY_GRID}>
        <div className="min-w-0">
        {/* 🖼️ 갤러리는 **좌측 컬럼 안** — 그리드 밖 풀폭이면 폭 1140px 이라 사진만 640px 로 커진다. */}
        {/* 📱 음수 마진 = 부모 `px-4 py-5` 를 모바일에서만 빠져나가기(공구 상세와 같은 풀블리드).
            `lg:` 되돌림까지가 한 쌍 — 경위는 `stay-detail-gallery-bleed.test.ts`. */}
        <div ref={heroRef} className={STAY_HEAD.heroWrap}>
          <DetailGallery
            images={galleryImages}
            alt={stay.restaurant_name || stay.name}
            fallback={<StayLineIcon className="w-14 h-14 text-gray-300 dark:text-gray-600" aria-hidden />}
            overlay={<StoreShortsPill productId={stay.id} />}
          />
        </div>

        {/* 🔁 2026-10-31 (대표 "이름을 사진 밑으로"): PC 제목은 갤러리 **아래**(폰과 같은 순서). */}
        <DetailTitleHeader openAlert={fcfs.alert}
          name={stay.restaurant_name || stay.name}
          storeName={propertyTypeLabel(stay.property_type)}
          address={stayAddressLine(stay.region_sido, stay.region_sigungu, stay.address)}
          rating={stay.avg_rating ?? undefined}
          reviewCount={stay.review_count ?? undefined}
        />
        {/* 🏨 2026-11-04 (대표 "왜 서로 다른거야" → "합쳐줘"): 폰 머리 = 이용권 상세와 같은 네 줄
            [유형 · 성급 · 지역] → 제목 → 별점 → 가격. 📱 모바일 전용 — PC 는 위 `DetailTitleHeader`. */}
        <StayHeadCard stay={stay} name={stay.restaurant_name || stay.name} minPrice={minRoomPrice} listPrice={minListPrice} priceLabel={roomsPriceLabel} soldOutNote={soldOut ? (nextOpen ? stayNextOpenText(nextOpen) : '다른 날짜를 골라 보세요') : null} pricePending={!roomsTried} />

        {/* 🗑️ 2026-11-04: 옛 '추천 할인 N% 적용' 배너 제거 — 11-03 소개 적립 통일 뒤 예약 생성은 옛 객실 할인을
            언제나 건너뛴다(`unifiedStayReferrer` on 고정). 남겨 두면 주지 않는 할인을 약속한다(이용권 상세도 10-15 에 같은 배너를 걷었다). */}
        {/* 📑 2026-11-03 숙소·예약 통일 ②: 이용권 상세와 같은 폰 구역 탭(C안) — 같은 부품, 숙소 구역 id. */}
        <div className="-mx-4"><DetailSectionTabs tabs={stayTabs({ intro: !!stay.description_full, map: !!(stay.address || (stay.latitude != null && stay.longitude != null)) })} /></div>
        {/* 모드 탭 + 날짜/인원 선택 — 모바일 인라인 (PC 는 우측 아사이드가 동일 JSX 렌더) */}
        <div id="stay-sec-dates" className="lg:hidden space-y-3 mb-5" style={{ scrollMarginTop: 96 }}>
          {modeTabs}
          {selectorBox}
        </div>

        {/* 🛏️ 2026-10-25 대표 확정 **E안**(여기어때 순서 — 날짜 → 객실 → 시설 → 소개 → 이용 안내 → 위치).
            객실 카드는 **고르기만** 한다 — 예약은 하단 바 하나(종전엔 카드마다 [이 객실 예약] + 바의 [예약하기]).
            🖥️ PC(lg+)는 우측 `StayBookingPanel` 의 객실 행이 담당(B안) → 여기 숨김. */}
        <div id="fcfs-apply-block" className="gbd -mx-4 empty:hidden" style={{ background: 'transparent' }}><FcfsApplyBlock productId={productId} /></div>
        <div id="stay-sec-rooms" className={`lg:hidden ${STAY_BAND}`} style={{ scrollMarginTop: 96 }}>
          <StayRoomPicker rooms={rooms} loading={roomsLoading} expect={Array.isArray(seoRooms) ? seoRooms.length : 1} guests={guests} nights={nights} readOnly={own} listPriceOf={listPriceOf}
            selectedId={cartItems[0]?.room_id ?? null} nextOpen={nextOpen} onNextOpen={goNextOpen}
            onSelect={(r) => setCartQty({ [r.room_id]: 1 })}
            onPickDates={() => document.getElementById('stay-sec-dates')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} />
        </div>

        {/* 🏨 2026-10-31 서비스 및 부대시설 — 대표 시설 그리드, 없는 칸은 '없음'(대표 여기어때 화면). 시설 정보가 없어도 섹션은 둔다. */}
        <div id="stay-sec-amenity" className={`${STAY_BAND} lg:mb-8`} style={{ scrollMarginTop: 96 }}>
          <SectionTitle>서비스 및 부대시설</SectionTitle>
          <AmenityGrid items={amenitiesArr} />
        </div>

        {/* Description */}
        {stay.description_full && (
          <div id="stay-sec-intro" className={`${STAY_BAND} lg:mb-8`} style={{ scrollMarginTop: 96 }}>
            <SectionTitle>숙소 소개</SectionTitle>
            {/* 🏡 2026-12-21 현정 "각자 탭이 있으면" — 머리줄([위치] 등)이 둘 이상이면 탭, 아니면 종전 글 한 덩어리. */}
            {/*   받는 동안은 탭 줄 자리(44px)를 비워 두고 첫 탭 글을 그대로 — 탭이 들어와도 글이 밀리지 않는다. */}
            {introSections ? (
              <Suspense fallback={<div className="mt-3"><div className="h-11" /><p className="mt-5 text-[15px] leading-[1.72] text-gray-600 dark:text-gray-300 whitespace-pre-line">{introSections[0].body}</p></div>}>
                <StayIntroTabs sections={introSections} />
              </Suspense>
            ) : <p className="mt-3 text-[15px] leading-[1.72] text-gray-600 dark:text-gray-300 whitespace-pre-line">{stay.description_full}</p>}
          </div>
        )}

        {/* 이용 안내 — 🧾 2026-08-30: 카드 3장(취소/하우스룰/체크인, 이모지 📋🔑 머리)이 각각
            테두리를 갖고 있었다. 공구 상세 '이용 안내'와 같은 헤어라인 표 하나로 합친다 —
            상세끼리 문법이 갈리는 것 자체가 티가 난다. */}
        {/* 🏨 2026-09-24: '이용 안내' 표를 `StayPolicyInfo` 로 추출(마크업 불변) — 같은 커밋에서
            아래 `SimilarStays` 를 붙이는데 이 파일이 래칫 858/858 이라 여유가 0이었다. */}
        {/* 🏨 2026-11-04 (대표 "이용 안내도 알려주고"): 이용권 상세와 같은 '이용 방법' 그림 셋 + 움직임(`RedeemHowTo`).
            숙소는 직원 스캔 · 휴대폰이 없으면 예약자 이름. `gbd` = 그 부품이 쓰는 색 변수 범위(이용권 상세와 같은 값). */}
        <div id="stay-sec-policy" className={`gbd ${STAY_BAND} lg:mb-8`} style={{ scrollMarginTop: 96 }}><SectionTitle className="mb-3">이용 방법</SectionTitle>{isSelfCheckIn(stay.house_rules, stay.check_in_instructions)
          ? <RedeemHowTo steps={STAY_SELF_STEPS} fallbackLabel={STAY_SELF_LABEL} fallback={STAY_SELF_FALLBACK} self />
          : <RedeemHowTo steps={STAY_STEPS} fallbackLabel={STAY_FALLBACK_LABEL} fallback={STAY_REDEEM_FALLBACK} />}</div>
        <div><StayPolicyInfo policy={stay.cancellation_policy} customText={stay.custom_cancellation_text}
          houseRules={stay.house_rules} checkInInstructions={stay.check_in_instructions} /></div>

        {/* 🎁 2026-12-22: 이용권 상세와 같은 자리(이용 안내 아래). 예약하러 온 손님에게 파는 안내가 객실보다 먼저 나오지 않게. */}
        {!own && <div className="-mx-4 empty:hidden"><SellThisCard productId={stay.id} sellerId={stay.seller_id} hideForOwner={own} /></div>}{/* 🏨 ③ 팔아보기 — 이용권 상세와 같은 한 줄(적립도 같은 장부) */}

        {/* 🗺️ 위치 — 카카오맵 미니맵 + 매장(숙소) 페이지 연결 (딜 상세 RestaurantMiniMap 재사용).
            좌표(psi.latitude/longitude) 있으면 즉시 마커, 없어도 주소 지오코딩 폴백 → 항상 연결. */}
        {(stay.address || (stay.latitude != null && stay.longitude != null)) && (
          <div id="stay-sec-map" className={`${STAY_BAND} lg:mb-5`} style={{ scrollMarginTop: 96 }}>
            <SectionTitle className="mb-3">위치</SectionTitle>
            {/* 🩸 `isolate`: 카카오맵 내부 레이어(z≥1)가 루트 스택에 참여해 우측 달력 팝오버 위로 올라왔다.
                지도를 자기 스택 컨텍스트에 가두고, 아사이드엔 z 를 준다(둘이 한 쌍). */}
            <Suspense fallback={<div className="h-[220px] rounded-2xl bg-gray-100 dark:bg-[#1D1F29]" />}>
              <div className="relative isolate z-0">
              <RestaurantMiniMap
                name={stay.restaurant_name || stay.name}
                address={stay.address}
                lat={stay.latitude}
                lng={stay.longitude}
                placeUrl={stay.kakao_place_url}
                pinLink
              />
              </div>
            </Suspense>
          </div>
        )}

        {/* 🎬 2026-11-09 대표 *"다인리조트 이용권 페이지에 없는데?"* — 숙소는 이 페이지로 오므로 이용권 상세의 '다녀온 사람들' 칸이
            여기엔 없었다. 이용 안내·위치 다음, 비슷한 스테이·리뷰 앞(이용권 상세와 같은 '유의사항과 리뷰 사이'). 0개면 칸이 없다.
            '구매' 는 객실 고르는 자리로 데려간다(숙소는 날짜·객실을 골라야 결제가 된다). */}
        <div className={STAY_BAND}><CreatorContentLazy productId={stay.id}
          onBuy={() => document.getElementById(window.matchMedia?.('(min-width: 1024px)').matches ? 'stay-sec-reviews' : 'stay-sec-rooms')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          buy={{ store: stay.restaurant_name || stay.name, price: minRoomPrice, discountPct: null, image: stay.image_url || null }} /></div>

        {/* 🏨 2026-09-26 대표 확정("2번은 진행해"): 대표 문서 ⑥ 을 글자 그대로 — **숙소 소개 바로 아래**.
            ⚠️ 소개가 없는 숙소에도 떠야 하므로 위 조건 블록 **밖**에 둔다(안에 넣으면 같이 사라진다). */}
        <SimilarStays stayId={stay.id} regionSido={stay.region_sido} checkIn={checkIn} checkOut={checkOut} guests={guests} />

        <div id="stay-sec-reviews" style={{ scrollMarginTop: 96 }}><StayReviews productId={productId} /></div>

        </div>{/* /좌측 콘텐츠 */}

        {/* 🖥️ PC 우측 sticky 예약 패널 — B안(2026-09-02). `lg:z-20`: sticky 는 스택 컨텍스트를 만드는데
            z 가 없으면 지도 레이어 아래로 깔린다(달력이 지도에 가려지던 사고). */}
        <aside className="hidden lg:block lg:sticky lg:top-[116px] lg:z-20">
          {!own && <StayPcActions productId={stay.id} title={stay.restaurant_name || stay.name} description={stayRegionLabel(stay.region_sido, stay.region_sigungu, stay.address) || '숙소 이용권'}
            imageUrl={stay.image_url || ''} link={`https://urdeal.kr/stays/${stay.id}`} myUserId={localStorage.getItem('user_id') || ''} />}
          {own ? <OwnerManageCard kind="stay" onManage={openManage} /> : <StayBookingPanel
            modeTabs={modeTabs}
            selector={selectorBox}
            rooms={rooms}
            roomsLoading={roomsLoading}
            cartQty={cartQty}
            setCartQty={setCartQty}
            guests={guests}
            nights={isVoucherMode ? voucherNights : nights} nextOpen={nextOpen} onNextOpen={goNextOpen}
            listPriceOf={listPriceOf}
            cancellation={cancellationLabel(stay.cancellation_policy)}
            saleMode={isVoucherMode ? 'voucher' : 'date'}
            onBook={startBooking}
            raffle={fcfs.gate ? { label: fcfs.ctaLabel, caption: fcfs.priceCaption, disabled: fcfs.applied || fcfs.closed || fcfs.busy, onApply: fcfs.apply } : null}
          />}
        </aside>
      </div>
      </div>{/* /lg 컨테이너 */}

      {bookingOpen && selectedRoom && (
        <Suspense fallback={null}><BookingModal
          stay={stay}
          room={selectedRoom}
          checkIn={checkIn}
          checkOut={checkOut}
          guests={guests}
          nights={(stay.sale_mode === 'voucher' || (stay.sale_mode === 'both' && activeMode === 'voucher')) ? voucherNights : nights}
          saleMode={(stay.sale_mode === 'voucher' || (stay.sale_mode === 'both' && activeMode === 'voucher')) ? 'voucher' : 'date'}
          voucherType={voucherType}
          voucherNights={voucherNights}
          referrerId={referrerId}
          onClose={() => setBookingOpen(false)} onLogin={goLogin}
        /></Suspense>
      )}

      {/* 🏨 2026-09-14 (안 B): 하단 구매 바 — 담기 전에도 **가격이 보인다**(종전엔 담아야 떴다). */}
      {ownerSheet}{own ? <OwnerManageBar kind="stay" onManage={openManage} /> : <StayStickyBar
        minPrice={minRoomPrice}
        listPrice={cartItems.length ? cartListPrice : minListPrice}
        nightsLabel={roomsPriceLabel}
        cartCount={cartItems.length}
        cartTotalQty={cartTotalQty}
        cartSubtotal={cartSubtotal}
        onClear={onlyRoom ? undefined : () => setCartQty({})}
        onBook={startBooking}
        onPickRoom={() => document.getElementById('stay-sec-rooms')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
        raffle={fcfs.gate ? { label: fcfs.ctaLabel, caption: fcfs.priceCaption, disabled: fcfs.applied || fcfs.closed || fcfs.busy, onApply: fcfs.apply } : null}
      />}

      {multiBookingOpen && (
        <Suspense fallback={null}><MultiBookingModal
          stay={stay}
          rooms={rooms}
          cartQty={cartQty}
          checkIn={checkIn}
          checkOut={checkOut}
          guests={guests}
          nights={(stay.sale_mode === 'voucher' || (stay.sale_mode === 'both' && activeMode === 'voucher')) ? voucherNights : nights}
          saleMode={(stay.sale_mode === 'voucher' || (stay.sale_mode === 'both' && activeMode === 'voucher')) ? 'voucher' : 'date'}
          voucherType={voucherType}
          voucherNights={voucherNights}
          referrerId={referrerId}
          onClose={() => setMultiBookingOpen(false)} onLogin={goLogin}
        /></Suspense>
      )}
    </div>
  )
}
