import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { ClockIcon, OkIcon, AlertIcon } from '@/components/icons/urdeal-icons'
import { confirmDialog } from '@/components/ui/confirm-dialog'
import DetailGallery from './group-buy/DetailGallery'
import StoreShortsPill from './group-buy/StoreShortsPillLazy'
import { detailGalleryImages } from '@/shared/detail-hero-image'
import UsageGuide from './group-buy/UsageGuide'
import SellerCard from './group-buy/SellerCard'
import { pickSimilar, type SimilarPass } from './group-buy/similar-passes'
import StoreIntro, { hasStoreIntro } from './group-buy/StoreIntro'
import { formatNumber } from '@/utils/format'
import PassHeadCard from './group-buy/PassHeadCard'
import { PASS_CARD, PASS_PAGE_BG } from '@/shared/pass-head'
// 🏷️ 2026-10-15 (대표 승인): 제목은 서버와 **같은 SSOT** — 두 벌이면 Googlebot(JS 렌더)과 Yeti(서버 HTML)가 다른 제목을 본다.
import { passDetailTitle } from '@/shared/seo/detail-title'
import { DEFAULT_QTY_CAP } from '@/shared/purchase-cap-default'
import DetailTitleHeader from './group-buy/DetailTitleHeader'
import DetailBreadcrumb, { voucherCrumbs } from '@/components/deal/DetailBreadcrumb'
import { readCachedLoc, distanceKm } from './group-buy/detail-derived'
import DetailFloatingHeader from '@/components/deal/DetailFloatingHeader'
import { derivePricing } from './group-buy/pricing'
import { useParams, useNavigate, useSearchParams, Link, Navigate } from 'react-router-dom'
import { useTranslation } from '@/lib/i18n-lite'
import { Phone, Instagram, Youtube, Facebook, Music2, RefreshCcw } from 'lucide-react'
import { resolveTossFlow } from '@/lib/toss-key-type'
import { TOPUP_DISABLED } from '@/shared/feature-flags'
import { appendPaySummary } from '@/shared/pay-summary'
import { resolveProductFlow } from '@/shared/product-flow'
import api from '@/lib/api'
import { storeAffiliateRef, fireAffiliateTrack } from '@/utils/affiliate-track'
import { GB_ENGINE_ENABLED } from '@/shared/feature-flags'
import SEO from '@/components/SEO'
import BrandLoader from '@/components/brand/BrandLoader'
import KakaoShareButton from '@/components/KakaoShareButton'
import { dealCategoryMeta } from '@/shared/deal-category-icon'
// 🛡️ 2026-06-12 (감사 1단계 — 핀 표면): 공유 버튼 옆 핀 버튼 (additive — 잠금 항목 무변경).
import PinButton from '@/components/curator/PinButton'
import DetailSectionTabs from './group-buy/DetailSectionTabs' // 📑 2026-11-02 상세 C안 — 폰 구역 탭
import { trackFunnel } from '@/lib/funnel'
import { loginPathFromHere } from '@/utils/login-return'; import OwnerOfThisStoreRow from '@/components/store/OwnerOfThisStoreRow'; import SellThisCard from '@/components/seeding/SellThisCard' // 🎁 2026-10-31 팔아보기 → 2026-11-02 B안 한 줄(딜 % · 체험단)
import { toast } from '@/hooks/useToast'
import { safeDate, safeTime } from '@/utils/safe-date'
import { publicSellerHandle } from '@/shared/seller-handle'
import { cfImage } from '@/utils/cf-image'
import { reportFunnel } from '@/lib/web-vitals-report'
import { useInvalidateMyVouchers } from '@/hooks/queries'
import { useQueryClient } from '@tanstack/react-query'
import { queryKeys } from '@/hooks/queries/queryKeys'
import { readCache } from '@/hooks/queries/localCache'
import { pickSeedDetail } from './group-buy/seed-detail'
import FcfsApplyBlock from '@/features/group-buy/FcfsApplyBlock'
// 🖥️ 2026-07-19 (대표 승인 — 그루폰식 상세): PC 우측 sticky 구매 박스 + 섹션 추출(파일크기 래칫).
import PayFailNotice, { usePayFail } from '@/components/payments/PayFailNotice'
import DealPurchaseBox from './group-buy/DealPurchaseBox'
import DealMenuList, { type DealMenuItem } from './group-buy/DealMenuList'
import StoreLocation from './group-buy/StoreLocation'
import OtherDealsRow from './group-buy/OtherDealsRow'
import { useHeroSettled } from '@/lib/hero-settled'
import DeferUntilVisible from './group-buy/DeferUntilVisible'
import CreatorContentLazy from './group-buy/creator-content/CreatorContentLazy' // 🎬 2026-11-04 '다녀온 사람들'(손님 2) — lazy 경계는 그 파일이 갖는다
import DealPayButton, { useCanPayWithDeal } from './group-buy/DealPayButton'
import DealUseChooser, { useDealPlan, defaultDealUse, coversAll } from './group-buy/DealUseChooser'
import DealBottomBar from './group-buy/DealBottomBar'
import { useOwnerManage } from '@/components/deal/useOwnerManage'
import { handleDealJoinError } from './group-buy/deal-join-error'
import { useProductViewBeacon } from '@/hooks/useProductViewBeacon'
import { passShareCardUrl } from '@/shared/pass-share-card'
import { priceDisplay } from '@/shared/price-display'
import { passDetailDescription } from '@/shared/seo/detail-description'
import { useSafeBack } from '@/hooks/useSafeBack'

// 🛡️ 2026-05-27 (loading P1): below-fold 컴포넌트 lazy — 초기 chunk 30-50KB ↓.
//   - Confetti: 100% 달성 시만 표시 (대부분 사용자 안 봄)
//   - RestaurantMiniMap: 매장 정보 아래 (fold 직후, Kakao Maps SDK 포함)
// 🎨 2026-06-16 리디자인: Confetti(공구 연출) 제거 — 정직한 즉시구매. RestaurantMiniMap 만 lazy 유지.
const RestaurantMiniMap = lazy(() => import('@/components/RestaurantMiniMap'))
// 🎨 2026-06-17 (공구상세 후속 — 디자이너 제안 "후기·평점이 가장 큰 신뢰 레버"): 기존 ProductReviews 재사용(lazy, below-fold).
const ProductReviews = lazy(() => import('./product-detail/ProductReviews'))
// 🎟️ 2026-07-06 (§2-B B1): 인플루언서 공구 제안 모달 (게이트 OFF, lazy)
const GbProposeModal = lazy(() => import('./group-buy/GbProposeModal'))

// 🛡️ 2026-05-15: 전용 공구 상세 페이지 (`/pass/:id`)
//   - 카운트다운 ring + 티어 진행 바 + 참여자 아바타 + 마감 timer + share CTA
//   - 일반 ProductDetailPage 와 분리: 공구 특화 UX (참여 후 voucher 발급 강조)

interface GroupBuyDetail {
  id: number
  name: string
  description?: string
  image_url?: string
  price: number
  original_price?: number
  category: string
  restaurant_name?: string
  restaurant_address?: string
  restaurant_phone?: string
  restaurant_lat?: number
  restaurant_lng?: number
  voucher_expiry?: string
  voucher_terms?: string
  group_buy_target: number
  group_buy_current: number
  group_buy_deadline?: string
  group_buy_status: 'active' | 'achieved' | 'expired' | 'cancelled' | string
  // 🛡️ 2026-05-27: 서버가 array 로 미리 parse 해서 보냄. 구 응답 (stale edge cache) 은 string — 둘 다 handle.
  group_buy_tiers?: string | Array<{ min: number; discount_pct: number }> | null
  current_discount_pct: number
  /** 🎯 1인당 최대 구매 수량 (셀러 설정, 없으면 무제한). */
  max_per_person?: number
  /** 실효 상한(상품별 ?? 플랫폼 기본) — 서버가 정한다. 없으면 화면 기본값. */
  qty_cap?: number
  min_review_level?: number
  /** 🏷️ 오픈 예정형 데모 — 구매 대신 사전 응모 CTA */
  prelaunch?: boolean
  /** 🎯 카카오 장소 페이지 URL (등록 시 캡처, 있으면 매장 페이지 직접 연결). */
  kakao_place_url?: string
  /** ⭐ 2026-08-19 (상세 1안): 제목 헤더의 별점 — 서버가 리스트/상세 공통으로 준다. */
  avg_rating?: number; review_count?: number
  seller_id?: number
  seller_name?: string
  seller_username?: string
  // 🔗 2026-06-21 (대표 제안): 셀러의 유저 유어샵 handle. 있으면 /u/{handle}(통합 유어샵)로, 없으면 /profile 폴백.
  seller_handle?: string
  seller_avatar?: string
  // 🛡️ 2026-05-27: 셀러 SNS 버튼 — 채팅/매너온도 X, SNS 만.
  seller_instagram?: string | null
  seller_youtube?: string | null
  seller_tiktok?: string | null
  seller_facebook?: string | null
}

