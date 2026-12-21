import { lazy, Suspense, useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef } from 'react'
import { TicketStubIcon, OkIcon, BadIcon, PinIcon } from '@/components/icons/urdeal-icons'
import { safeTime } from '@/utils/safe-date'
import { useNavigate, useSearchParams } from 'react-router-dom'

// 🛡️ 2026-05-27 (loading P1): VoucherMap (Kakao Maps SDK ~150KB) 별도 chunk lazy.
//   사용자가 '지도 보기' 토글 시만 로드 → 초기 paint 영향 0.
const VoucherMap = lazy(() => import('./my-vouchers/VoucherMap'))
import { useTranslation } from '@/lib/i18n-lite'
import SEO from '@/components/SEO'
import { ArrowLeft, QrCode } from 'lucide-react'
import { useMyVouchers } from '@/hooks/queries'
import { WalletPageWrapper } from '@/components/wallet/WalletAtoms'
import { formatNumber } from '@/utils/format'
import WalletRecommend from './my-vouchers/WalletRecommend'
import { cfImage, cfImageOnError } from '@/utils/cf-image'
import VoucherDisputeBanner from '@/components/voucher/VoucherDisputeBanner'
import { EmptyVouchers } from './my-vouchers/WalletEmpty'
import BrandLoader from '@/components/brand/BrandLoader'
import VoucherTicket from './my-vouchers/VoucherTicket'
import WalletRow from './my-vouchers/WalletRow'
import ExpiryNotice from './my-vouchers/ExpiryNotice'
import FirstVoucherSheet from './my-vouchers/FirstVoucherSheet'
import QRModal from './my-vouchers/QRModal'
import { isStoreVoucher, isUsableWalletItem } from '@/shared/voucher-wallet'
import AddToHomeHint from '@/components/AddToHomeHint'
import type { Voucher, ViewMode } from './my-vouchers/types'


// 🎨 2026-06-20 화면2 지도 — 거리/도보 시간 (Haversine, 시안 "320m · 도보 4분")
function haversineMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}
function formatDistance(m: number): string {
  return m < 1000 ? `${Math.round(m / 10) * 10}m` : `${(m / 1000).toFixed(1)}km`
}
function walkMinutes(m: number): number {
  return Math.max(1, Math.round(m / 75)) // 약 4.5km/h (75m/분) — 시안 320m→4분
}

const STATUS_MAP = {
  unused: { labelKey: 'voucher.status.unused', color: 'bg-green-100 text-green-700', icon: TicketStubIcon },
  used: { labelKey: 'voucher.status.used', color: 'bg-gray-100 dark:bg-[#1D1F29] text-gray-500 dark:text-gray-400', icon: OkIcon },
  expired: { labelKey: 'voucher.status.expired', color: 'bg-red-100 text-red-600', icon: BadIcon },
  refunded: { labelKey: 'voucher.status.refunded', color: 'bg-yellow-100 text-yellow-700', icon: BadIcon },
} as const