/**
 * 🖼️ 사진이 없을 때의 히어로 폴백 (2026-08-31 — 이모지 → 선 아이콘)
 *
 * 이전엔 `🍽️ 💇 🏨 …` 이모지를 **검정 배경 위에 크게** 그렸다. 세 가지가 문제였다 —
 *   ⓐ 이모지는 기기마다 다른 그림으로 렌더돼 **우리가 그 화면을 통제하지 못한다**
 *   ⓑ 화면 최상단을 차지하는데 "아직 안 만든 자리"로 읽힌다(대표: "AI가 만든 티")
 *   ⓒ 같은 상황에서 **홈 카드는 선 아이콘**을 쓰고 있었다 — 한 상품이 화면마다 다른 그림이었다.
 * ⇒ 홈 카드와 **같은 표**(`deal-category-icon` SSOT)를 읽는다. 두 벌로 두면 반드시 갈린다.
 */
function CategoryFallbackIcon({ cat }: { cat: string }) {
  const { Icon } = dealCategoryMeta(cat)
  return <Icon className="w-12 h-12 text-gray-400 opacity-60" aria-hidden="true" />
}

// 🎨 2026-06-16 리디자인: CountdownRing(공구 마감 연출) 제거 — 정직한 즉시 할인 구매로 전환 (사용자 design 결정).