export default function MyVouchersPage() {
  const navigate = useNavigate()
  const { t, i18n } = useTranslation()
  // 🛡️ 2026-05-22 P1 영구 fix: useState+useEffect+직접 fetch → useMyVouchers().
  //   localStorage initialData (즉시 0ms 표시) + 2분 stale + 페이지 전환 시 dedup.
  // 🛡️ 2026-07-02: isError 분기 — 훅이 캐시 없는 실패를 throw 하게 바뀜(빈 지갑 위장 방지).
  const { data: vouchersRaw, isLoading: loading, isError, refetch } = useMyVouchers()
  // 🎨 2026-06-21 (개선 #1): vouchers/mapVouchers/onMarkerClick 메모이즈 — 지도 카드 선택 시
  //   리렌더마다 VoucherMap effect 재실행(지도 재초기화·깜빡임)되던 것 방지.
  const vouchers = useMemo(() => (vouchersRaw ?? []) as unknown as Voucher[], [vouchersRaw])
  const [qrVoucher, setQrVoucher] = useState<Voucher | null>(null)
  // 🪙 2026-12-21 (대표 "화면 전체 더 쉽게" 2번): 결제 완료 화면의 [QR 바로 보기]가 `?qr=<코드>` 로 온다 —
  //   목록이 오면 그 장(쓸 수 있는 것만)의 QR 을 바로 열고, 주소에서 표시를 지운다(뒤로 가기·새로고침에 다시 안 열리게).
  const [searchParams, setSearchParams] = useSearchParams()
  const qrParam = searchParams.get('qr')
  useEffect(() => {
    if (!qrParam || !vouchers.length) return
    const hit = vouchers.find((v) => v.code === qrParam && isUsableWalletItem(v))
    if (hit) setQrVoucher(hit)
    const next = new URLSearchParams(searchParams)
    next.delete('qr')
    setSearchParams(next, { replace: true })
  }, [qrParam, vouchers, searchParams, setSearchParams])
  const [viewMode, setViewMode] = useState<ViewMode>('list')
  // 🎫 2026-09-02 (대표 시안 — 코레일톡 화이트 지갑): [사용 가능 | 사용 완료] 밑줄 탭 + outline 칩 필터.
  //   접기 박스(WalletArchive)는 이 지갑에서 탭으로 대체(교환권 지갑 /my-gifticons 는 그대로 그 박스를 쓴다).
  const [tab, setTab] = useState<'unused' | 'done'>('unused')
  const tabRowRef = useRef<HTMLDivElement | null>(null)
  const [tabBar, setTabBar] = useState<{ x: number; w: number } | null>(null)
  useLayoutEffect(() => { // 매 그림 뒤에 재되, 값이 같으면 안 바꾼다(탭 줄이 로딩 뒤에야 생기므로 의존성으로 못 잡는다)
    const el = tabRowRef.current?.querySelector<HTMLElement>(`[data-tab="${tab}"]`)
    const next = el ? { x: el.offsetLeft, w: el.offsetWidth } : null
    setTabBar((prev) => (prev?.x === next?.x && prev?.w === next?.w ? prev : next))
  })
  // 🎨 2026-06-20 흑백 리디자인 화면2(지도 전용) — 인-페이지 뷰(새 라우트 X)
  const [mapSelected, setMapSelected] = useState<Voucher | null>(null)
  const [mapFocusTick, setMapFocusTick] = useState(0) // 🗺️ 같은 카드를 다시 눌러도 핀으로 돌아가게(2026-10-12)
  const [userLoc, setUserLoc] = useState<{ lat: number; lng: number } | null>(null)
  // 🛡️ 2026-05-15: 참여 후 share prompt — GroupBuyDetailPage.handleJoin 이 localStorage 기록
  // 🗑️ 2026-10-06 (대표 "참여완료 이거 뜨면 안되지 않아? 없어졌잖아"): 구매 직후 '참여 완료!' 공유 모달 제거.
  //   두 가지로 틀려 있었다. ① **용어** — "참여"는 폐기된 개념이다(이용권은 모여서 사는 게 아니라 즉시 구매).
  //   ② **더 나쁜 것: 보상이 없다** — 모달은 "친구 초대 시 양쪽 0.5% 보너스 딜" 을 약속했는데 라이브
  //   `user_referral_bonus_pct` 는 2026-08-23 대표 "심플 모델" 로 **0** 이다. 없는 보상을 약속하고 있었다.
  //   문구만 고치면 보상 없는 공유 권유만 남고, 결제 완료 화면이 이미 축하를 하므로 축하가 둘이 된다. ⇒ 삭제.
  // 🗑️ 2026-06-20 (대표 신고): '전화번호 등록' 배너 제거 — 교환권 구매 시 서버가 PHONE_REQUIRED 로
  //   번호를 강제 수집(users.phone)하므로, 교환권 보유 유저는 이미 번호가 있음 → 배너는 중복/노이즈.

  // 🎨 2026-06-20 화면2 지도 — 진입 시 현재 위치 1회 요청(거리/도보 시간 계산용). 거부/실패 시 거리 미표시(graceful).
  useEffect(() => {
    if (viewMode !== 'map' || userLoc) return
    if (typeof navigator === 'undefined' || !navigator.geolocation) return
    navigator.geolocation.getCurrentPosition(
      (pos) => setUserLoc({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => { /* 권한 거부/실패 — 거리 표시만 생략 */ },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 },
    )
  }, [viewMode, userLoc])

  // 🛡️ useMyVouchers hook 이 fetch + cache + setState 모두 처리 — 직접 useEffect 불필요.

  const locale = i18n.language?.startsWith('ko') ? 'ko-KR' : i18n.language || 'en-US'

  // 🛡️ 2026-04-30: CLAUDE.md 규칙 — /my-vouchers 는 화이트 테마 (쇼핑/결제 플로우)
  const theme = 'light' as const

  // 상태별 그룹핑 (만료/환불 그룹 접기 상태는 WalletArchive 안으로 — 2026-08-31 추출)
  // 🎟️ 2026-06-18 (대표 신고 — 이용권 탭에 교환권 섞임): source 분리 → 세그먼트 탭.
  // 🎟️ 2026-08-31 (대표 "교환권은 교환권 페이지에서, 이용권은 이용권 페이지에서"): 탭도 걷어냈다.
  //   이 지갑은 **이용권 전용**이고, 교환권(문자로 오는 기프티콘)은 /my-gifticons 가 담당한다.
  //   어느 지갑 것인지 판정은 shared/voucher-wallet SSOT 한 곳에서만(카테고리로 나누지 말 것).
  const shownVouchers = useMemo(() => vouchers.filter(isStoreVoucher), [vouchers])
  // 🎨 2026-06-20 흑백 리디자인 화면1: 사용가능 카드 + (사용완료 / 만료·환불) 헤어라인 박스
  // 🎨 2026-06-21 (개선 #1): 만료 임박순 정렬 — API 는 created_at DESC 만 → 히어로 'D-N'과 목록 최상단 불일치.
  //   곧 사라질 이용권이 위로 오도록 만료 가까운 순(만료일 없는 건 뒤로). filter 가 새 배열이라 원본 불변.
  // 🎟️ 마이 상단 카운트와 **같은 술어**(2026-10-07) — 손으로 적으면 또 갈린다.
  const unusedItems = shownVouchers.filter(isUsableWalletItem)
    .sort((a, b) => {
      const ta = a.expires_at ? safeTime(a.expires_at) : Number.POSITIVE_INFINITY
      const tb = b.expires_at ? safeTime(b.expires_at) : Number.POSITIVE_INFINITY
      return ta - tb
    })
  const usedItems = shownVouchers.filter(v => v.status === 'used')
  const archivedItems = shownVouchers.filter(v => v.status === 'expired' || v.status === 'refunded' || v.status === 'gifted') // 🎁 2026-10-12 친구가 받은 선물 기록
  // 지도에 표시 가능한 미사용 이용권 (좌표 보유) — 메모이즈(지도 재초기화 방지)
  // 🐛 2026-06-21: 지갑 스코프로 제한 — 교환권 핀이 이용권 지도에 새던 것 차단(2026-08-31 이후엔 페이지가 분리돼 구조적으로도 0).
  const mapVouchers = useMemo(
    () => shownVouchers.filter(v => isUsableWalletItem(v) && v.restaurant_lat && v.restaurant_lng),
    [shownVouchers],
  )
  const handleMarkerClick = useCallback(
    (mv: { id: number | string }) => setMapSelected(vouchers.find(x => x.id === mv.id) ?? null),
    [vouchers],
  )

  // 🎨 2026-06-21 (대표 "페이지가 투박 — UX/UI 재설계", 시안 A '프리미엄 패스'):
  //   지갑 = 자산. 상단 '보유 이용권 금액' 히어로 — 보유 금액(사용 가능분 합) + 아낀 돈.
  // 🐛 2026-06-21 fix: /vouchers/my 는 product_price 를 안 줘서 (원가-액면)=항상 0 → '아낀 돈' 영구 미표시였음.
  //   applied_price 는 '결제한(할인된) 단가', applied_discount_pct 는 할인율 → 원가 대비 절약 = 액면 * pct/(100-pct).
  // 🪙 2026-08-31: 이 지갑은 이용권 전용이라 단위는 항상 '원'(교환권의 '딜' 단위는 /my-gifticons 가 담당).
  const ownedProductIds = useMemo(() => new Set(shownVouchers.map(v => v.product_id).filter((x): x is number => x != null)), [shownVouchers])

  // 🎨 화면2 — 지도에서 보기 (전용 인-페이지 화면)
  // 🗺️ 2026-10-12 대표 신고 스크린샷("지도를 화면 전체를 쓰던가"): 높이 460 고정이라 폰에선 아래 절반이 비었다.
  //   머리줄(57) + 하단 탭(56 + 안전영역)을 뺀 나머지를 지도가 채운다. PC 는 위 네비(56)가 하나 더 있다.
  const MAP_FILL = 'h-[calc(100dvh-113px-env(safe-area-inset-bottom))] lg:h-[calc(100dvh-169px)] min-h-[360px]'
  if (viewMode === 'map') {
    // 거리순 정렬 캐러셀 (위치 없으면 원본 순). 기본 강조 = 가장 가까운(없으면 첫) 이용권.
    const dist = (v: Voucher) => (userLoc && v.restaurant_lat && v.restaurant_lng)
      ? haversineMeters(userLoc, { lat: v.restaurant_lat, lng: v.restaurant_lng }) : Infinity
    const mapCarousel = userLoc ? [...mapVouchers].sort((a, b) => dist(a) - dist(b)) : mapVouchers
    const nearest = mapCarousel[0] ?? null
    const card = mapSelected ?? nearest
    return (
      <WalletPageWrapper theme={theme}>
        <SEO title={t('voucher.seoTitle')} description={t('voucher.seoDescription')} url="/my-vouchers" noindex />
        {/* 🗺️ 2026-10-11 대표 신고: 머리줄이 지갑 토큰(라이트 고정 흰 바탕)인데 제목은 사이트 테마(dark:text-white)를 따라
            다크 모드에서 **흰 바탕에 흰 글자**로 사라졌다 → 머리줄도 사이트 테마 표면(bg-surface)으로. */}
        <div className="sticky top-0 md:top-14 z-30 flex items-center gap-2 px-3 pt-3 pb-2 bg-surface border-b border-rule">
          <button onClick={() => { setViewMode('list'); setMapSelected(null) }}
            className="w-9 h-9 flex items-center justify-center rounded-full bg-gray-100 dark:bg-gray-800 text-gray-900 dark:text-white"
            aria-label={t('common.back', { defaultValue: '뒤로가기' })}>
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-[16px] font-semibold tracking-tight text-gray-900 dark:text-white">{t('voucher.mapTitle', { defaultValue: '지도에서 보기' })}</h1>
        </div>
        <div className="relative">
          <Suspense fallback={<div className={`flex items-center justify-center text-[15px] text-gray-500 dark:text-gray-400 ${MAP_FILL}`}>{t('voucher.mapLoading', { defaultValue: '지도 불러오는 중...' })}</div>}>
            <div className={`[&>div]:rounded-none [&>div]:border-0 ${MAP_FILL}`}>
              <VoucherMap
                vouchers={mapVouchers}
                userLocation={userLoc}
                onMarkerClick={handleMarkerClick}
                focus={mapSelected && mapSelected.restaurant_lat && mapSelected.restaurant_lng ? { lat: mapSelected.restaurant_lat, lng: mapSelected.restaurant_lng } : null}
                focusKey={mapFocusTick}
              />
            </div>
          </Suspense>
          {/* 🎨 2026-06-21 (개선 #1): 주변 이용권 캐러셀 (거리순) — 1장 카드 → 가로 스크롤 비교.
              📏 2026-11-04 대표 *"아래 이용권 부분이 중앙정렬도 안 되어 있어"* — 한 장뿐이면 80% 폭이 왼쪽에 붙었다 → 한 장이면 양옆 같은 여백으로 꽉. */}
          {mapVouchers.length > 0 && (
            <div className="absolute left-0 right-0 bottom-3 overflow-x-auto scrollbar-hide">
              <div className="flex gap-3 px-3 snap-x snap-mandatory">
                {mapCarousel.map((v) => {
                  const d = (userLoc && v.restaurant_lat && v.restaurant_lng) ? haversineMeters(userLoc, { lat: v.restaurant_lat, lng: v.restaurant_lng }) : null
                  const selected = card?.id === v.id
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => { setMapSelected(v); setMapFocusTick(t => t + 1) }}
                      className={`snap-start shrink-0 ${mapCarousel.length === 1 ? 'w-full' : 'w-[80%] max-w-[300px]'} flex items-center gap-3 rounded-2xl bg-surface shadow-lift p-3 text-left transition-colors ${selected ? 'ring-2 ring-inset ring-brand' : ''}`}
                      style={{ boxShadow: '0 8px 28px rgba(10,10,10,0.18)' }}
                    >
                      <div className="w-[52px] h-[52px] shrink-0 rounded-xl overflow-hidden flex items-center justify-center bg-brand-tint">
                        {v.product_image
                          ? <img src={cfImage(v.product_image, { width: 200, quality: 82, format: 'auto' }) || v.product_image} alt="" loading="lazy" className="w-full h-full object-cover" onError={(e) => cfImageOnError(e.currentTarget, v.product_image)} />
                          : <TicketStubIcon className="w-5 h-5 text-gray-300 dark:text-gray-600" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[15px] font-bold tracking-tight text-gray-900 dark:text-white truncate">{v.product_name}</p>
                        <p className="text-[12px] text-gray-400 dark:text-gray-500 truncate mt-1">
                          {v.restaurant_name || ''}
                          {d !== null && (
                            <>{v.restaurant_name ? ' · ' : ''}{formatDistance(d)} · {t('voucher.walkMin', { count: walkMinutes(d), defaultValue: `도보 ${walkMinutes(d)}분` })}</>
                          )}
                        </p>
                      </div>
                      <span
                        role="button"
                        tabIndex={0}
                        onClick={(e) => { e.stopPropagation(); setQrVoucher(v) }}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); setQrVoucher(v) } }}
                        className="shrink-0 flex items-center gap-2 rounded-xl px-4 py-2 bg-brand text-white text-[13px] font-medium active:scale-95 transition-transform"
                      >
                        <QrCode className="w-4 h-4" strokeWidth={1.8} />{t('voucher.use', { defaultValue: '사용' })}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>
        {qrVoucher && <QRModal voucher={qrVoucher} onClose={() => setQrVoucher(null)} />}
      </WalletPageWrapper>
    )
  }

  return (
    <WalletPageWrapper theme={theme}>
      <SEO title={t('voucher.seoTitle')} description={t('voucher.seoDescription')} url="/my-vouchers" />

      {/* 🎫 2026-10-14 대표 확정 안 B — 요약 카드(장수 크게 · 합계 작게). 제목 줄은 2026-09-03 결정대로 sr-only.
          (2026-11-03 토스 참고로 대체 — 장수는 목록 판 머리, 합계는 목록 아래 판.) */}
      {/* 🧾 2026-11-03 대표 *"이용권 페이지는 마음에 들어"*(토스 참고 시안 I1) — 제목이 다시 보인다(24·700) · 지도는 제목 줄 오른쪽.
          판(카드)으로 묶는다: [곧 끝나는 이용권] · [쓸 수 있는 이용권 N] · [합계]. 2026-11-02 평면(A안)의 이 화면 한정 예외다. */}
      <div className="ur-content-narrow px-5 lg:px-8 pt-4 pb-3 flex items-center justify-between">
        <h1 className="text-[24px] font-bold tracking-[-0.02em] text-gray-900 dark:text-white">{t('voucher.myVouchers')}</h1>
        {mapVouchers.length > 0 && viewMode === 'list' && (
          <button type="button" onClick={() => setViewMode('map')}
            className="inline-flex items-center gap-1 h-9 px-3 rounded-full bg-surface text-[13px] font-medium text-gray-700 dark:text-gray-200">
            <PinIcon className="w-4 h-4" aria-hidden />{t('voucher.mapShort', { defaultValue: '지도' })}
          </button>
        )}
      </div>


      <div className="ur-content-narrow px-5 lg:px-8 pb-2">
        {loading ? (
          <BrandLoader />
        ) : isError ? (
          /* 🛡️ 2026-07-02: 네트워크 실패를 "빈 지갑"으로 위장하지 않음 — 에러 + 재시도. */
          <div className="text-center py-16">
            <p className="text-[15px] font-bold text-gray-900 dark:text-white mb-1">{t('voucher.loadFailed', { defaultValue: '이용권을 불러오지 못했어요' })}</p>
            <p className="text-[12px] text-gray-500 dark:text-gray-400 mb-5">{t('common.checkNetworkRetry', { defaultValue: '네트워크 상태를 확인한 뒤 다시 시도해주세요' })}</p>
            <button
              onClick={() => refetch()}
              className="px-5 py-2 bg-brand text-white rounded-full text-[15px] font-bold"
            >
              {t('common.retry', { defaultValue: '다시 시도' })}
            </button>
          </div>
        ) : shownVouchers.length === 0 ? (
          <EmptyVouchers
            mode="gb"
            /* 🧭 2026-07-20: /group-buy 는 홈 리다이렉트(이중 홉) — 이용권 CTA 는 홈(동네딜 피드) 직행 */
            onExplore={() => navigate('/')}
            t={t}
          />
        ) : (
          <>
            {/* 🏠 2026-07-12 (앱-레디): 지갑 = 최고 관여 순간 → 홈 화면 추가 컨텍스트 유도(자가 게이트) */}
            <AddToHomeHint context="wallet" />
            {/* 🦦 2026-10-09 [UNLOCK_LOADING] 대표 확정 시안 ③: 곧 끝나는 이용권 한 줄(기준 안에 없으면 안 그린다). */}
            <ExpiryNotice items={unusedItems} t={t} onOpen={setQrVoucher} />
            {/* 🎫 탭 — [사용 가능 N | 지난 이용권] + 오른쪽 '지도로 보기'(2026-10-07 A안). 칩 줄(전체·만료 임박·지도)은 걷었다:
                '전체 N' 은 탭이 이미 말하고, 만료가 가까운 순서는 목록 정렬이 이미 맡는다. */}
            {/* 🎬 2026-11-02 [UNLOCK_LOADING] 시안 3차 "탭 밑줄"(대표 "허락해줄게 잠금 파일 부분도") — 밑줄 하나가 고른 탭으로 미끄러진다.
                측정 전(첫 그림)엔 종전처럼 탭 안에 밑줄을 그려 깜빡임이 없다. 유어샵 칩과 같은 `.ur-tab-bar`. */}
            <div ref={tabRowRef} className="relative flex items-end gap-5 mb-5 border-b border-rule">
              {([['unused', t('voucher.groupUnused', { defaultValue: '사용 가능' })], ['done', t('voucher.groupPast', { defaultValue: '지난 이용권' })]] as const).map(([key, label]) => (
                <button key={key} type="button" onClick={() => setTab(key)} data-tab={key}
                  className={`relative pb-2 text-[16px] tracking-[-0.02em] ${tab === key ? 'font-semibold text-gray-900 dark:text-white' : 'text-gray-400 dark:text-gray-500 font-semibold'}`}>
                  {label}
                  {tab === key && !tabBar && <span aria-hidden="true" className="absolute left-0 right-0 -bottom-px h-[2.5px] bg-brand" />}
                </button>
              ))}
              {tabBar && <span aria-hidden="true" className="ur-tab-bar absolute left-0 -bottom-px h-[2.5px] bg-brand pointer-events-none" style={{ width: tabBar.w, transform: `translateX(${tabBar.x}px)` }} />}
            </div>

            {tab === 'unused' ? (
              (() => {
                const shown = unusedItems
                return shown.length > 0 ? (
                  /* 🎫 2026-10-14 대표 확정 안 B: **모든** 이용권을 같은 한 줄로(2026-09-15 안 E 의 '첫 장만 펼친 티켓'을 대체 —
                     같은 물건이 첫 장만 다르게 보였다). 만료 가까운 순 정렬은 그대로. 줄을 누르면 종전과 같은 QR 모달. */
                  /* 🧾 토스 참고 — 줄들을 판 하나에 담고 판의 머리가 장수를 말한다(장수는 이 한 곳). */
                  <div className="rounded-2xl bg-surface overflow-hidden" data-testid="wallet-list-card">
                    <p className="px-5 pt-4 pb-1 text-[16px] font-semibold text-gray-900 dark:text-white">
                      {t('voucher.walletEyebrow', { defaultValue: '쓸 수 있는 이용권' })} <span className="tabular-nums text-brand-text">{formatNumber(shown.length)}</span>
                    </p>
                    {shown.map(v => <WalletRow key={v.id} v={v} t={t} onOpen={() => setQrVoucher(v)} />)}
                  </div>
                ) : (
                  <p className="py-8 text-center text-[13px] text-gray-400 dark:text-gray-500">{t('voucher.noUnused', { defaultValue: '사용 가능한 이용권이 없어요' })}</p>
                )
              })()
            ) : (
              [...usedItems, ...archivedItems].length > 0 ? (
                <div className="space-y-3">
                  {[...usedItems, ...archivedItems].map(v => <VoucherTicket key={v.id} v={v} muted locale={locale} t={t} onShowQr={() => setQrVoucher(v)} />)}
                </div>
              ) : (
                <p className="py-8 text-center text-[13px] text-gray-400 dark:text-gray-500">{t('voucher.noDone', { defaultValue: '사용한 이용권이 아직 없어요' })}</p>
              )
            )}
            {/* 🧾 합계 판 — 종전 맨 위 요약 카드가 목록 아래로 내려왔다(장수는 목록 판 머리가 말한다). */}
            {/* 🧾 2026-11-04 대표 *"쓸 수 있는 이용권 합계 없애줘"* — 목록 아래 합계 판을 뺐다. 장수는 목록 판 머리가 말한다. */}
            {/* 🎫 안 B 아래쪽 — 남는 자리를 다음에 살 것으로(홈 피드와 같은 요청 · 가진 상품은 뺀다). */}
            {tab === 'unused' && <WalletRecommend ownedProductIds={ownedProductIds} t={t} />}
          </>
        )}
      </div>

      {/* QR Code Modal */}
      {qrVoucher && <QRModal voucher={qrVoucher} onClose={() => setQrVoucher(null)} />}
      {/* 🦦 2026-10-09 [UNLOCK_LOADING] 대표 확정 시안 ④: 첫 이용권 축하 — 지갑에 1장뿐일 때 기기당 한 번. */}
      {/* QR 창이 열려 있는 동안엔 축하 시트를 겹쳐 띄우지 않는다(닫은 뒤 뜬다). */}
      {!loading && !isError && !qrVoucher && <FirstVoucherSheet items={shownVouchers} t={t} />}
    </WalletPageWrapper>
  )
}