export default function GroupBuyDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate(); const goBack = useSafeBack('/') // ← 링크로 바로 들어오면 홈으로(2026-11-03)
  const invalidateVouchers = useInvalidateMyVouchers()
  const { t } = useTranslation()
  const [searchParams] = useSearchParams()
  // 🛡️ 2026-05-21 Phase D: 셀러 트래킹 (?seller=ID) sessionStorage 저장.
  useEffect(() => {
    import('@/lib/seller-tracking').then(m => m.captureTrackingFromUrl())
  }, [])
  // 🧭 2026-06-10 (유어샵 적립): 핀 리다이렉트 ?aff=(유저 큐레이터) — 인플 ?ref= 와 별도 레일
  // 🧭 2026-07-11 (감사 §R2): ?ref=(인플 share_url) 도 커미션 레일에 저장 — 기존엔 랜딩 배너
  //   플래그로만 쓰고 미저장 → share_url 진입 구매가 무적립. aff 우선(명시적 공구 파라미터).
  //   ⚠️ 그 배너는 2026-10-15 에 지웠다(아래 제거 기록 참조). **이 effect 는 배너와 무관하다** —
  //   저장이 사라지면 소개 귀속이 통째로 깨지므로 배너를 되살리든 말든 건드리지 말 것.
  useEffect(() => { storeAffiliateRef(searchParams.get('aff') || searchParams.get('ref')) }, [searchParams])

  const payFailed = usePayFail() // 💬 결제하다 돌아온 이유(2026-12-23, 종전 토스트)
  const qc = useQueryClient()
  // 🧭 2026-06-22 (전수조사): 첫 paint 시드 — 홈 카드 prefetch(RQ) / SSR inject / localCache 를 즉시 소비.
  //   시드가 있으면 skeleton 을 건너뛰고 바로 content (axios fetch 는 freshness 보정으로 background 수행).
  //   없으면 seedDetail=null → 기존 skeleton + fetch fallback (안전).
  const seedDetail = useMemo<GroupBuyDetail | null>(() => pickSeedDetail<GroupBuyDetail>(Number(id), {
    rqCached: qc.getQueryData(queryKeys.groupBuyProduct(Number(id))),
    ssrText: typeof document !== 'undefined' ? document.getElementById('__SSR_INITIAL_DETAIL__')?.textContent : null,
    localCached: readCache<GroupBuyDetail | null>(`gb:${Number(id)}`, null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [id, qc])
  const [detail, setDetail] = useState<GroupBuyDetail | null>(seedDetail)
  const [loading, setLoading] = useState<boolean>(seedDetail == null)
  const [joining, setJoining] = useState(false)
  const [quantity, setQuantity] = useState(1)
  const [showPropose, setShowPropose] = useState(false)
  // 🎨 2026-06-16 리디자인: 스와이프 갤러리 활성 인덱스 + 이 셀러의 다른 공구
  const [otherDeals, setOtherDeals] = useState<Array<{ id: number; name: string; price: number; original_price?: number | null; image_url?: string | null; discount_pct?: number | null }>>([])
  // 🏭 2026-06-07 (당근 스타일 hero 재설계): 스크롤-aware 헤더 — hero 를 지나치면 solid 로 전환.
  //   🔘 2026-08-31: 그 스크롤 상태를 **상단바 컴포넌트 안으로 옮겼다**. 페이지가 각자 들고 있으면
  //      새 상세를 만들 때 그 배선을 빠뜨리기 쉽고, 실제로 숙소 상세가 그렇게 갈렸다.
  //      여기선 히어로 높이를 재라고 ref 만 넘긴다.
  const heroRef = useRef<HTMLDivElement | null>(null)

  const productId = Number(id)
  // 👁️ 홈 인기순의 클릭 신호 — 세션당 1회(훅이 가드).
  useProductViewBeacon(productId)
  useEffect(() => { if (productId > 0) trackFunnel('product_viewed', { p: productId }) }, [productId])
  const isLoggedIn = !!localStorage.getItem('user_id') || !!localStorage.getItem('uid')
  // 👤 2026-10-18: 주인 판정은 서버(구매 차단과 같은 함수) — 종전 `localStorage.seller_id` 는 대시보드를 연 기기에만 있었다.
  //   2026-10-19 안 A: [관리하기] 는 셀러 목록이 아니라 **이 이용권의 관리 시트**를 연다(숙소·쇼핑과 같은 훅).
  const { isOwner: isOwnProduct, openManage: manageOwn, sheet: ownerSheet } = useOwnerManage(productId, isLoggedIn, 'pass')
  // 🛡️ 2026-05-15: 본인 추천 링크 (친구 초대 시 양쪽 1% 보너스 딜)
  const myUserId = localStorage.getItem('user_id') || localStorage.getItem('uid') || ''
  const shareLink = myUserId
    ? `/pass/${productId}?ref=${myUserId}`
    : `/pass/${productId}`
  // 🏪 가게(유어샵)로 — PC 셀러 카드 '프로필' 과 모바일 매장 카드 '가게 보기' 가 같은 길을 쓴다.
  // 🎬 콘텐츠 창의 '구매' — 폰은 하단 바의 구매 버튼을 그대로 누르고(같은 창·같은 수량), PC 는 우측 구매 상자로 스크롤.
  const buyFromContent = () => { const b = document.querySelector<HTMLButtonElement>('[data-deal-buy]'); if (b && b.offsetParent) b.click(); else document.querySelector('aside')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
  const goStore = () => { if (detail?.seller_handle) { navigate(`/u/${detail.seller_handle}`); return } const t = detail?.seller_username || detail?.seller_id; if (t) navigate(`/profile/${t}`) }

  useEffect(() => {
    if (!Number.isFinite(productId) || productId <= 0) {
      toast.error(t('pass.toast.invalidId', { defaultValue: '잘못된 ID' }))
      navigate('/map') // 🧹 2026-07-20: /group-buy 는 홈 리다이렉트(죽은 경로) → 동네딜 지도로
      return
    }
    let cancelled = false

    // 🧭 2026-06-22 (전수조사): 첫 paint SSR/prefetch 시드는 위 seedDetail(useState 초기값)이 담당.
    //   여기서는 freshness 보정 fetch 만 — 시드가 있으면 skeleton 없이 background 갱신, 없으면 로더 후 채움.
    // 🎯 2026-07-01 (대표 "로딩 2번 + 느림" — 근본): raw axios → RQ fetchQuery 로 **in-flight prefetch dedupe**.
    //   홈 카드 touchstart prefetch(~0.6s) 진행 중에 탭하면, 기존엔 페이지가 같은 요청을 처음부터 다시
    //   시작(중복 네트워크 + 로더 노출 2배) → fetchQuery 는 같은 키의 진행 중 요청을 그대로 이어받고,
    //   방금 끝난 prefetch(≤60s fresh)는 네트워크 0회로 즉시 반환. 캐시 write-back 도 RQ 가 자동.
    const detailPromise = qc.fetchQuery({
      queryKey: queryKeys.groupBuyProduct(productId),
      queryFn: async () => {
        const r = await api.get(`/api/group-buy/products/${productId}`)
        if (!r.data?.success) throw new Error(r.data?.error || t('pass.notFound', { defaultValue: '상품을 찾을 수 없습니다' }))
        // 🛡️ 2026-05-23 revert 유지: 받은 상품 그대로 렌더(카테고리 redirect 금지 — 과거 사고).
        return r.data.data as GroupBuyDetail
      },
      staleTime: 60_000,
    })
    // 🗑️ 2026-07-07 (로딩 낭비 감사): participants fetch 제거 — 리디자인 후 어디서도 렌더 안 되던
    //   죽은 요청(상세 진입마다 무의미한 왕복 1개). 상세 payload 만 로드.
    detailPromise.then((detailData) => {
      if (cancelled) return
      if (detailData) {
        setDetail(detailData)
        reportFunnel('view', productId)  // funnel: page view
        // 최근 본 이용권 기록 — 적기만 하므로 늦게 불러온다(첫 화면 무게에 안 들어가게)
        const { id, name, image_url, restaurant_name, price } = detailData
        import('@/components/group-buy/recently-viewed').then((m) => m.recordRecentlyViewed({ id, name, image_url, restaurant_name, price })).catch(() => { /* silent */ })
      }
    }).catch((e) => { if (e?.response?.status !== 404) toast.error(e?.response?.data?.error || t('pass.toast.networkError', { defaultValue: '네트워크 오류' })) }) // 404 는 아래 화면이 말한다. 영어 원문(e.message)은 안 띄운다
      .finally(() => !cancelled && setLoading(false))
    return () => { cancelled = true }
  }, [productId, navigate, qc])

  // 🎨 2026-06-16 리디자인: 이 셀러의 다른 공구 — active 목록에서 같은 seller 필터(현재 상품 제외).
  // 🗑️ 2026-07-07 [UNLOCK_LOADING] (로딩 낭비 감사): 이 섹션은 폴드 아래(페이지 최하단 가로 스크롤)라
  //   마운트 즉시 전체 active 목록을 받던 것을 IntersectionObserver 로 게이팅 — 사용자가 그 근처까지
  //   스크롤할 때만 1회 fetch. HomeProductsRail 과 동일 패턴(600px rootMargin). SSR seed·폴링·below-fold
  //   lazy 전부 불변(additive — 관찰 게이트 1개 추가). 대다수(빠른 이탈/구매) 뷰에서 요청 자체가 사라짐.
  const [similar, setSimilar] = useState<SimilarPass[]>([]) // 🧭 2026-12-24 이 가게 것이 더 없으면 비슷한 이용권(같은 응답에서 고른다 — 요청 0 추가)
  const [otherDealsInView, setOtherDealsInView] = useState(false)
  const otherDealsSentinelRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const el = otherDealsSentinelRef.current
    if (!el || otherDealsInView) return
    if (typeof IntersectionObserver === 'undefined') { setOtherDealsInView(true); return }
    const io = new IntersectionObserver((entries) => {
      if (entries.some(e => e.isIntersecting)) { setOtherDealsInView(true); io.disconnect() }
    }, { rootMargin: '600px' })
    io.observe(el)
    return () => io.disconnect()
  }, [otherDealsInView, detail?.seller_id])

  // 🖼️ 2026-11-09 대표 승인(*"허가 — 진행"*) — 같은 가게 다른 이용권 목록(전체 피드 한 페이지)은 맨 위 큰 사진이 다 뜬 뒤에 받는다(lib/hero-settled).
  const heroSettled = useHeroSettled()
  useEffect(() => {
    const sid = detail?.seller_id
    if (!detail || !otherDealsInView || !heroSettled) return
    let cancelled = false
    api.get('/api/group-buy/products?status=active')
      .then(r => {
        if (cancelled) return
        const list = (r.data?.data || r.data || []) as Array<{ id: number; name: string; price: number; original_price?: number | null; image_url?: string | null; seller_id?: number; discount_rate?: number | null; current_price?: number | null }>
        const mine = (Array.isArray(list) ? list : [])
          .filter(p => !!sid && Number(p.seller_id) === Number(sid) && Number(p.id) !== productId)
          .slice(0, 8)
          // 🐛 2026-10-14: `discount_rate` 생값은 라이브에서 전부 0 이라 배지가 영영 안 뜬다 → SSOT 로 계산.
          .map(p => ({ id: p.id, name: p.name, price: Number(p.current_price ?? p.price), original_price: p.original_price, image_url: p.image_url, discount_pct: priceDisplay({ price: Number(p.current_price ?? p.price), original_price: p.original_price, discount_rate: p.discount_rate }).discount || null }))
        setOtherDeals(mine)
        if (!mine.length) setSimilar(pickSimilar(Array.isArray(list) ? list : [], { id: productId, category: detail.category, lat: detail.restaurant_lat, lng: detail.restaurant_lng }))
      })
      .catch(() => { /* silent */ })
    return () => { cancelled = true }
  }, [detail?.seller_id, productId, otherDealsInView, heroSettled])

  // 🛡️ 2026-05-15: 실시간 polling — 5초±2초 jitter. 페이지 hidden 시 일시정지 (배터리 보호 + D1 thundering herd 방어).
  //   active 공구만 polling. participant 카운터 + 신규 참여자 등장 → toast.
  useEffect(() => {
    if (!detail || (detail.group_buy_status !== 'active' && detail.group_buy_status !== 'achieved')) return
    let timer: ReturnType<typeof setTimeout> | null = null
    let cancelled = false

    // 🎨 2026-06-16 리디자인(정직한 즉시구매): 참여수 toast·confetti 연출 제거 — 상태/가격 freshness 만 silent 갱신.
    const poll = async () => {
      if (document.hidden) return
      try {
        const d = await api.get(`/api/group-buy/products/${productId}`)
        if (d.data?.success) {
          setDetail(d.data.data)
          qc.setQueryData(queryKeys.groupBuyProduct(productId), d.data.data)
        }
      } catch { /* silent */ }
    }
    // 🛡️ 2026-05-15 (TD-G07): jitter — 동시 사용자 많을 때 D1 thundering herd 방어
    //   2026-05-27: 마감까지 거리 기반 adaptive — 멀면 길게, 가까우면 짧게 (서버 부하 ↓, UX 유지).
    const jitter = () => {
      const deadlineMs = detail.group_buy_deadline ? safeTime(detail.group_buy_deadline) - Date.now() : Infinity
      const base = deadlineMs > 86400000 ? 20000 : deadlineMs > 3600000 ? 10000 : 5000
      return base + Math.floor((Math.random() - 0.5) * base * 0.4)
    }
    const scheduleNext = () => {
      if (cancelled) return
      timer = setTimeout(async () => {
        await poll()
        scheduleNext()
      }, jitter())
    }
    scheduleNext()
    return () => { cancelled = true; if (timer) clearTimeout(timer) }
  }, [detail?.group_buy_status, productId, qc])

  // 🛡️ 2026-05-30: 즉시판매 단일가 모델 — 단계별 tier 사다리 UI 제거 (design/groupbuy-instant-sale.md).
  //   공구가는 인원 무관 고정(최대 할인 적용)이라 group_buy_tiers 렌더링 불필요.

  // 🧭 2026-06-17: 즉시판매 단일가 모델 — 진행률 바/티어 사다리 제거 후 미사용이던 progress 변수 정리.
  // 💰 가격 파생값은 SSOT(`group-buy/pricing.ts`)에서 — 카드와 상세가 다른 할인율을 보이던 것을 막는다.
  const { unitPrice, refPrice, unitSaving, displayDiscountPct } = derivePricing(detail)
  // 🧮 파생값은 순수 모듈에서 — 셋 다 "데이터 없으면 그 자리를 비운다"는 같은 규칙이다.
  const userLoc = readCachedLoc()
  const distKm = distanceKm(userLoc, detail?.restaurant_lat, detail?.restaurant_lng)
  const total = unitPrice * quantity
  const totalSaving = unitSaving * quantity
  // 🎯 2026-07-01 (대표 "1인당 결제 최대 한도"): 셀러 설정값으로 스텝퍼 상한. 미설정=기존 10.
  // 🧾 2026-09-14: 상한의 진실은 서버(`purchase-cap.ts`)다 — 화면이 10 을 자기 상수로 들고 있어서
  //   API 를 직접 치면 100장이 사지던 구멍이 있었다. 응답이 없을 때만 화면 기본값으로 폴백한다.
  const maxQty = detail?.qty_cap && detail.qty_cap > 0
    ? detail.qty_cap
    : (detail?.max_per_person && detail.max_per_person > 0 ? detail.max_per_person : DEFAULT_QTY_CAP)
  const isJoinable = detail?.group_buy_status === 'active' || detail?.group_buy_status === 'achieved'
  // 🏷️ 2026-07-05 (대표 "옵션으로 선택"): 오픈 예정형은 구매 불가 — 사전 응모(FcfsApplyBlock)로 유도.
  // 🔔 오픈 알림 상품은 결제·사전 응모가 아니라 알림 신청 한 길이다(하단 버튼은 `useFcfsDetail` 의 gate 가 맡는다).
  const openAlert = !!(detail as { fcfs_alert?: boolean } | null)?.fcfs_alert
  const isPrelaunch = !!detail?.prelaunch && !openAlert
  // 🎭 2026-10-12 (대표 "데모인 것을 티내지마"): 데모 판정 제거 — 라벨이 통일됐고, 이 화면이
  //   데모 여부를 몰라야 응답에서 `slug`(= `demo-deal-NNN`, 유일한 데모 식별자)도 뺄 수 있다.
  const buyable = isJoinable && !isPrelaunch

  // 🎨 2026-06-16 리디자인: 스와이프 갤러리 이미지 — image_url + images/detail_images/image_urls(JSON) 병합·중복제거.
  //   🖼️ 2026-07-20: products.images(PRODUCT_DETAIL_FIELDS 기포함 — 데모 시드 3~5장) 병합 추가.
  //   🧵 2026-09-06: 병합 규칙을 `shared/detail-hero-image` 로 올렸다 — 워커 preload 가 **같은 방법으로**
  //     장수를 세야 PC 프레임(4:3 ↔ 16:9)을 맞출 수 있다. 두 벌이면 경계에서 갈려 preload 가 버려진다.
  const galleryImages: string[] = detailGalleryImages(
    detail as { image_url?: string | null; images?: string | null; image_urls?: string | null; detail_images?: string | null } | null
  )

  // 🎨 2026-06-16 리디자인: 할인코드(promo) 입력 UI 제거 — checkPromo/clearPromo 삭제.

  // 💰 이용권 딜 결제(2026-08-31) — 노출 조건·버튼·이중 게이트 설명은 `./group-buy/DealPayButton`.
  const { canPayWithDeal, dealBalance } = useCanPayWithDeal({ isLoggedIn, detail, total })
  // 🪙 2026-09-13 (대표 "딜 일부만 쓰고 결제할지 선택도 안돼"): 숫자는 전부 서버가 준다 — 사유는 `./group-buy/DealUseChooser`.
  const dealPlan = useDealPlan({ productId, qty: quantity, enabled: isLoggedIn && buyable })
  const [dealUse, setDealUse] = useState<number | null>(null)

  async function handleJoin(payWithDeal = false) {
    if (!detail) return
    trackFunnel('buy_clicked', { p: productId })
    if (!isLoggedIn) {
      localStorage.setItem('loginReturnUrl', `${window.location.pathname}?via=login&qty=${quantity}`) // 🔐 2026-11-13 돌아오면 이 수량으로 구매 창이 다시 열린다(useAgentHandoff)
      navigate(loginPathFromHere(`${window.location.pathname}?via=login&qty=${quantity}`)) // 주소로도 넘긴다: 로그인 화면이 '바로 결제로 이어져요' 라고 말할 수 있다
      return
    }

    // 🛡️ 2026-05-23 / 정정 2026-08-03: 결제수단은 **카테고리가 아니라 `deal_only`** 로 갈린다.
    //   - `deal_only=1` (교환권 — 기프티콘·KT)            → 딜 결제
    //   - `group_buy_status='active'` (**이용권 포함**)   → 토스 카드
    //   - 그 외                                          → 토스 카드
    //   ⚠️ 옛 주석은 교환권을 voucher 카테고리와 같은 말로 썼고, 그게 2026-08-03 에
    //     **"식당 이용권은 카드로 못 산다"는 오판**을 낳았다. `meal_voucher` 는 명칭 SSOT 상
    //     **이용권**이고 카드로 판다(예: 김밥천국 할인권 = 공구, Toss). 카테고리로 판정하지 말 것.
    //   정책 (CLAUDE.md): "교환권을 딜로 거래하는 것 외에는 토스페이먼츠 결제"
    // 🛡️ 2026-05-23 v3: getProductFlow SSOT (src/shared/product-flow.ts) —
    //   voucher_deal vs group_buy_toss 단일 helper. legacy 카테고리 graceful + 미래 분류 1곳 수정.
    const { flow } = resolveProductFlow(detail)

    // 💰 2026-08-31: 이용권도 딜로 살 수 있다(대표 방향 — 상품 마진 대신 현금 출구에 마진).
    //   `deal_only=1` 교환권은 원래 딜 전용이고, 이용권은 **사용자가 딜을 고른 경우에만** 이 경로.
    //   기본은 여전히 카드다 — 대다수 소비자는 딜 잔액이 없다.
    if (flow === 'voucher_deal' || payWithDeal || (canPayWithDeal && coversAll(dealPlan, dealUse))) { // 🪙 2026-10-06 딜이 총액을 다 덮으면 카드를 안 탄다 — 사유는 `DealUseChooser` 머리말
      // 딜 결제 흐름 (교환권 전용 → 2026-08-31 이후 이용권도 선택 시)
      setJoining(true)
      reportFunnel('click', productId)
      try {
        // 🛡️ 2026-06-11 (플로우 감사 갭#3/#3b): 서버가 이미 지원하는 안전장치 2개를 드디어 전송 —
        //   idempotency_key(이중탭/재시도 중복발급·이중차감 영구 차단, VoucherDetailPage:115 동일 패턴)
        //   + ref(소개 귀속 — 미전송이면 무적립이었음. 2026-10-15 에 배너는 지웠지만 이 전송은 남는다:
        //     살아 있는 레일은 매장이 제안한 딜 소개비이고 그건 이 `ref` 로만 귀속된다).
        const { getPurchaseRef } = await import('@/lib/seller-tracking') // 🔗 마지막에 연 소개 링크(24시간)
        const ref = getPurchaseRef() || undefined
        const idempotency_key = `gb_${productId}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
        const res = await api.post(`/api/group-buy/join/${productId}`, {
          quantity, payment_method: 'deal', ref, idempotency_key,
        })
        if (res.data?.success) {
          if (flow === 'voucher_deal') toast.success(t('pass.toast.voucherIssued', { defaultValue: '교환권 발급 완료' })) // 이용권은 아래 완료 화면이 말한다
          fireAffiliateTrack(res?.data?.data?.order_id ?? null, Number(id), detail?.name) // 큐레이터 적립 (fail-soft)
          invalidateVouchers()
          // 🎟️ 교환권은 교환권 보관함으로. 🪙 2026-10-06 이용권(딜 전액)은 카드 결제와 **같은 완료 화면**으로 — 종전엔 교환권 보관함으로 잘못 보냈다.
          navigate(flow === 'voucher_deal' ? '/my-gifticons' : `/group-buy/confirm-payment?deal=1&productId=${productId}&qty=${quantity}&amount=${Number(res.data?.data?.amount) || total}`)
        } else {
          toast.error(res.data?.error || t('pass.toast.exchangeFailed', { defaultValue: '교환 실패' }))
        }
      } catch (err: unknown) {
        // 💰 실패 안내 3갈래(게이트 꺼짐 / 딜 부족 / 그 외)는 `./group-buy/deal-join-error`.
        await handleDealJoinError(err, { confirmDialog, navigate })
      } finally {
        setJoining(false)
      }
      return
    }

    // 일반 공구 상품 (non-voucher) — 토스 결제 흐름
    setJoining(true)
    reportFunnel('click', productId)
    try {
      // 🛡️ 2026-06-11 (갭#3b): 토스 경로도 ref 전송 — init 응답 metadata 에 실려 confirm 까지 전파.
      const { getPurchaseRef: getRef } = await import('@/lib/seller-tracking') // 🔗 마지막에 연 소개 링크(24시간)
      const initRes = await api.post(`/api/group-buy/join/${productId}`, {
        quantity, payment_method: 'toss', ref: getRef() || undefined,
        // 🪙 안 고르면 아예 안 보낸다 → 서버가 종전대로 '최대한'. 값은 서버가 잔액·카드최소액으로 클램프한다.
        ...(dealUse == null ? {} : { deal_use: dealUse }),
      })
      if (!initRes.data?.success) {
        toast.error(initRes.data?.error || t('pass.toast.payInitFailed', { defaultValue: '공구 결제 시작 실패' }))
        return
      }
      const { orderId, amount, orderName, clientKey: serverClientKey, flow: serverFlow, dealUsed: serverDealUsed } = initRes.data.data as { orderId: string; amount: number; orderName: string; clientKey?: string; flow?: 'redirect' | 'widget' | 'invalid'; dealUsed?: number }
      if (!serverClientKey) {
        toast.error(t('pass.toast.paymentNotConfigured', { defaultValue: '결제 시스템이 설정되지 않았습니다. 관리자에게 문의해주세요.' }))
        return
      }
      // 🛡️ 2026-05-23 belt-and-suspenders: 클라이언트도 키 형식 직접 감지 →
      //   server flow 가 캐시/오감지로 widget 키에 'redirect' 반환해도 강제로 widget 으로 보정.
      //   SDK 의 "결제위젯 연동 키는 지원하지 않습니다" 에러 영구 차단.
      const flow = resolveTossFlow(serverFlow, serverClientKey)
      if (flow === 'invalid') {
        toast.error(t('pass.toast.paymentNotConfigured', { defaultValue: '결제 시스템이 설정되지 않았습니다. 관리자에게 문의해주세요.' }))
        return
      }

      // 🛡️ 2026-06-11 (갭#3b): ref 를 success URL 로 전파 → confirm 페이지가 confirm-toss body 에 전달
      //   (서버 :1009 는 이미 body.ref 검증·적립 지원 — 전달만 끊겨 있었음).
      const _ref = getRef() || ''
      const successQs = new URLSearchParams({ productId: String(productId), qty: String(quantity), ...(_ref ? { ref: _ref } : {}) }).toString()
      const failQs = new URLSearchParams({ productId: String(productId) }).toString()
      const successPath = `/group-buy/confirm-payment?${successQs}`
      const failPath = `/pass/${productId}?fail=1&${failQs}`

      // 🛡️ 2026-05-23 v7: 모든 키 widgets() API 경로 (payment V2 폐기 — 사용자 환경에서 작동 안 함).
      const params = new URLSearchParams({
        orderId,
        amount: String(amount),
        orderName,
        clientKey: serverClientKey,
        successUrl: successPath,
        failUrl: failPath,
      })
      // 🧾 결제 화면 '결제 상품' 칸의 표시용 값(이 화면이 이미 가진 것 — 새 fetch 0). ⚠️ 금액 판단엔 안 쓴다 · /confirm 이 재검증. 사유: `src/shared/pay-summary.ts`
      appendPaySummary(params, {
        image: detail?.image_url || undefined,
        merchant: detail?.restaurant_name || undefined,
        origAmount: Number(detail?.original_price) || undefined,
        qty: quantity,
        // 🪙 부분결제: **서버가 계산한** 딜 사용액만 싣는다(게이트 OFF 면 서버가 0 → 화면도 무언).
        dealUsed: Number(serverDealUsed) || undefined,
        dealMax: Number(dealPlan?.max_deal_usable) || undefined,  // 🪙 2026-09-19 "C안": 결제 화면 조절 상한(서버 값 — 화면이 잔액으로 추정 X)
      })
      navigate(`/pay/widget?${params.toString()}`)
    } catch (err: unknown) {
      const e = err as { response?: { status?: number; data?: { error?: string; code?: string } }; code?: string; message?: string }
      if (e?.code === 'USER_CANCEL') return  // 사용자 명시 취소
      if (e?.response?.status === 429) {
        toast.error(t('pass.toast.retryLater', { defaultValue: '잠시 후 다시 시도해주세요.' }))
        return
      }
      const msg = e?.response?.data?.error || t('pass.toast.joinFailed', { defaultValue: '결제를 시작하지 못했어요. 다시 눌러 주세요' })
      toast.error(msg)
    } finally {
      setJoining(false)
    }
  }

  if (loading) {
    // 🎨 2026-07-01 (대표 "로더 전면 통일"): 소비자 로딩을 유어딜 BrandLoader(SSOT)로 통일.
    //   ⚠️ SSR seed(`__SSR_INITIAL_DETAIL__`) 있으면 loading=false 라 이 로더는 seed-miss/콜드 SPA 이동에만 노출.
    return <BrandLoader fullScreen />
  }
  if (!detail) {
    return (
      <div className="min-h-[100dvh] flex flex-col items-center justify-center bg-white dark:bg-[#11141C] text-gray-900 dark:text-white">
        <p className="font-bold mb-3">{t('pass.notFound', { defaultValue: '상품을 찾을 수 없습니다' })}</p>
        <button onClick={() => navigate('/map')} className="px-4 py-2 bg-brand text-white rounded-lg text-[15px] font-bold">{t('pass.backToList', { defaultValue: '이용권 보러 가기' })}</button>
      </div>
    )
  }

  // 🏨 2026-11-03 숙소·예약 통일 ② [UNLOCK_LOADING 대표 허가]: 숙소가 이 화면(/pass)으로 들어오면 객실·날짜 없이 열렸다 — 숙소 상세로(꼬리표 ?aff 그대로).
  if (detail.category === 'stay_voucher' && !searchParams.get('nostay')) return <Navigate replace to={`/stays/${detail.id}${window.location.search}`} />
  // 📑 구역 탭 목록 — PC 탭과 폰 탭(2026-11-02 C안)이 **같은 목록**을 쓴다(두 벌이면 갈린다).
  const sectionTabs = [
            // 🩸 2026-09-25: 이 탭이 **무조건** 떠서, 설명·소개가 빈 상품에선 눌러도 안 가는 탭이 됐다
            //   (섹션은 내용이 없으면 스스로 사라진다). 이웃 탭들과 같은 모양으로 조건을 붙이고,
            //   판정은 섹션과 **같은 함수**(`hasStoreIntro`)를 쓴다 — 두 벌이면 언젠가 갈린다.
            ...(hasStoreIntro({ description: detail.description, productName: detail.name,
              longDescription: (detail as { long_description?: string | null }).long_description,
              sellerBio: (detail as { seller_bio?: string | null }).seller_bio })
              ? [{ id: 'gb-sec-store', label: t('pass.storeIntro.title', { defaultValue: '가게 소개' }) }] : []),
            ...((detail.restaurant_address || (detail.restaurant_lat && detail.restaurant_lng)) ? [{ id: 'gb-sec-location', label: t('pass.location.title', { defaultValue: '매장 위치' }) }] : []),
            { id: 'gb-sec-info', label: t('pass.tabs.info', { defaultValue: '이용권 정보' }) },
            ...(Number(detail.review_count || 0) > 0 ? [{ id: 'gb-sec-reviews', label: t('pass.tabs.reviews', { defaultValue: '리뷰' }) }] : []),
  ]
  /** 폰 탭은 칸이 좁아 이름만 짧게 — 구역(id)은 PC 와 같다. */
  const MOBILE_TAB_LABEL: Record<string, string> = { 'gb-sec-store': t('pass.tabs.mobileProduct', { defaultValue: '상품 정보' }), 'gb-sec-location': t('pass.tabs.mobileStore', { defaultValue: '매장' }), 'gb-sec-info': t('pass.usageGuide.title', { defaultValue: '이용 안내' }) }
  const mobileTabs = [
    ...sectionTabs.filter((t) => t.id !== 'gb-sec-reviews').map((t) => ({ id: t.id, label: MOBILE_TAB_LABEL[t.id] || t.label })),
    { id: 'gb-sec-reviews', label: Number(detail.review_count || 0) > 0 ? t('pass.tabs.reviewsCount', { defaultValue: '리뷰 {{count}}', count: formatNumber(Number(detail.review_count)) }) : t('pass.tabs.reviews', { defaultValue: '리뷰' }) },
  ]

  return (
    <div className={`gbd ${PASS_PAGE_BG}`} style={{ color: 'var(--gbd-ink)', minHeight: '100dvh' }}>{/* 🎟️ 10-11 D안: 모바일 회색 바탕 위 흰 카드 */}
      {/* 🛡️ 2026-05-15: SEO 풀 적용 — JSON-LD Product/Offer schema + 동적 OG image */}
      <SEO
        title={passDetailTitle(detail.name, detail.restaurant_name, detail.restaurant_address)}
        /* 📝 2026-10-15 [UNLOCK_LOADING] (대표 승인 "응 승인할게 해줘") — 설명도 서버와 같은 SSOT.
           종전 이 자리는 `… 이용권 — N명 함께 구매 중` 이었고 **활성 359건 중 357건이 `0명`** 이라
           검색 스니펫이 "아무도 안 산 물건" 이라고 말했다(그 기제는 애초에 없다 — 즉시판매 단일가).
           게다가 가게명을 두 번 말하고 별점·지역·정가를 버려, react-helmet 이 서버 메타를 덮는
           Googlebot 쪽만 나쁜 문장을 받고 있었다. 근거·규율은 `shared/seo/detail-description.ts`. */
        description={passDetailDescription(detail)}
        url={`/pass/${productId}`}
        noindex={(detail as { search_hidden?: boolean }).search_hidden === true} /* 🔎 2026-12-14 판매자 외부 검색 미노출 — 서버 메타와 대칭 */
        image={detail.image_url || `https://urdeal.kr/api/og/group-buy/${productId}.png`}
        type="product"
        jsonLd={[{
          '@context': 'https://schema.org',
          '@type': 'Product',
          name: detail.name,
          description: detail.description || `${detail.restaurant_name || ''} ${detail.name} 이용권`,
          image: detail.image_url ? [detail.image_url] : undefined,
          brand: detail.restaurant_name ? { '@type': 'Brand', name: detail.restaurant_name } : undefined,
          offers: {
            '@type': 'Offer',
            url: `https://urdeal.kr/pass/${productId}`,
            priceCurrency: 'KRW',
            price: unitPrice,
            availability: detail.group_buy_status === 'active' || detail.group_buy_status === 'achieved'
              ? 'https://schema.org/InStock'
              : 'https://schema.org/OutOfStock',
            seller: detail.seller_name ? { '@type': 'Organization', name: detail.seller_name } : undefined,
          },
          ...(detail.restaurant_lat && detail.restaurant_lng ? {
            address: detail.restaurant_address ? {
              '@type': 'PostalAddress',
              streetAddress: detail.restaurant_address,
              addressCountry: 'KR',
            } : undefined,
            geo: {
              '@type': 'GeoCoordinates',
              latitude: detail.restaurant_lat,
              longitude: detail.restaurant_lng,
            },
          } : {}),
        }, {
          // Breadcrumb
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: '홈', item: 'https://urdeal.kr/' },
            { '@type': 'ListItem', position: 2, name: '동네딜', item: 'https://urdeal.kr/' }, // 종전 `/group-buy` 는 홈으로 301 — 빵부스러기가 리다이렉트를 가리켰다
            { '@type': 'ListItem', position: 3, name: detail.name, item: `https://urdeal.kr/pass/${productId}` },
          ],
        }]}
      />

      {/* WCAG AA: skip-link */}
      <a href="#gb-main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-gray-900 focus:text-white focus:px-3 focus:py-2 focus:rounded-lg focus:text-[15px] focus:font-bold">
        {t('pass.skipToContent', { defaultValue: '본문으로 건너뛰기' })}
      </a>

      <DetailFloatingHeader
        productId={detail.id}
        title={detail.name}
        /* 🔗 2026-10-15 [UNLOCK_LOADING] (대표 결재 "응 결재 해줄게 해줘") — 공유 카드도 검색과 같은 SSOT.
            종전 문구는 세 가지를 **동시에** 틀리고 있었다(전부 라이브 실측):
              ① 참여 인원수 — 활성 이용권 359건 중 **357건이 `group_buy_current = 0`** 이라 `0명` 이었다.
                 그리고 이 상품은 모여서 사는 게 아니다(2026-05-30 A2 즉시판매 단일가 · 2026-09-04 "마감 개념은 없어").
              ② 제목의 '공구 참여' — 폐기된 개념인데 **제목은 전 경로에 실린다**(commerce 카드 포함).
              ③ 추천 보너스 약속 — 라이브 `user_referral_bonus_pct` 가 **0** 이다(2026-08-23 대표 "심플 모델").
                 **안 주는 보상을 약속하고 있었다** — 2026-10-06 에 `MyVouchersPage` 의 공유 모달을 같은
                 이유로 지웠는데 이 자리가 남아 있었다.
            ⇒ 제목·설명을 서버 og 와 **같은 함수**로 받는다(한 링크가 받는 쪽에 따라 다른 말을 하지 않는다). */
        shareTitle={passDetailTitle(detail.name, detail.restaurant_name, detail.restaurant_address)}
        shareDescription={passDetailDescription(detail)}
        shareImageUrl={passShareCardUrl(productId, undefined, detail.image_url)}
        shareLink={shareLink}
        myUserId={myUserId}
        price={Number((detail as { deal_only?: number }).deal_only) === 1 ? undefined : detail.price}
        discountPct={displayDiscountPct}
        heroRef={heroRef}
        onBack={goBack}
        overPhoto
      />

      {/* 🖥️ 2026-07-19 (대표 승인 — 그루폰식 상세): lg+ = [좌 넓은 콘텐츠(갤러리+본문)] + [우 360px sticky 구매박스].
          이전 2단(좌 sticky 갤러리 | 우 본문)에서 그루폰 딜 상세 구조로 전환. 모바일(<lg)은 세로 1열 +
          하단 고정 구매바 그대로(불변). */}
      {/* 🏷️ 2026-08-19 (대표 확정 — 상세 1안 "그루폰 정석"): PC 는 제목·별점·주소가 사진 **위**. 모바일은 그대로. */}
      {/* 🧭 2026-08-30 (대표 — 그루폰식 카테고리바): 사진 **위** 한 줄. 이 페이지는 헤더가 뜬다 → overlayHeader */}
      {/* 🎟️ 10-11 D안: 모바일은 사진이 맨 위부터 — 빵부스러기는 PC 만(대표 "부연설명이 많다"). */}
      <div className="hidden lg:block"><DetailBreadcrumb items={voucherCrumbs(detail.category)} overlayHeader /></div>

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-8 lg:max-w-[1200px] lg:mx-auto lg:items-start lg:pt-1">
      <div className="lg:min-w-0">{/* 좌측 콘텐츠 컬럼 */}
      {/* 🎨 2026-06-16 리디자인: 이미지 갤러리 (fixed 헤더가 위에 floating)
          🖼️ 2026-08-19 (대표 시안 — 그루폰 상세): 사진이 여러 장이면 PC 에서 [좌 대형 + 우 썸네일]로
          펴고, 마지막 썸네일의 `+N` 으로 전체 사진 모달을 연다. 모바일은 스와이프 그대로.
          레이아웃/상태는 `DetailGallery`(SSOT)로 추출 — 이 파일은 배지만 넘긴다. */}
      <div ref={heroRef} className="relative lg:rounded-2xl lg:overflow-hidden" style={{ background: 'var(--gbd-card)' }}>
        <DetailGallery
          images={galleryImages}
          alt={detail.name}
          fallback={<CategoryFallbackIcon cat={detail.category} />}
          overlay={detail.group_buy_status === 'expired' || detail.group_buy_status === 'cancelled' ? null : <StoreShortsPill productId={detail.id} />}
          badges={
            <>
              <div style={{ position: 'absolute', inset: '0 0 auto 0', height: 110, pointerEvents: 'none', background: 'linear-gradient(180deg, rgba(0,0,0,.4), transparent)' }} />
              <div style={{ position: 'absolute', inset: 'auto 0 0 0', height: 120, pointerEvents: 'none', background: 'linear-gradient(0deg, rgba(0,0,0,.32), transparent)' }} />
              <div style={{ position: 'absolute', left: 16, bottom: 17, display: 'flex', alignItems: 'center', gap: 6 }}>
                {/* 🧭 2026-08-30: 사진 위 카테고리 칩을 뺐다. 바로 위 빵부스러기가 같은 말을 하고 있어
                    중복이었고, 게다가 이 칩은 **자체 라벨 맵**을 들고 있어 명칭 SSOT 와 어긋났다
                    ('뷰티'/'숙박'/'액티비티' — SSOT 는 미용/숙소/기타). 사진 위엔 할인율만 남긴다. */}
                {detail.group_buy_status === 'expired' && <span style={{ padding: '5px 9px', borderRadius: 6, background: 'rgba(55,55,55,.78)', color: '#fff', fontSize: 12, fontWeight: 500 }}>{t('pass.badge.closed', { defaultValue: '마감' })}</span>}
                {detail.group_buy_status === 'cancelled' && <span style={{ padding: '5px 9px', borderRadius: 6, background: 'var(--gbd-danger)', color: '#fff', fontSize: 12, fontWeight: 500 }}>{t('pass.badge.cancelled', { defaultValue: '취소' })}</span>}
              </div>
            </>
          }
        />
      </div>

      {/* 🔁 2026-10-31 (대표 "이용권 이름을 사진 밑으로"): PC 제목은 사진 **아래**(폰과 같은 순서). */}
      <DetailTitleHeader name={detail.name} storeName={detail.restaurant_name} address={detail.restaurant_address}
        phone={detail.restaurant_phone} rating={detail.avg_rating} reviewCount={detail.review_count}
        openAlert={openAlert} onnuri={(detail as { onnuri_merchant?: boolean }).onnuri_merchant} />
      <main id="gb-main" role="main">
        {/* 🖥️ 2026-07-19 그루폰식 섹션 탭 — PC 전용(클릭 → 해당 섹션 스크롤). 모바일은 세로 스택이라 불필요. */}
        <nav className="hidden lg:flex items-center gap-1 mt-5 mb-5 px-2 py-1 rounded-2xl bg-[var(--gbd-card)] shadow-lift" aria-label={t('pass.tabs.pcAriaLabel', { defaultValue: '상세 섹션' })}>
          {sectionTabs.map((tab) => (
            <button key={tab.id} onClick={() => document.getElementById(tab.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              style={{ padding: '11px 15px', fontSize: 15, fontWeight: 700, color: 'var(--gbd-ink2)', background: 'transparent', border: 'none', cursor: 'pointer' }}>
              {tab.label}
            </button>
          ))}
          {/* 핀/공유 — 모바일 플로팅 헤더가 lg:hidden 이라 PC 는 여기서 제공 */}
          <span className="ml-auto flex items-center gap-1 pb-1">
            <PinButton productId={detail.id} price={detail.price} variant="detail-floating" className="!w-9 !h-9 shrink-0" />
            <KakaoShareButton
              title={passDetailTitle(detail.name, detail.restaurant_name, detail.restaurant_address)}
              description={passDetailDescription(detail)}
              imageUrl={passShareCardUrl(productId, undefined, detail.image_url)}
              link={shareLink}
              buttonText="구매하기"
              {...(Number((detail as { deal_only?: number }).deal_only) === 1 ? {} : {
                salePrice: detail.price,
                discountRate: displayDiscountPct,
                secondaryButtonText: '자세히 보기',
              })}
              compact
              className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 hover:bg-gray-100 dark:hover:bg-[#1D1F29]"
            />
          </span>
        </nav>
        {/* 🗑️ 2026-10-15 (대표 결재 "0.5% 레퍼럴은 아예 없어"): `?ref=` 진입 배너 제거.
            그 배너는 "참여 시 양쪽 0.5% 보너스 딜" 을 약속했는데 라이브는 그 반대였다 —
            `user_referral_bonus_pct` 0 · `influencer_commission_pct` 0 · `invite_reward_enabled` 행 부재,
            그리고 원장 `point_transactions.type='referral_bonus'` 가 **0행**(한 번도 지급된 적 없음).
            🔒 소개 귀속은 안 깨진다 — `?ref=` 저장은 아래 `storeAffiliateRef` effect 가 직접 하고,
            결제 때 `getPurchaseRef()` 로 실려 간다(살아 있는 레일 = 매장이 제안한 딜 소개비).
            되살리려면 배너를 새로 쓸 것: 비율·수령자가 2026-08 이후 정책과 다르다. */}

        {/* 🛍️ 2026-10-24 (대표 승인 "그루폰식") → 🔤 2026-10-25 D안: [가게 · 종류 · 지역] → 제목 → 별점 → 주소 → 가격.
            옵션 카드는 고른 옵션과 구매만. 서버 첫 화면(`detail-ssr-body.ts`)과 같은 클래스(`PASS_HEAD`)를 쓴다. */}
        <PassHeadCard merchant={detail.restaurant_name} category={detail.category} address={detail.restaurant_address}
          onnuri={(detail as { onnuri_merchant?: boolean }).onnuri_merchant} isPrelaunch={isPrelaunch} name={detail.name} distKm={distKm}
          buyers={Number((detail as { sold_count?: number }).sold_count ?? detail.group_buy_current) || 0} rating={detail.avg_rating} reviewCount={detail.review_count}
          unitPrice={unitPrice} refPrice={refPrice} discountPct={displayDiscountPct} />
        {/* 🛍️ 2026-10-25 대표 확정 **E안**(*"구매하기 버튼이 2개가 동시에 있어"*): 본문 '옵션 선택' 카드를 걷었다 —
            구매하기는 하단 바 **하나**, 수량은 그 바가 여는 구매 창에서 고른다(PC 는 우측 구매 상자). */}

        {/* 🎁 2026-11-02 대표 *"통합"*: 따로 뜨던 '내 링크로 팔리면 N% 적립' 배너는 아래 팔아보기 한 줄(B안 '딜 N%')로 합쳤다. */}

        {/* 🗓️ 2026-09-04 (대표 "마감 개념은 없어"): 'D-N 마감' 배너 제거 — 마감이 아무것도 안 막는데
            남겨 두면 없는 마감을 소비자에게 알리는 거짓말이 된다. 구매 후 사용 기간은 별개 축이다. */}

        {/* 🎯 추첨 응모 — 이 상품이 추첨 대상일 때만(결제 없음). 아니면 렌더 0. */}
        <div id="fcfs-apply-block"><FcfsApplyBlock productId={Number(id)} reserve={!!(detail as { fcfs_enabled?: boolean }).fcfs_enabled} reserveDeadline={(detail as { fcfs_deadline?: string | null }).fcfs_deadline} reserveAlert={openAlert} /></div>{/* 📏 2026-12-12 응모 칸 자리 예약(밀림 0) — FcfsApplyBlock 머리말 */}

        {/* 📑 2026-11-02 대표 확정 상세 **C안**: 폰도 구역 탭(PC 탭과 같은 구역 id). 머리줄 밑에 붙어 따라온다. */}
        <DetailSectionTabs tabs={mobileTabs} />

        {/* 🃏 2026-10-11 (대표 확정 D안 — PC 포함): 섹션 구분은 하이라인이 아니라 **카드**(`PASS_CARD`).
            셀러 카드는 모바일에선 걷고(가게 입구는 매장 카드 '가게 보기') PC 에선 카드로 남긴다 — SNS 링크가 여기만 있다. */}
        <div className={`hidden lg:block lg:empty:hidden ${PASS_CARD}`}><SellerCard d={detail} onProfile={goStore} storeShown={!!(detail.restaurant_address || (detail.restaurant_lat && detail.restaurant_lng))} /></div>

        {/* 🏪 상품 구성 + 가게 소개 — 2026-09-24 대표 문서 ①("소개란이 따로 있었으면 좋겠다").
            `description` 이 `UsageGuide` 꼬리에 붙어 있던 것을 여기로 옮기고, 서버가 이미 보내면서
            아무도 안 그리던 `long_description`·`seller_bio` 를 함께 그린다. 값 없으면 스스로 사라진다. */}
        <div className={`${PASS_CARD} empty:hidden`}><StoreIntro description={detail.description} productName={detail.name} longDescription={(detail as { long_description?: string | null }).long_description}
          sellerBio={(detail as { seller_bio?: string | null }).seller_bio} sellerAvatar={detail.seller_avatar}
          sellerName={detail.seller_name} storeName={detail.restaurant_name} /></div>

        {/* 📍 2026-10-27 (대표 "지도 섹션이 상품 구성 아래에 나와야"): 상품 구성 바로 다음으로 올렸다.
            매장 위치 — 추출: StoreLocation(테두리 제거 + 전화 버튼 신설). 지도는 **잠금 lazy** 라
            여기서 감싸 넘긴다(그 lazy 경계를 옮기면 로딩 최적화 잠금 계약이 흔들린다). */}
        {(detail.restaurant_address || (detail.restaurant_lat && detail.restaurant_lng)) && (
          <>
            <div className={PASS_CARD}><StoreLocation onProfile={detail.seller_handle || detail.seller_username || detail.seller_id ? goStore : undefined /* 파는 사람이 없으면 갈 가게 페이지가 없다(2026-12-25: 눌러도 아무 일도 없는 버튼이었다) */}
              name={detail.restaurant_name} address={detail.restaurant_address} phone={detail.restaurant_phone}
              lat={detail.restaurant_lat} lng={detail.restaurant_lng} sellerId={detail.seller_id} productId={detail.id}
              map={(
                <DeferUntilVisible minHeight={172}>
                  <Suspense fallback={<div style={{ height: 172, background: 'var(--gbd-chip)' }} />}>
                    <RestaurantMiniMap bare name={detail.restaurant_name} address={detail.restaurant_address} lat={detail.restaurant_lat} lng={detail.restaurant_lng} placeUrl={detail.kakao_place_url} />
                  </Suspense>
                </DeferUntilVisible>
              )}
            /></div>
          </>
        )}



        {/* 🔴 2026-09-01 (디자인 방향 PR A): 3열 균등 신뢰 스트립(안전결제/정식판매/환불보장) 삭제 —
            CTA 위 한 줄("토스로 3초 안전결제 · 미사용 시 100% 자동환불")이 같은 말을 이미 한다. */}

        {/* 🎟️ 2026-09-15 (대표 확정 "안 B") — 이 자리에 있던 **고정 3줄**을 지우고 실제 스펙표를 올린다.
            ## 무엇이 문제였나 (라이브 /group-buy/2888 실측)
              ① 세 줄이 `['즉시 교환권 발급', '전 지점 사용', …]` 하드코딩이라 **상품과 무관하게 항상 같다**.
              ② 그중 **"전 지점 사용"은 거짓일 수 있다** — 2888(홍대돈까스)은 전주 단일 매장인데 그렇게 나갔다.
                 손님이 다른 지점에 가서 못 쓰면 분쟁이다. 지어낸 문장은 디자인이 아니라 사고다.
              ③ "즉시 교환권 발급"은 바로 위 가격 줄이, 나머지는 아래 `UsageGuide` 가 이미 말한다(3중).
            ## 무엇으로 바꿨나
            `UsageGuide`(사용기한·사용 방법 + 접히는 3단계 + 유의사항)를 **여기로 올린다**. 값이 실제로
            있는 것만 말하고, 없으면 그 행이 스스로 폴백한다. 아래에 있던 같은 블록은 제거했다(중복).
            ⚠️ 상단 탭 `gb-sec-info`(라벨 '이용권 정보')가 이 앵커로 스크롤한다 — id 는 유지해야 한다. */}
        <div id="gb-sec-info" className={PASS_CARD} style={{ scrollMarginTop: 116 }}>
          <UsageGuide voucherExpiry={detail.voucher_expiry} voucherTerms={detail.voucher_terms} callBooking={(detail as { call_booking?: boolean }).call_booking} unusableDates={(detail as { unusable_dates?: string[] }).unusable_dates} unusableWeekdays={(detail as { unusable_weekdays?: number[] }).unusable_weekdays} openDates={(detail as { open_dates?: string[] }).open_dates} />
        </div>

        {/* 대표 메뉴 — 백엔드 menu 데이터 있을 때만 (data-gate; docs/design/group-buy-detail.md). 추출: DealMenuList */}
        <div className={`${PASS_CARD} empty:hidden`}><DealMenuList menuItems={((detail as { menu?: DealMenuItem[] }).menu) || []} /></div>

        {/* 🎁 2026-12-22: '이 이용권 팔기' 를 구성·위치·이용 안내 **아래**로. 사러 온 손님에게 파는 안내가 먼저 나오지 않게(B안 모양은 그대로). */}
        <div className={`${PASS_CARD} empty:hidden`}>{openAlert ? <OwnerOfThisStoreRow name={detail.restaurant_name} address={detail.restaurant_address} /> : <SellThisCard productId={detail.id} price={detail.price} sellerId={detail.seller_id as number | null} hideForOwner={isOwnProduct} />}</div>

        {/* 👤 주인용 '관리하기' 는 구매 자리(PC 상자·모바일 바)로 옮겼다 — 2026-10-18 */}

        {/* 후기·평점 — 신뢰 레버 (디자이너 후속 제안). 기존 ProductReviews 재사용(lazy, 빈 상태/작성 폼 내장). */}
        {/* 🎬 다녀온 사람들(영상·블로그·유어딜 추천) — 2026-11-04 대표 *"유의사항과 리뷰 사이에 컨텐츠들 넣어줘"*(가격 아래 → 리뷰 아래 → 여기).
            0개면 칸이 없다. 근처에 와야 받는다(첫 화면 무게 0). */}
        <div className={PASS_CARD}><CreatorContentLazy productId={detail.id} onBuy={buyFromContent}
          buy={{ store: detail.restaurant_name ?? null, price: unitPrice, discountPct: displayDiscountPct || null, image: galleryImages[0] ?? null }} /></div>
        <div id="gb-sec-reviews" className={PASS_CARD} style={{ padding: '20px 16px', scrollMarginTop: 116 }}>
          <DeferUntilVisible minHeight={80}>
            <Suspense fallback={<div style={{ height: 80, background: 'var(--gbd-chip)', borderRadius: 12 }} />}>
              <ProductReviews productId={productId} limit={5} />
            </Suspense>
          </DeferUntilVisible>

          {/* 🎟️ 2026-07-06 (§2-B B1): 인플루언서 공구 제안 — GB_ENGINE_ENABLED 게이트(기본 OFF, 미노출) */}
          {GB_ENGINE_ENABLED && detail && !isOwnProduct && (
            <button
              onClick={() => setShowPropose(true)}
              style={{ marginTop: 14, width: '100%', padding: '11px', borderRadius: 12, fontSize: 13, fontWeight: 500 }}
              className="border border-emerald-300 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10"
            >
              {t('pass.proposeToStore', { defaultValue: '이 매장에 공구 제안하기' })}
            </button>
          )}
        </div>
        {GB_ENGINE_ENABLED && showPropose && detail && (
          <Suspense fallback={null}>
            <GbProposeModal productId={Number(productId)} listPrice={Number(detail.price)} productName={detail.name} onClose={() => setShowPropose(false)} />
          </Suspense>
        )}

        {/* 🗑️ 2026-07-07 폴드-아래 게이트 센티넬: 이 지점이 뷰포트 600px 안에 들어오면 다른 공구 fetch. */}
        <div ref={otherDealsSentinelRef} aria-hidden style={{ height: 1 }} />
        {/* 이 셀러의 다른 공구 — 가로 스크롤. 추출: OtherDealsRow(fetch/IO 게이팅은 여기 소유 — 불변) */}
        <div className={`${PASS_CARD} empty:hidden`}><OtherDealsRow deals={otherDeals} sellerHandle={detail.seller_handle} sellerUsername={detail.seller_username} /></div>
        <div className={`${PASS_CARD} empty:hidden`}><OtherDealsRow deals={similar} title={t('pass.similar.title', { defaultValue: '비슷한 이용권' })} /></div>

        <div className="lg:hidden" style={{ height: 112 }} />
      </main>
      </div>{/* /좌측 콘텐츠 컬럼 */}

      {/* 🖥️ 우측 sticky 구매 박스 — PC 전용(모바일은 하단 고정 구매바). 상태/핸들러 공유(controlled). */}
      <aside className="hidden lg:block lg:sticky lg:top-[116px] lg:self-start lg:pb-10">
        <PayFailNotice {...payFailed} className="mb-5" />
        <DealPurchaseBox
          name={detail.name}
          discountPct={displayDiscountPct}
          unitPrice={unitPrice}
          refPrice={refPrice}
          unitSaving={unitSaving}
          totalSaving={totalSaving}
          total={total}
          quantity={quantity}
          setQuantity={setQuantity}
          maxQty={maxQty}
          maxPerPerson={detail.max_per_person}
          buyable={buyable}
          isJoinable={isJoinable}
          isPrelaunch={isPrelaunch}
          joining={joining}
          onBuy={() => handleJoin()}
          onPrelaunchApply={() => document.getElementById('fcfs-apply-block')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
          dealSlot={<DealUseChooser plan={!isPrelaunch && isJoinable ? dealPlan : null} value={dealUse ?? defaultDealUse(dealPlan)} onChange={setDealUse} />}
          allDeal={canPayWithDeal && !isPrelaunch && isJoinable && coversAll(dealPlan, dealUse)}
          isOwner={isOwnProduct} onManage={manageOwn}
        />
      </aside>
      </div>{/* /lg 그루폰식 그리드 */}

      {/* 🧺 2026-09-15: 하단 결제 바를 `DealBottomBar` 로 분리했다(로직 불변) — 이 파일이 동결선에
          붙어 있어 장바구니 '담기' 한 줄을 넣을 자리가 없었다. 규칙의 처방은 깎기가 아니라 분리다. */}
      <DealBottomBar
        notice={<PayFailNotice {...payFailed} className="mb-3" />}
        isJoinable={isJoinable} isPrelaunch={isPrelaunch} buyable={buyable} joining={joining}
        quantity={quantity} total={total} setQuantity={setQuantity} maxQty={maxQty} maxPerPerson={detail.max_per_person}
        unitPrice={unitPrice} refPrice={refPrice} discountPct={displayDiscountPct}
        minReviewLevel={detail?.min_review_level}
        dealPlan={!isPrelaunch && isJoinable ? dealPlan : null} dealUse={dealUse} setDealUse={setDealUse}
        canPayWithDeal={canPayWithDeal} dealBalance={dealBalance}
        productId={productId} onJoin={handleJoin} isOwner={isOwnProduct} onManage={manageOwn}
        summary={{ name: detail.name, store: detail.restaurant_name, image: galleryImages[0] }}
      />
      {ownerSheet}
    </div>
  )
}
