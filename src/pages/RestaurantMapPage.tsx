import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { PinIcon, BellIcon, BagIcon } from '@/components/icons/urdeal-icons'
import { useTranslation } from '@/lib/i18n-lite'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Map as MapIcon, ChevronDown, Search, LocateFixed, Loader2 } from 'lucide-react'
import api from '@/lib/api'
import { priceDisplay } from '@/shared/price-display'; import { detailHref } from '@/shared/product-flow'; import { usePrefetchMapDetail } from './restaurant-map/prefetch-detail'
import { toast } from '@/hooks/useToast'
import SEO from '@/components/SEO'
import UrDealLogo from '@/components/brand/UrDealLogo'
import { isKorea } from '@/shared/config/region'
import { storage } from '@/shared/utils/storage'

// 🛡️ TD-018/TD-006 분할 이력 — types·utils(05-02) · RestaurantList/SelectedPeek/SelectedDetail(05-05) · SheetFilterBar(05-06) 추출. HeroCarousel 은 2026-09-08, MapSearchHeader 는 2026-07-20 MapTopBar 로 대체·삭제.
import FilterSheet, { type PriceRange } from './restaurant-map/FilterSheet'
import SuggestionModal from './restaurant-map/SuggestionModal'
import RestaurantList from './restaurant-map/RestaurantList'; import SiteFooter from '@/components/main/SiteFooter'
import NearbyEmptyBanner from './restaurant-map/NearbyEmptyBanner'
import { useGeocodeMissing } from './restaurant-map/useGeocodeMissing'
import { useNearMeAuto } from './restaurant-map/useNearMeAuto'
import { fcfsRank } from '@/shared/fcfs-rank'
import { effectiveSort } from './restaurant-map/effective-sort'
import SelectedDealCard from './restaurant-map/SelectedDealCard'
import MapTopBar from './restaurant-map/MapTopBar'; import { useNotificationSheet } from '@/components/notifications/useNotificationSheet'
import SheetFilterBar from './restaurant-map/SheetFilterBar'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Screen } from '@/components/ui/screen'
import { type MapVoucherType } from './restaurant-map/voucher-types'
import { useKakaoMap, type ServerCluster } from './restaurant-map/useKakaoMap'
import { useViewportRegion } from './restaurant-map/useViewportRegion'
import { useSheetDrag, SHEET_BASE_TOP, SHEET_SNAP_TRANSLATE, SHEET_SNAP_TRANSITION, SHEET_PEEK_VISIBLE_PX, SHEET_CORNER_PX, isLgNow } from './restaurant-map/useSheetDrag'
import { distanceKm } from './restaurant-map/utils'
import type { Restaurant, KakaoPlace, SortBy } from './restaurant-map/types'
import { useFeedWindow } from './restaurant-map/useFeedWindow'
import { MAP_SEED_SORT } from '@/shared/map-feed-seed'
import { pickViewportList } from './restaurant-map/viewport-list'
import { firstViewBounds } from '@/shared/map-first-view'
import { groupByCoord } from './restaurant-map/coord-groups'
import { matchAddress, findRegionByKey, findDistrictGroup } from '@/shared/constants/korea-regions'
import { panToRegionAccurate } from './restaurant-map/pan-to-region'
import { useSearchPan, useSearchDeals } from './restaurant-map/useSearchPan'
import GeoHelpSheet, { type GeoHelpReason } from './restaurant-map/GeoHelpSheet'
import { detectInAppBrowser } from '@/lib/in-app-browser'
import { checkPermission } from '@/lib/in-app-warning'; import { snapMapBbox } from '@/shared/map-bbox-snap' // 🗺️ 지도 이동을 캐시에 태운다
import { readCachedLoc, rememberLoc } from '@/shared/utils/cached-loc'; export { prefetchMapSeedFirstPage } from '@/hooks/queries/useMapProducts' // 🐢 2026-11-02 홈 map-warmup 이 이 모듈로 지도 첫 목록을 미리 받는다(홈이 직접 import 하면 묶음 봉투가 다시 짜인다) · 한 줄: 래칫

// re-export so that any callers importing KakaoPlace from RestaurantMapPage 가 깨지지 않음
export type { KakaoPlace }

// Window.kakao is declared in KakaoCallbackPage.tsx or similar global declaration

export default function RestaurantMapPage({ home = false, mode = 'map' }: { home?: boolean; mode?: 'map' | 'list' } = {}) {
  const { t } = useTranslation()
  const navigate = useNavigate(); const prefetchDetail = usePrefetchMapDetail()
  const bell = useNotificationSheet()  // 🔔 벨 → 올라오는 시트. 배선은 `NotificationSheet` 머리말.
  const [selected, setSelected] = useState<Restaurant | null>(null)
  const [region, setRegion] = useState('')
  // 🛍️ 2026-06-20 (대표 — 세부 지역): KOREA_REGIONS 계층 — 시/도(region) + 세부 지역그룹(district, 해운대/경성대…).
  const [district, setDistrict] = useState('')
  // 🔎 2026-07-20 (대표 — "지도 검색은 지도에서 계속"): 검색어를 URL(?q=)에 반영 → 뒤로가기·공유·새로고침 일관 + 지역명이면 지도 재중심(panToPlaceQuery). 초기값은 ?q= 에서 시드.
  const [searchParams, setSearchParams] = useSearchParams()
  const [search, setSearch] = useState(() => searchParams.get('q') || '')
  const [mapView, setMapView] = useState(true)
  // 🛡️ 2026-04-28: Recommended Pack — 거리/카테고리/정렬
  // 📍 2026-07-02 (대표 "첫 화면과 완성 화면이 달라 헷갈림"): 거리(km)는 GPS 측위 후에만 계산돼
  //   1~5초 늦게 나타나던 것 — 마지막 측위를 localStorage 에 캐시해 **재방문부터는 첫 페인트에 즉시**
  //   표시(수십 m 오차는 km 단위 표시에 무해), fresh GPS 도착 시 조용히 갱신. 첫 방문(캐시 없음)만 기존과 동일.
  const [userLoc, setUserLoc] = useState<{ lat: number; lng: number } | null>(() => readCachedLoc())
  // 🛡️ 2026-04-28: 이용권 카테고리 (식사/뷰티/헬스) — meal_voucher 인프라 재활용
  // 🧭 2026-07-20 (대표 — /stays 칩 죽은 링크 수리): `?category=` 딥링크로 초기 카테고리 선택 지원
  //   (예: /map?category=meal_voucher — /stays 칩·외부 공유용). 무효 값은 'all' 폴백.
  const [voucherType, setVoucherType] = useState<MapVoucherType>(() => {
    try {
      const q = new URLSearchParams(window.location.search).get('category')
      return q && ['meal_voucher', 'beauty_voucher', 'stay_voucher', 'home_voucher', 'etc_voucher'].includes(q) ? (q as MapVoucherType) : 'all'
    } catch { return 'all' }
  })
  // 🩸 2026-09-03: 위치가 캐시되면 `useNearMeAuto` 가 '가까운 순'으로 바꿔 **두 번째 요청**이 생긴다 → 처음부터 거기서 시작.
  //   🗺️ 2026-10-11: 위치 없는 기본값 = 워커 첫 화면 시드의 정렬(`MAP_SEED_SORT`). 바꾸면 시드가 안 맞는다.
  const [sortBy, setSortBy] = useState<SortBy>(() => (userLoc ? 'distance' : MAP_SEED_SORT))
  // 🛍️ 2026-06-20 (필터 팝업 A안): 거리반경(km, 0=전체) + 가격대.
  const [radiusKm, setRadiusKm] = useState<number>(0)
  const [priceRange, setPriceRange] = useState<PriceRange>('all')
  // 즐겨찾기 (localStorage) + 라이브 셀러 ID 집합
  const [favorites, setFavorites] = useState<number[]>(() => storage.getJSON<number[]>('restaurant_favorites', []))
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false)
  // 🛡️ 2026-04-30: UX 개선 — 필터 시트 (지역 + 카테고리 통합)
  const [filterSheetOpen, setFilterSheetOpen] = useState(false)
  // 🚦 2026-09-03 [UNLOCK_LOADING] (대표 "가장 이상적으로"): 전량 순회 → **화면이 요구하는 만큼만**.
  //   정렬은 서버(sort)·거리순은 near, 서버가 못 거르는 필터가 켜질 때만 useFeedWindow 가 전체를 받는다.
  const { data: baseRestaurants = [], isLoading: loading, total: feedTotal, loadMore, reachedEnd, needsAll, stillHunting } = useFeedWindow({
    category: voucherType === 'all' ? 'all' : voucherType,
    userLoc, sortBy,
    // 필터 시트를 여는 순간도 포함 — 시트의 '이 조건이면 N곳' 미리보기가 로드된 50개만 세면 거짓말이 된다.
    needsAll: !!(region || district || radiusKm > 0 || priceRange !== 'all' || showFavoritesOnly || filterSheetOpen),
  })
  // 뷰포트(지도 pan)로 추가 로드된 딜 병합(bbox effect ↓). 초기 바운드 밖 영역 커버. 비어있으면 기존과 동일(무회귀).
  const [viewportDeals, setViewportDeals] = useState<Restaurant[]>([])
  // 🌍 줌아웃 서버 집계(레이어 3) — non-null 이면 지도는 개별 핀 대신 격자 버블만 렌더.
  const [aggClusters, setAggClusters] = useState<ServerCluster[] | null>(null)
  // 🔎 2026-07-12 (스케일 검색): 검색어 입력 시 서버 q 검색 결과 병합 — 근접 바운드 밖 먼 매장도 검색에 잡힘.
  // 🔎 서버 q검색 — 먼 매장까지 잡고, `readyFor` 로 "결과 확정" 을 알린다(지도 이동이 이를 기다린다).
  const searchCategory = voucherType === 'all' ? 'all' : voucherType
  const { deals: searchDeals, readyFor: searchDealsFor } = useSearchDeals<Restaurant>(search, searchCategory)

  const restaurants = useMemo(() => {
    if (viewportDeals.length === 0 && searchDeals.length === 0) return baseRestaurants
    const seen = new Set<number | string>(); const out: Restaurant[] = []
    for (const p of [...baseRestaurants, ...viewportDeals, ...searchDeals]) {
      const id = (p as { id?: number | string }).id
      if (id != null && !seen.has(id)) { seen.add(id); out.push(p) }
    }
    return out
  }, [baseRestaurants, viewportDeals, searchDeals])
  // 🗺️ 2026-06-20 좌표 없는 딜 지오코딩 보강 → 🚑 2026-07-02 429 폭주 수리와 함께 훅으로 추출
  //   (캐시 보유분 재요청 금지 + 동일 주소 1회만 + 429 시 배치 중단 — useGeocodeMissing.ts 참조).
  const enrichedRestaurants = useGeocodeMissing(restaurants)
  // 🎯 2026-06-20 선착순: 활성 선착순 상품 config(상위노출·배지·지원용). id→{spots,appliedDisplay}.
  // 🎯 2026-07-02 (대표 "첫 페인트에 응모 버튼 늦게 등장"): 목록 응답에 서버 enrich 된 r.fcfs 를
  //   첫 페인트 시드로 즉시 사용 — 별도 /api/fcfs/active 도착 전에도 응모 버튼·배지가 함께 그려짐.
  //   fetch 결과가 오면 그 값(신선 카운트) 우선.
  // 🎯 2026-07-04 (대표 "데모 항상 후순위"): boost 는 서버가 지정한 대상만 — 나머지는 base 순서
  //   (서버가 데모-후순위 정렬) 그대로 뒤에. 🙈 2026-10-12 `demo` → `boost`(SSOT demo-products.ts).
  const [liveFcfsMap, setLiveFcfsMap] = useState<Map<number, { spots: number; appliedDisplay: number; boost?: boolean; prelaunch?: boolean; alert?: boolean }>>(new Map())
  useEffect(() => {
    api.get('/api/fcfs/active')
      .then(r => {
        const m = new Map<number, { spots: number; appliedDisplay: number; boost?: boolean; prelaunch?: boolean; alert?: boolean }>()
        for (const p of (r.data?.data || [])) {
          if (p?.fcfs?.enabled) m.set(p.id, { spots: p.fcfs.spots || 0, appliedDisplay: p.fcfs.appliedDisplay || 0, boost: p.fcfs.boost !== false, prelaunch: !!p.fcfs.prelaunch, alert: !!p.fcfs.alert })
        }
        setLiveFcfsMap(m)
      })
      .catch(() => { /* silent */ })
  }, [])
  const fcfsMap = useMemo(() => {
    const m = new Map(liveFcfsMap)
    for (const r of restaurants as Array<{ id: number; fcfs?: { enabled?: boolean; spots?: number; appliedDisplay?: number; boost?: boolean; prelaunch?: boolean; alert?: boolean } }>) {
      if (!m.has(r.id) && r.fcfs?.enabled) m.set(r.id, { spots: r.fcfs.spots || 0, appliedDisplay: r.fcfs.appliedDisplay || 0, boost: r.fcfs.boost !== false, prelaunch: !!r.fcfs.prelaunch, alert: !!r.fcfs.alert })
    }
    return m
  }, [liveFcfsMap, restaurants])
  // 옵션 B: 카카오 일반 맛집 + 클릭 시 수요 신호 모달
  const [kakaoPlaces, setKakaoPlaces] = useState<KakaoPlace[]>([])
  const [suggestionFor, setSuggestionFor] = useState<KakaoPlace | null>(null)
  const activeFilterCount = ((region || district) ? 1 : 0) + (radiusKm > 0 ? 1 : 0) + (priceRange !== 'all' ? 1 : 0)
  // 🗺️ 2026-06-20 (대표 — 홈=지도 / "상품 1개일 때 공백 남음"): 기본 snap 을 peek 으로 → 지도 우선 +
  //   콘텐츠 적을 때 큰 흰 공백 제거(컴팩트). 더 보려면 시트를 위로 드래그(mid/full).
  const [sheetSnap, setSheetSnap] = useState<'peek' | 'mid' | 'full'>('peek')
  // 🛡️ 2026-04-30 Phase 5: '내 주변' 모드 (GPS 권한 요청 + 거리순 자동)
  const [nearMeMode, setNearMeMode] = useState(false)
  // 🗺️ 2026-06-23 (대표 — 현위치 버튼): GPS 조회 중 로딩 표시.
  const [locating, setLocating] = useState(false)
  // 🗺️ 2026-07-15 (대표 — "지도 보는 위치에 따라 그 지역 이용권이 떠야 해"): 현재 지도 뷰포트 bounds.
  //   map idle 마다 갱신 → 리스트를 보이는 영역으로 좁힘(viewportList). 줌아웃 집계 모드/리스트 모드엔 미적용.
  const [mapBounds, setMapBounds] = useState<{ swLat: number; swLng: number; neLat: number; neLng: number } | null>(null)
  // 🗺️ 2026-07-15 (대표 — "내 주변 누르니 권한 필요 뜨면?"): 위치 실패 시 상황별 안내 시트 사유.
  const [geoHelp, setGeoHelp] = useState<GeoHelpReason | null>(null)
  // 🛡️ 2026-04-30 Phase 5: 검색 히스토리 (localStorage)
  const [searchHistory, setSearchHistory] = useState<string[]>(() =>
    storage.getJSON<string[]>('restaurant_search_history', [])
  )
  const [searchFocused, setSearchFocused] = useState(false)
  // 🗺️ idle/dragend 리스너가 재구독 없이 현재 지역필터를 읽도록 ref 미러(사용자 드래그 시 필터 해제 판단용).
  const regionRef = useRef(region); regionRef.current = region
  const districtRef = useRef(district); districtRef.current = district
  const listScrollRef = useRef<HTMLDivElement>(null)  // 📜 지도모드 바텀시트 ScrollArea — 카테고리 전환 시 최상단

  // 🛡️ 2026-04-30 Phase 5: 검색어 확정 시 히스토리 저장
  function pushSearchHistory(query: string) {
    const q = query.trim()
    if (!q) return
    setSearchHistory(prev => {
      const next = [q, ...prev.filter(x => x !== q)].slice(0, 8)
      storage.setJSON('restaurant_search_history', next)
      return next
    })
  }

  const kr = isKorea()

  // 즐겨찾기 토글 + 영속 저장
  const toggleFavorite = useCallback((id: number) => {
    setFavorites(prev => {
      const next = prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
      storage.setJSON('restaurant_favorites', next)
      return next
    })
  }, [])

  // 🗑️ 2026-07-08 (대표 신고 — `/api/streams` 404 콘솔/Sentry 노이즈): 라이브 셀러 폴링 제거.
  //   라이브커머스 영구중단(LIVE_COMMERCE_SUSPENDED) 으로 `/api/streams` endpoint 자체가 없어 90초마다
  //   404 를 발생시키던 dead 폴러. liveSellerIds 는 빈 Set 유지 → 핀 LIVE 배지 미표시(중단 상태와 정합).

  // 사용자 위치 자동 감지 (1회) — 거리순 정렬용
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude }
        setUserLoc(loc)
        rememberLoc(loc)
      },
      () => { /* 거부/실패 — 캐시 위치(있으면) 유지, 없으면 거리 비표시 */ },
      { timeout: 5000, enableHighAccuracy: false, maximumAge: 600000 }
    )
  }, [])

  // 🧭 2026-07-07 (대표 — 홈 '내 주변' 기준): 위치 확보 시 자동 '가까운 순' + 동네 라벨(useNearMeAuto).
  const { nearDong, setSortByUser } = useNearMeAuto({ userLoc, region, district, setSortBy, setNearMeMode })

  // 🛡️ 2026-06-20 (대표 — "미리 업체들 나오는거 별로"): 옵션B 카카오 일반 업체(회색 '+' 추천핀)를
  //   기본 지도에 자동으로 깔던 것 제거 → 기본 화면엔 '실제 딜'만. 사용자가 직접 검색했을 때만 표시
  //   (수요신호/추천 보내기 기능은 검색 결과에서 유지). 빈 검색이면 회색핀 0.
  useEffect(() => {
    if (!userLoc || !kr) return
    const q = search.trim()
    if (!q) { setKakaoPlaces([]); return }
    // 🛡️ 2026-06-20 (대표 — 검색 최적화): 타이핑마다 카카오 프록시 호출하던 것 → 300ms 디바운스(레이트리밋 보호).
    const handle = setTimeout(() => {
      api.get(`/api/kakao/place/search?query=${encodeURIComponent(q)}&category_group_code=FD6&size=15`)
        .then(r => {
          if (r.data?.success && r.data.data?.documents) {
            setKakaoPlaces(r.data.data.documents.slice(0, 15))
          }
        })
        .catch(() => { /* silent */ })
    }, 300)
    return () => clearTimeout(handle)
  }, [userLoc, kr, search])


  // 🛡️ 2026-05-19: 클라이언트 geocoding loop 제거.
  //   이전: 사용자 1명당 카카오 API ~10 호출 (페이지 진입 시마다).
  //   현재: 서버 cron (worker/cron/restaurant-geocode.ts) 매일 03:00 UTC 일괄 처리.
  //         새 이용권 등록 후 다음 cron 까지 (최대 24h) 핀 표시 없을 수 있으나,
  //         /api/kakao/place/* 호출은 0 — 페이지 로딩 속도 ~1-3초 개선.


  // 🛍️ 2026-06-20: 지역(계층)/반경/가격 공통 필터 술어 — filtered + 팝업 실시간 카운트가 공유(검색/즐겨찾기 제외).
  const matchesFilter = useCallback((r: Restaurant, rg: string, dist: string, rad: number, price: PriceRange): boolean => {
    if (!matchAddress(r.restaurant_address, rg, dist)) return false
    if (rad > 0 && userLoc) {
      if (!r.restaurant_lat || !r.restaurant_lng) return false
      if (distanceKm(userLoc.lat, userLoc.lng, r.restaurant_lat, r.restaurant_lng) > rad) return false
    }
    if (price !== 'all') {
      const p = r.price || 0
      if (price === 'under10' && p >= 10000) return false
      if (price === '10to30' && (p < 10000 || p >= 30000)) return false
      if (price === 'over30' && p < 30000) return false
    }
    return true
  }, [userLoc])
  // 팝업 적용 전 실시간 결과 수 (검색/즐겨찾기 제외).
  const countFor = useCallback((rg: string, dist: string, rad: number, price: PriceRange) =>
    enrichedRestaurants.reduce((n, r) => n + (matchesFilter(r, rg, dist, rad, price) ? 1 : 0), 0),
    [enrichedRestaurants, matchesFilter])

  // 🔎 2026-07-15 (대표 신고 — "피자 검색해도 결과 안 나옴"): 서버 q검색은 딜 이름뿐 아니라 메뉴/설명까지
  //   넓게 매칭(피자 8건)하는데, 클라가 이름/매장/주소 글자만 재검색해 그 결과를 버렸음. → 서버가 매칭한
  //   딜 id(searchDeals)는 클라 글자매칭 실패해도 살린다(합집합).
  const searchDealIds = useMemo(() => new Set(searchDeals.map(d => (d as { id: number }).id)), [searchDeals])

  const filtered = useMemo(() => {
    let items = enrichedRestaurants.filter(r => {
      if (showFavoritesOnly && !favorites.includes(r.id)) return false
      if (search) {
        const q = search.toLowerCase()
        const textMatch = r.restaurant_name?.toLowerCase().includes(q) || r.name?.toLowerCase().includes(q) || r.restaurant_address?.toLowerCase().includes(q)
        if (!textMatch && !searchDealIds.has(r.id)) return false // 서버 q검색 매칭분(메뉴/설명 등)은 이름 불일치여도 유지
      }
      if (!matchesFilter(r, region, district, radiusKm, priceRange)) return false
      return true
    })

    // 정렬 — 🧭 2026-09-09: 서버 요청과 **같은 함수**로 정한다(둘이 갈리면 조용히 틀린 목록이 된다).
    const eff = effectiveSort(sortBy, !!userLoc)
    items = [...items].sort((a, b) => {
      if (eff === 'distance' && userLoc) {
        const da = a.restaurant_lat ? distanceKm(userLoc.lat, userLoc.lng, a.restaurant_lat, a.restaurant_lng) : Infinity
        const db = b.restaurant_lat ? distanceKm(userLoc.lat, userLoc.lng, b.restaurant_lat, b.restaurant_lng) : Infinity
        return da - db
      }
      if (eff === 'discount') {
        // 🐛 2026-09-09: 종전엔 여기서 할인율을 **자체 계산**해 서버 정렬(MAX(discount_rate, 계산값))·
        //   카드(priceDisplay)와 정의가 셋으로 갈려 있었다. 같은 상품이 화면마다 다른 할인율을 보이면
        //   그건 버그가 아니라 거짓말이다 — SSOT 경유로 통일(마커 D4 강조도 같은 값을 쓴다).
        //   ⚠️ 조건은 `eff`(위치 없을 때의 대체 정렬까지 반영) — 같은 날 다른 PR 이 고친 것이라 둘 다 산다.
        return priceDisplay(b).discount - priceDisplay(a).discount
      }
      if (eff === 'price') return (a.price || 0) - (b.price || 0)
      if (eff === 'rating') return (b.rating || 0) - (a.rating || 0)
      return 0
    })
    return items
  }, [enrichedRestaurants, region, district, search, sortBy, radiusKm, priceRange, matchesFilter, showFavoritesOnly, favorites, searchDealIds])

  // 🎯 2026-06-20 선착순 상위노출 — 선착순 상품을 리스트 최상단으로(나머지 순서 보존).
  // 🗺️ 2026-12-22 입점 매장을 먼저: 실제 추첨 → 입점 매장 → 오픈 예정(`fcfsRank` — 서버 첫 줄과 같은 함수).
  const displayList = useMemo(() => {
    // 거리순은 거리가 먼저다(대표 "거리순이 가장 우선이야") — 먼 입점 매장을 가까운 곳 위에 올리지 않는다.
    if (fcfsMap.size === 0 || effectiveSort(sortBy, !!userLoc) === 'distance') return filtered
    const boostRank = (id: number) => fcfsRank(fcfsMap.get(id))
    return [...filtered].sort((a, b) => boostRank(b.id) - boostRank(a.id))
  }, [filtered, fcfsMap, sortBy, userLoc])

  // 🗺️ 보이는 지도 영역의 딜을 리스트 위로(숨기지 않음) — 근거·함정은 viewport-list.ts.
  //   검색 중·줌아웃 집계·리스트 모드·bounds 미확정이면 bounds=null → 전체 순서 그대로.
  //   지도가 서기 전에는 **처음 보일 영역**을 셈해 같은 순서로 둔다(지도가 설 때 읽던 줄이 안 바뀐다 — shared/map-first-view.ts).
  const startAt = useMemo(() => displayList.find((r) => r.restaurant_lat && r.restaurant_lng), [displayList])
  const { viewportList, viewportInCount } = useMemo(() => {
    if (mode !== 'map' || search || (aggClusters && aggClusters.length > 0)) return pickViewportList(displayList, null)
    if (mapBounds || userLoc || !startAt) return pickViewportList(displayList, mapBounds)
    const lg = isLgNow()
    const guess = firstViewBounds({ lat: startAt.restaurant_lat!, lng: startAt.restaurant_lng! }, window.innerWidth - (lg ? 400 : 0), window.innerHeight - (lg ? 102 : 64 + SHEET_PEEK_VISIBLE_PX - SHEET_CORNER_PX))
    return { viewportList: pickViewportList(displayList, guess).viewportList, viewportInCount: null }
  }, [mode, mapBounds, aggClusters, displayList, search, userLoc, startAt])

  // 🛡️ 2026-04-28: 동일 좌표 이용권 그룹화(핀 겹침 방지) — 대표 1개 + 좌표별 개수.
  //   🔴 둘은 **한 번의 순회**에서 같이 나와야 한다(근거·함정은 coord-groups.ts).
  const { withCoords, coordGroupSize } = useMemo(() => groupByCoord(filtered), [filtered])

  const { mapRef, mapInstance, sdkLoaded, sdkError, panToProduct, layoutHeightRef } = useKakaoMap({
    kr,
    enabled: mode === 'map',
    withCoords,
    coordGroupSize,
    selected,
    setSelected,
    kakaoPlaces,
    setSuggestionFor,
    userLoc,
    favorites,
    sheetSnap,
    serverClusters: aggClusters, dataReady: !loading,  // 🗺️ 첫 목록 뒤에 지도 생성(타일 한 벌 — useKakaoMap)
    startAt, hiddenBottomPx: isLgNow() ? 0 : SHEET_PEEK_VISIBLE_PX - SHEET_CORNER_PX,  // 🗺️ 시트에 가려진 타일은 안 받는다(useKakaoMap)
  })
  // 📍 2026-09-09 (대표 확정 "안 R1"): 시트의 "이 지역"을 지금 보는 화면의 실제 이름으로(동탄6동 …).
  const viewportRegion = useViewportRegion({ mapInstance, enabled: mode === 'map' && sdkLoaded })

  // 🛡️ 2026-04-30 Phase 5: '내 주변' 클릭 — GPS 요청 + 거리순 + 위치로 pan
  // 🗺️ 2026-06-23 (대표 — 취소 가능): 이미 활성이면 다시 누르면 토글 off(거리순 → 기본 정렬 복귀).
  const requestNearMe = useCallback(() => {
    if (nearMeMode) {
      setNearMeMode(false)
      setSortBy('discount')
      return
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoHelp('unavailable')
      return
    }
    if (userLoc) {
      // 🗺️ 2026-07-16 (대표 — 현위치 버튼 정확도 낮음): 기존엔 캐시된 userLoc(패시브 저정밀 fetch
      //   enableHighAccuracy:false·maximumAge 10분 산출)을 그대로 재사용하고 return → 클릭해도 저정밀
      //   위치에 고착. 이제 캐시 위치로 '즉시 반응'(빠른 pan)만 하고, 아래로 fall through 해서 신선한
      //   고정밀 GPS(maximumAge:0)로 재측위→정밀 보정한다.
      setNearMeMode(true)
      setSortBy('distance')
      if (mapInstance.current && window.kakao?.maps) {
        mapInstance.current.panTo(new window.kakao.maps.LatLng(userLoc.lat, userLoc.lng))
        mapInstance.current.setLevel(5)
      }
      // return 하지 않음 — 아래 고정밀 재측위로 갱신
    }
    // 🗺️ 2026-07-15 (대표 — "내 주변 누르니 권한 필요 뜨면?"): 원인별 처리 + 타임아웃 저정밀 재시도.
    const applyLoc = (loc: { lat: number; lng: number }) => {
      setLocating(false)
      setUserLoc(loc)
      rememberLoc(loc)
      setNearMeMode(true)
      setSortBy('distance')
      if (mapInstance.current && window.kakao?.maps) {
        mapInstance.current.panTo(new window.kakao.maps.LatLng(loc.lat, loc.lng))
        mapInstance.current.setLevel(5)
      }
    }
    // 🗺️ 2026-07-16 (대표 — 정확도): 명시적 '현위치' 클릭은 고정밀 + maximumAge:0(캐시 무시, 신선한 실측)로
    //   정밀 측위. 저정밀 폴백(타임아웃 재시도)만 60초 캐시 허용(빠른 폴백).
    const opts = (hi: boolean): PositionOptions => ({ timeout: hi ? 10000 : 6000, enableHighAccuracy: hi, maximumAge: hi ? 0 : 60000 })
    const onErr = async (err: GeolocationPositionError, triedLow: boolean) => {
      // 타임아웃(code 3) + 고정밀만 시도 → 저정밀 1회 재시도(빠르고 실내서도 잘 잡힘).
      if (err.code === 3 && !triedLow) {
        navigator.geolocation.getCurrentPosition(
          (pos) => applyLoc({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
          (e2) => { void onErr(e2, true) },
          opts(false),
        )
        return
      }
      setLocating(false)
      // 인앱 브라우저(카톡/인스타 등)면 최우선 — 위치 제한이라 '외부 브라우저로 열기' 유도.
      if (detectInAppBrowser()) { setGeoHelp('inapp'); return }
      // 🗺️ 2026-07-15 (대표 — "권한 필요만 뜨지 말고 실제로 수정되게"): 실제 권한 상태를 조회해
      //   '아직 거부 아님(prompt)' 이면 재시도 = 네이티브 권한창 재요청(설정 안 가도 그 자리서 허용).
      //   진짜 'denied' 일 때만 설정 안내(+ 아래 effect 가 설정 변경을 감지해 자동 복구).
      const perm = await checkPermission('geolocation')
      if (perm === 'denied') setGeoHelp('denied')
      else if (perm === 'prompt') setGeoHelp('prompt')          // 재요청 가능 — '위치 허용' 버튼이 권한창 재호출
      else if (err.code === 1) setGeoHelp('denied')             // unknown(iOS 등)+거부코드 → 설정
      else if (err.code === 3) setGeoHelp('timeout')            // TIMEOUT — 재시도
      else setGeoHelp('unavailable')                            // POSITION_UNAVAILABLE 등
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => applyLoc({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (err) => { void onErr(err, false) },
      opts(true),
    )
  }, [userLoc, nearMeMode])

  // 🗺️ 2026-07-15 (대표 — "권한 필요만 뜨지 말고 실제로 수정되게"): 안내 시트가 떠 있는 동안 위치 권한이
  //   'granted' 로 바뀌면(사용자가 설정/권한창에서 허용) **자동으로** 시트를 닫고 내 주변을 켠다 — 다시 안 눌러도 됨.
  useEffect(() => {
    if (!geoHelp || typeof navigator === 'undefined' || !navigator.permissions?.query) return
    let status: PermissionStatus | null = null
    let cancelled = false
    navigator.permissions.query({ name: 'geolocation' as PermissionName }).then((s) => {
      if (cancelled) return
      status = s
      s.onchange = () => { if (s.state === 'granted') { setGeoHelp(null); requestNearMe() } }
    }).catch(() => { /* 미지원(iOS 등) — onchange 없이 사용자가 '위치 허용/다시 시도'로 재요청 */ })
    return () => { cancelled = true; if (status) status.onchange = null }
  }, [geoHelp, requestNearMe])

  // 🧭 2026-09-09 (대표 "거리순인데 정렬이 안 되어 있다"): 거리순을 고르면 위치를 요청한다.
  //   못 얻으면 effective-sort.ts 가 안전망(사유는 그 헤더). 이미 '내 주변' 모드면 안 부른다 —
  //   requestNearMe 가 그 경우 토글이라 정렬을 되돌린다.
  const chooseSort = useCallback((s: SortBy) => {
    setSortByUser(s)
    if (s === 'distance' && !userLoc && !nearMeMode) requestNearMe()
  }, [setSortByUser, userLoc, nearMeMode, requestNearMe])

  // 📜 2026-07-08 (대표 "카테고리 버튼 누를 때마다 상단으로"): 카테고리 전환 시 리스트 최상단으로 스크롤.
  const selectVoucherType = useCallback((v: MapVoucherType) => {
    setVoucherType(v)
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' })
      listScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })  // 지도 모드 바텀시트 ScrollArea
    }
  }, [])

  // 🔎 2026-07-20 (대표 — 지도 검색 URL 반영): search ↔ ?q= 동기(replace, 히스토리 오염 X). 카테고리(?category)는 보존.
  useEffect(() => {
    const cur = searchParams.get('q') || ''
    const q = search.trim()
    if (cur === q) return
    const p = new URLSearchParams(searchParams)
    if (q) p.set('q', q); else p.delete('q')
    setSearchParams(p, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search])

  /**
   * 🗺️ **지도는 검색 결과를 따라간다** (2026-09-03 — 대표 신고 "검색을 했을 때 무관한 지도 위치가 떠").
   *   규칙은 `useSearchPan` 한 곳에 있다(결과 핀 우선 · 결과 0일 때만 지명 · 질의당 1회).
   */
  const submitMapSearch = useSearchPan({
    search,
    setSearch,
    category: searchCategory,
    results: filtered,
    resultsReadyFor: searchDealsFor,
    mapRef: mapInstance,
    active: mode === 'map' && sdkLoaded,
  })

  // 🌍 2026-07-08 (대표 "가장 이상적으로" — 레이어 2+3): 줌-인지형 뷰포트 로딩.
  //   · 줌아웃(level ≥ 9, 시/전국): 서버 **집계**(/products/map-clusters)만 받아 격자 버블 렌더 —
  //     매장 수만 개여도 다운로드·오버레이가 격자 수(수십 개)로 고정.
  //   · 동네 줌(level < 9): 집계 해제 + (로드분이 바운드에 도달했을 때만) 보이는 영역 bbox 딜 로드·병합.
  //   실패 시 기존 딜 렌더 유지(graceful) — 집계 fetch 가 죽어도 지도는 동작.
  const AGG_LEVEL = 9
  useEffect(() => { setViewportDeals([]); setAggClusters(null) }, [voucherType])  // 카테고리 전환 시 리셋
  // 🔎 집계 모드 진입(줌아웃) 시 선택 해제 — 핀이 사라졌는데 하단 선택 카드만 남던 잔존 UX 제거.
  useEffect(() => { if (aggClusters && aggClusters.length > 0) setSelected(null) }, [aggClusters])
  useEffect(() => {
    if (!mapView || !sdkLoaded) return
    const map = mapInstance.current
    if (!map || !window.kakao?.maps) return
    let timer: ReturnType<typeof setTimeout> | null = null
    const onIdle = () => {
      // 🗺️ 2026-07-15: 뷰포트 bounds 를 즉시 갱신 → 리스트(viewportList)가 지도 이동을 바로 따라감. fetch 는 아래 디바운스.
      try {
        const bb = map.getBounds()
        if (bb) {
          const s = bb.getSouthWest(), n = bb.getNorthEast()
          setMapBounds({ swLat: s.getLat(), swLng: s.getLng(), neLat: n.getLat(), neLng: n.getLng() })
        }
      } catch { /* */ }
      if (timer) clearTimeout(timer)
      timer = setTimeout(async () => {
        try {
          const b = map.getBounds(); if (!b) return
          const sw = b.getSouthWest(), ne = b.getNorthEast()
          const bbox = snapMapBbox(sw.getLat(), sw.getLng(), ne.getLat(), ne.getLng())
          const cat = voucherType === 'all' ? 'all' : voucherType
          const level = map.getLevel()
          if (level >= AGG_LEVEL) {
            // 줌아웃 — 서버 격자 집계(레벨별 격자 크기)
            const cell = level >= 12 ? 1 : level >= 11 ? 0.5 : level >= 10 ? 0.25 : 0.1
            const res = await api.get('/api/group-buy/products/map-clusters', { params: { category: cat, bbox, cell } })
            const arr = (res.data?.success ? (res.data.data || []) : []) as ServerCluster[]
            if (arr.length) setAggClusters(arr)  // 빈 응답이면 기존 렌더 유지(깜빡임 방지)
          } else {
            setAggClusters(null)
            // 🗺️ 2026-07-15 (대표 — "지도 보는 위치의 이용권이 떠야 해" + "물량 많아지면?"): 동네 줌에선
            //   항상 보이는 영역(bbox) 딜을 로드·병합 → 초기 근접 로드 밖(다른 동네로 패닝)도 그 지역 딜이 뜸.
            //   서버 응답은 edge-cache(300s)·limit 500 이라 스케일 안전. (기존: 로드분 500개 넘을 때만 발동.)
            const res = await api.get('/api/group-buy/products', { params: { category: cat, bbox, limit: 500 } })
            const arr = (res.data?.success ? (res.data.data || []) : []) as Restaurant[]
            if (arr.length) setViewportDeals(prev => {
              const seen = new Set(prev.map(p => (p as { id?: number | string }).id))
              const add = arr.filter(p => !seen.has((p as { id?: number | string }).id))
              return add.length ? [...prev, ...add] : prev
            })
          }
        } catch { /* graceful — 기존 딜 렌더 유지 */ }
      }, 400)
    }
    // 🗺️ 2026-07-15: 사용자가 지도를 **직접 드래그**하면 뷰포트가 위치를 지배 → 남은 지역 필터 해제
    //   (패닝해 간 동네가 이전 필터에 가려지지 않게). dragend 는 프로그램적 panTo/setBounds/핀클릭엔 미발화 →
    //   필터/‘내 주변’/핀 선택 이동은 필터 유지, 손으로 끈 것만 해제.
    const onDragEnd = () => {
      if (regionRef.current || districtRef.current) { setRegion(''); setDistrict('') }
    }
    window.kakao.maps.event.addListener(map, 'idle', onIdle)
    window.kakao.maps.event.addListener(map, 'dragend', onDragEnd)
    return () => {
      if (timer) clearTimeout(timer)
      try {
        window.kakao.maps.event.removeListener(map, 'idle', onIdle)
        window.kakao.maps.event.removeListener(map, 'dragend', onDragEnd)
      } catch { /* */ }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapView, sdkLoaded, baseRestaurants.length, voucherType])

  // 🗺️ 2026-06-22 (대표 시안 — 야놀자식): 상품 선택 시 하단은 납작한 가로 카드(SelectedDealCard)로
  //   바뀌고 지도가 넓어짐. 그 넓은 지도의 중앙('card' 오프셋)에 핀을 배치 + level 4 확대.
  const selectAndPan = (r: Restaurant) => {
    setSelected(r)
    setMapView(true)
    if (r.restaurant_lat && r.restaurant_lng) {
      panToProduct(r.restaurant_lat, r.restaurant_lng, 4, 'card')
    }
  }

  // 선택 카드 좌우 스와이프/버튼 → 인접 딜로 이동 + 지도 recenter.
  const selectedIndex = selected ? displayList.findIndex(r => r.id === selected.id) : -1
  const goAdjacent = (dir: 1 | -1) => {
    if (selectedIndex < 0) return
    const next = displayList[selectedIndex + dir]
    if (next) selectAndPan(next)
  }

  // 🗺️ 2026-07-25 (전수조사 H1/H2/H4/M1/M2): 시트 드래그/스냅은 useSheetDrag 훅으로 —
  //   top 은 full 위치 고정(SHEET_BASE_TOP) + snap 이동/드래그 전부 transform(translateY, 컴포지터 전용).
  //   시각적 snap top 설계값(peek 100dvh-240px · mid 40dvh · full safe+104px)은 기존과 동일 —
  //   useKakaoMap centerOffsetForSheet 미러 유지.
  // 🗺️ 2026-07-16: 동기 초기화(첫 프레임 flash 방지 — PC 분할 레이아웃이 마운트 후 깜빡이지 않게). SSR-safe.
  const [isLgViewport, setIsLgViewport] = useState(isLgNow)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia('(min-width: 1024px)')
    const onChange = () => setIsLgViewport(mq.matches)
    onChange()
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  // 🗺️ 2026-07-16 (대표 — PC 지도뷰 분할): lg 경계를 넘으면 지도 컨테이너 폭(좌 400px 패널 유무)이 바뀌므로
  //   Kakao 지도를 relayout(중심 보존). 고정 뷰포트 최초 로드는 CSS 정적 오프셋이라 relayout 불필요(무해).
  useEffect(() => {
    const map = mapInstance.current
    if (!map || !window.kakao?.maps) return
    const c = map.getCenter?.()
    // 🗺️ 2026-07-16 (대표 신고 — 마우스 지도 이동): 지도 생성 직후에도 relayout 1회 — 컨테이너 폭이 CSS(lg
    //   분할 오프셋)로 확정된 뒤 Kakao 내부 크기/히트영역을 재계산해 드래그 좌표 오차 방지.
    const id = setTimeout(() => { try { map.relayout(); if (c) map.setCenter(c) } catch { /* silent */ } }, 60)
    return () => clearTimeout(id)
  }, [isLgViewport, sdkLoaded])
  // 🗺️ 2026-07-25 (전수조사 M7): Kakao 는 컨테이너 리사이즈를 자동 감지 안 함 — 모바일 회전/주소창
  //   변화/PC 창 조절 후 드래그 좌표·히트영역 드리프트. ResizeObserver → relayout(중심 보존, 150ms 디바운스).
  useEffect(() => {
    const el = mapRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    let timer: ReturnType<typeof setTimeout> | null = null
    let lastW = el.clientWidth
    const ro = new ResizeObserver(() => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        const map = mapInstance.current
        if (!map || !window.kakao?.maps) return
        // 가려진 아래를 펼 때는 useKakaoMap 이 이미 relayout·보정했다 — 다시 하면 진행 중인 pan 을 끊는다.
        if (el.clientHeight === layoutHeightRef.current && el.clientWidth === lastW) return
        lastW = el.clientWidth; layoutHeightRef.current = el.clientHeight
        try { const c = map.getCenter?.(); map.relayout(); if (c) map.setCenter(c) } catch { /* silent */ }
      }, 150)
    })
    ro.observe(el)
    return () => { if (timer) clearTimeout(timer); ro.disconnect() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sdkLoaded])
  // 시트 드래그 훅 — 모바일(<lg)만. listScrollRef 는 H4 콘텐츠 드래그 위임 대상.
  // 🗺️ 2026-08-19 (대표 — 지도 위 컨트롤을 왼쪽 리스트 상단으로): 같은 컨트롤을 두 자리에 그린다
  //   (📱 지도 오버레이 / 🖥️ 좌측 패널 헤더). props 를 한 곳에 모아 **두 호출부가 절대 갈리지 않게** 한다.
  const topBarProps = {
    search, setSearch, onSubmitSearch: submitMapSearch, searchFocused, setSearchFocused,
    searchHistory, setSearchHistory, pushSearchHistory, voucherType, setVoucherType: selectVoucherType,
    nearMeMode, requestNearMe, activeFilterCount, onOpenFilter: () => setFilterSheetOpen(true), home,
  }

  const { sheetRef, dragging: sheetDragging, handleProps: sheetHandleProps } = useSheetDrag({
    sheetSnap, setSheetSnap, enabled: !isLgViewport, listRef: listScrollRef,
  })

  // 🏠 2026-06-20 (대표 — 홈=당근식 1줄 리스트 + 지도 강조버튼): 리스트 모드. 데이터/지오코딩/정렬/필터는
  //   동일(위 hooks 공유), 지도 대신 1줄 리스트(RestaurantList) 풀페이지 + 상단 지역선택 + 하단 플로팅 '지도' 버튼.
  if (mode === 'list') {
    const regionLabel = district
      ? (findDistrictGroup(region, district)?.label.split('/')[0] || '지역')
      : region
      ? (findRegionByKey(region)?.label.replace('\n', ' ') || '지역')
      : nearMeMode
      // 🧭 2026-07-07 (대표 — '내 주변' 기준): 지역 미선택 + 내 주변 모드면 감지된 동네(폴백 '내 주변').
      ? (nearDong || '내 주변')
      : '전국'
    return (
      <div className="bg-white dark:bg-[#11141C] min-h-[100dvh]">
        <SEO title={t('seo.home.title', { defaultValue: '유어딜 — 내 주변 동네딜' })} description={t('seo.home.description', { defaultValue: '내 주변 동네딜을 한눈에. 식사·뷰티·헬스·숙소·반려·액티비티 이용권.' })} url="/" />
        {/* 상단: 로고 + 지역선택 + 알림/장바구니 */}
        <div className="sticky top-0 z-30 bg-white/95 dark:bg-[#11141C]/95 backdrop-blur-md border-b border-gray-100 dark:border-[#2C2F35]">
          <div className="ur-content-wide px-5 lg:px-8 h-12 flex items-center justify-between gap-2">
            {/* 🗺️ 2026-06-22 (대표 — 위치 교체): 로고를 좌측으로, 지역선택(전국)을 우측 그룹으로. */}
            <Link to="/" aria-label="홈" className="shrink-0 flex items-center">
              <UrDealLogo size={18} />
            </Link>
            <div className="flex items-center gap-1 text-gray-700 dark:text-gray-200 min-w-0">
              <button onClick={() => setFilterSheetOpen(true)} className="flex items-center gap-1 min-w-0 text-left mr-1">
                <PinIcon className="w-4 h-4 text-gray-900 dark:text-white shrink-0" />
                <span className="text-[15px] font-bold text-gray-900 dark:text-white truncate">{regionLabel}</span>
                <ChevronDown className="w-4 h-4 text-gray-500 dark:text-gray-400 shrink-0" />
              </button>
              <button onClick={() => navigate('/search')} aria-label="검색" className="p-2 shrink-0"><Search className="h-5 w-5" strokeWidth={1.5} /></button>
              <button onClick={bell.open} aria-label="알림" className="p-2 shrink-0"><BellIcon className="h-5 w-5" /></button>
              <button onClick={() => navigate('/cart')} aria-label="장바구니" className="p-2 shrink-0"><BagIcon className="h-5 w-5" /></button>
            </div>
          </div>
          {/* 카테고리 칩 + 필터/정렬 */}
          <SheetFilterBar
            activeFilterCount={activeFilterCount}
            onOpenFilter={() => setFilterSheetOpen(true)}
            nearMeMode={nearMeMode}
            requestNearMe={requestNearMe}
            voucherType={voucherType}
            setVoucherType={selectVoucherType}
            filteredCount={(loading || stillHunting) && displayList.length === 0 ? null : (!needsAll && !search ? (feedTotal ?? displayList.length) : filtered.length)}
            userLoc={userLoc}
            sortBy={sortBy}
            setSortBy={chooseSort}
            favorites={favorites}
            showFavoritesOnly={showFavoritesOnly}
            setShowFavoritesOnly={setShowFavoritesOnly}
          />
        </div>
        {/* 1줄 리스트 */}
        <div className="ur-content-wide px-3 lg:px-8 pt-3 pb-28">
          {/* 🗺️ 2026-07-19 (대표 — 거리 표시 로직): 반경 5km 내 딜 0개 → 안내 배너 + 지역선택 유도. */}
          <NearbyEmptyBanner loading={loading} userLoc={userLoc} sortBy={sortBy} list={displayList} onOpenRegion={() => setFilterSheetOpen(true)} />
          <RestaurantList
            loading={loading || (stillHunting && displayList.length === 0)}
            filtered={displayList}
            selected={null}
            userLoc={userLoc}
            onSelect={(r) => navigate(detailHref(r))} onIntent={prefetchDetail}
            fcfsMap={fcfsMap} voucherType={voucherType}
            onLoadMore={loadMore} hasMoreOnServer={!reachedEnd}
          />
          <SiteFooter />{/* 🧭 2026-07-19 대표 — 서비스 최하단 소개 3종 링크(모바일 홈=리스트라 푸터 부재였음) */}
        </div>
        {/* 플로팅 '지도로 보기' 버튼 — 하단 네비 위 중앙.
            🎨 2026-07-03 (대표 시안 A 선택): 이모지(📍/기기별 편차) → lucide Map(접힌 지도) 라인 아이콘.
            전역 Map(생성자) 가림 방지 위해 `Map as MapIcon` 별칭. 아이콘 색 = 알약 글자색(currentColor). */}
        <button
          onClick={() => navigate('/map')}
          className="fixed left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 bg-brand text-white rounded-full pl-4 pr-4 py-2 shadow-lg active:scale-95 transition-transform"
          style={{ bottom: 'calc(3.5rem + env(safe-area-inset-bottom,0px) + 16px)' }}
          aria-label={t('map.viewMap', { defaultValue: '지도로 보기' })}
        >
          <MapIcon className="w-[18px] h-[18px] shrink-0" strokeWidth={2} />
          <span className="text-[15px] font-bold">{t('map.viewMap', { defaultValue: '지도로 보기' })}</span>
        </button>
        {filterSheetOpen && (
          <FilterSheet
            region={region} district={district} sortBy={sortBy} radiusKm={radiusKm} priceRange={priceRange}
            hasUserLoc={!!userLoc} countFor={countFor}
            onApply={(rg, dist, sort, radius, price) => {
              setRegion(rg); setDistrict(dist); chooseSort(sort); setRadiusKm(radius); setPriceRange(price); setFilterSheetOpen(false)
            }}
            onClose={() => setFilterSheetOpen(false)}
          />
        )}
      </div>
    )
  }

  return (
    /* 🖥️ 2026-07-19 (대표 — "/map 도 상단바"): lg+ 는 전역 DesktopTopNav(2행 ~102px)가 위에 오므로
       지도 표면 높이를 그만큼 축소(여기어때식 [네비 위 + 지도 분할 아래]). <lg 는 기존 풀스크린 그대로. */
    <Screen fixed className="relative w-full bg-gray-100 dark:bg-[#1D1F29] overflow-hidden pb-16 lg:h-[calc(100dvh-102px)]">
      <SEO
        title={home ? t('seo.home.title', { defaultValue: '유어딜 — 내 주변 동네딜 지도' }) : '내 주변 동네딜 지도 - 걸어갈 수 있는 할인'} /* 🔎 /map 은 서버 메타(CONSUMER_SURFACE_SEO['/map'])와 같은 글자 — 표 import 는 홈 봉투를 쪼개 청크가 는다(2026-10-31 실측), 시험이 대조 */
        description={home ? t('seo.home.description', { defaultValue: '내 주변 동네딜을 지도에서 한눈에. 식사·숙소·뷰티 이용권을 가까운 순으로.' }) : '지금 있는 자리에서 가까운 순으로 동네 이용권을 봅니다. 맛집·카페·뷰티·숙소를 지도에서 고르고 할인가로 사서 그 매장에서 바로 쓰세요. 지도를 움직이면 보이는 동네의 매장이 목록 위로 올라오고, 매장마다 거리와 할인가가 함께 보입니다. 정렬과 거리, 가격대는 필터에서 바꿀 수 있어요.'}
        url={home ? '/' : '/map'}
      />
      <h1 className="sr-only">내 주변 동네딜 지도</h1>

      {/* ═══ 풀스크린 카카오맵 (배경) ═══
          🛡️ 2026-04-30 CLS: mapRef 컨테이너 항상 렌더 → SDK load 시 placeholder
            swap 없이 inset-0 에 카카오맵이 그려짐. layout shift 0. */}
      {/* 🛡️ 2026-05-16: touchAction='none' — 카카오 SDK 가 핀치/패닝 제스처 완전 take-over.
            기존엔 부모(pb-16) 의 scroll touch 가 핀치 제스처 가로채 줌 안 됨. */}
      {/* 🗺️ 2026-07-16 (대표 — PC 지도뷰 분할): lg+ 에서 좌측 400px 리스트 패널 오른쪽으로 지도 오프셋(lg:left-[400px]).
          모바일(<lg)은 inset-0 풀스크린 그대로(lg: no-op). */}
      <div ref={mapRef} className="absolute inset-0 lg:left-[400px] bg-gray-100 dark:bg-[#1D1F29]" style={{ touchAction: 'none' }} />
      {!(sdkLoaded && window.kakao?.maps) && (
        <div className="absolute inset-0 lg:left-[400px] bg-gray-100 dark:bg-[#1D1F29] flex flex-col items-center justify-center pointer-events-none">
          <PinIcon className="w-12 h-12 text-gray-300 dark:text-gray-600 mb-3" />
          {sdkError ? (
            <>
              <p className="text-[15px] text-gray-500 dark:text-gray-400 font-medium">{t('restaurantMap.mapErrorTitle')}</p>
              <p className="text-[12px] text-gray-400 dark:text-gray-500 mt-1">{t('restaurantMap.mapErrorSub')}</p>
            </>
          ) : (
            <p className="text-[15px] text-gray-500 dark:text-gray-400 font-medium">{t('restaurantMap.mapLoading', { defaultValue: '지도를 불러오는 중...' })}</p>
          )}
        </div>
      )}

      {/* ═══ 상단 floating 바 — 📱 **모바일 전용**(2026-08-19 대표 확정). PC(lg+)는 같은 컨트롤이
           좌측 리스트 패널 헤더로 들어간다(아래 `variant="panel"`) — 지도를 가리지 않게. ═══ */}
      <MapTopBar {...topBarProps} />

      {/* 🗺️ 2026-07-16 (대표 요청 — 위치 로딩 표시): 측위 중이면 상단 중앙(검색바 아래)에 작은 알약.
          지도를 안 가리게 pointer-events-none. PC 분할에선 지도 영역(좌 400px 패널 오른쪽) 중앙 정렬. */}
      {/* 🧱 2026-10-17 대표 신고: 상단 바가 94px(검색+칩)까지라 62px 알약이 칩 사이에 끼었다 → 칩 아래로. PC 는 상단 바 없음. */}
      {locating && (
        <div className="absolute top-[104px] lg:top-4 left-1/2 -translate-x-1/2 lg:left-[calc(50%+200px)] z-20 pointer-events-none">
          <span className="inline-flex items-center gap-2 px-3 py-2 rounded-full bg-gray-900/85 text-white text-[12px] font-medium shadow-lg backdrop-blur">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            내 위치 찾는 중…
          </span>
        </div>
      )}

      {/* 🗺️ 2026-06-23 (대표 — 현위치 버튼): 누르면 GPS 현위치로 지도 이동(+파란 점 표시).
          peek 시트(240px) 위로 떠 있게 배치. nearMe 활성 시 강조, 조회 중 스피너. */}
      <button
        onClick={requestNearMe}
        disabled={locating}
        aria-label={nearMeMode ? t('restaurantMap.myLocationOff', { defaultValue: '내 위치 해제' }) : t('restaurantMap.myLocation', { defaultValue: '현위치로 이동' })}
        aria-pressed={nearMeMode}
        className={`absolute right-3 z-20 w-10 h-10 flex items-center justify-center rounded-full active:scale-95 transition-all shadow-[0_2px_8px_rgba(22,24,28,0.18)] ${
          (nearMeMode || locating) ? 'bg-brand text-white' : 'bg-white text-gray-800' // light-fixed: 지도 위(B안 — 켜짐=블루 면, 테마 무관)
        }`}
        style={{ bottom: isLgViewport ? (selected ? '150px' : '24px') : (selected ? 'calc(3.5rem + env(safe-area-inset-bottom, 0px) + 150px)' : 'calc(240px + 16px)') }}
      >
        {locating ? <Loader2 className="w-[18px] h-[18px] animate-spin" /> : <LocateFixed className="w-[18px] h-[18px]" />}
      </button>

      {/* 🗺️ 2026-06-22 (대표 시안 — 야놀자식): 선택 시 하단은 납작한 가로 카드(SelectedDealCard).
          🗺️ 2026-07-16 (대표 신고 — PC 지도 상품 클릭 시 좌측이 빔): 모바일은 시트↔카드 배타지만,
          PC(lg)는 좌측 리스트 패널을 '항상' 유지하고 선택 카드는 지도 영역(우)에만 오버레이한다. */}
      {selected && (
        <SelectedDealCard
          selected={selected}
          userLoc={userLoc}
          onClose={() => setSelected(null)}
          onPrev={() => goAdjacent(-1)}
          onNext={() => goAdjacent(1)}
          hasPrev={selectedIndex > 0}
          hasNext={selectedIndex >= 0 && selectedIndex < displayList.length - 1}
          position={selectedIndex + 1}
          total={displayList.length}
        />
      )}

      {/* 좌측 리스트 패널(시트) — PC(lg)는 선택 여부와 무관하게 항상 표시(빈 좌측 방지), 모바일은 미선택 시만. */}
      {(!selected || isLgViewport) && (
        /* ═══ Bottom Sheet (드래그 가능, 3-snap) — 칩은 상단 MapTopBar 로 이동, 시트는 리스트만 ═══
           🗺️ 2026-07-16 (대표 — PC 지도뷰 분할): lg+ 에서는 하단 시트가 아니라 좌측 400px 고정 리스트 패널로
           도킹(top:0 + bottom-0 = 풀높이, 드래그/transform 무효). 모바일(<lg)은 기존 3-snap 시트. 🎨 11-03 바탕=페이지색 bg-warm(다크 통일). */
        <div
          ref={sheetRef}
          className="absolute left-0 right-0 bottom-0 z-30 bg-warm rounded-t-3xl shadow-[0_-4px_24px_rgba(0,0,0,0.08)] flex flex-col lg:top-0 lg:w-[400px] lg:right-auto lg:rounded-none lg:shadow-none lg:border-r lg:border-gray-100 dark:lg:border-[#2C2F35]"
          style={isLgViewport ? { top: 0 } : {
            // H2: top 은 full 위치 고정 — snap 이동/드래그는 전부 transform(컴포지터 전용). 드래그 중엔
            //   useSheetDrag 가 rAF 로 DOM transform 을 직접 갱신(transform 문자열이 안 바뀌어 React 무간섭).
            top: SHEET_BASE_TOP,
            transform: SHEET_SNAP_TRANSLATE[sheetSnap],
            transition: sheetDragging ? 'none' : SHEET_SNAP_TRANSITION,
            willChange: 'transform',
          }}
          role="dialog"
          aria-label={t('restaurantMap.listAria', { defaultValue: '맛집 목록' })}
        >
          {/* Drag handle — Pointer Events + 캡처(M1). 리스트 위 스와이프도 시트를 움직임(H4 — useSheetDrag 위임). */}
          <div
            className="flex justify-center py-3 cursor-grab active:cursor-grabbing select-none touch-none lg:hidden"
            {...sheetHandleProps}
            role="slider"
            aria-label={t('restaurantMap.sheetResizeAria', { defaultValue: '시트 크기 조절' })}
            aria-valuemin={0}
            aria-valuemax={2}
            aria-valuenow={sheetSnap === 'peek' ? 0 : sheetSnap === 'mid' ? 1 : 2}
            tabIndex={0}
          >
            <div className={`h-1 rounded-full transition-[width,background-color] duration-200 motion-reduce:transition-none ${sheetDragging ? 'w-14 bg-gray-400' : 'w-10 bg-gray-300'}`} />
          </div>

          {/* 🗺️ 2026-08-19 (대표 — "지도 위 검색·버튼들을 왼쪽 상품 리스트 상단으로"): PC 전용 헤더.
              같은 `MapTopBar` 를 `variant="panel"` 로 그린다(마크업 한 벌 — 두 벌이면 반드시 갈린다). */}
          <MapTopBar variant="panel" {...topBarProps} />

          {/* count + sort (칩은 상단으로 — hideChips) */}
          <SheetFilterBar
            activeFilterCount={activeFilterCount}
            onOpenFilter={() => setFilterSheetOpen(true)}
            nearMeMode={nearMeMode}
            requestNearMe={requestNearMe}
            voucherType={voucherType}
            setVoucherType={setVoucherType}
            filteredCount={(loading || stillHunting) && displayList.length === 0 ? null : (!needsAll && !search ? (feedTotal ?? displayList.length) : displayList.length)}
            viewportCount={viewportInCount}
            regionLabel={viewportRegion}
            userLoc={userLoc}
            sortBy={sortBy}
            setSortBy={chooseSort}
            favorites={favorites}
            showFavoritesOnly={showFavoritesOnly}
            setShowFavoritesOnly={setShowFavoritesOnly}
            hideChips
          />

          {/* ═══ 시트 안 스크롤 결과 리스트 (ScrollArea = flex-1 min-h-0 overflow 내장 → 하단 잘림 함정 제거)
               H4: 비-full 스냅에선 touch-action none — 리스트 위 스와이프가 시트 확장/축소로 위임(당근식).
               full 에선 네이티브 스크롤(pan-y) + scrollTop 0 하향 제스처만 시트 축소로 라우팅. ═══ */}
          <ScrollArea
            ref={listScrollRef}
            /* 📜 문서가 아니라 이 컨테이너가 스크롤된다 — 뒤로가기 복원이 안 닿던 유일한 자리(2026-09-01). */
            data-scroll-restore="map-list"
            className="px-3 pt-3 pb-24"
            style={{ overscrollBehavior: 'contain', touchAction: !isLgViewport && sheetSnap !== 'full' ? 'none' : undefined }}
          >
            {/* 🗑️ 2026-09-08 (대표 *"거리순이 가장 우선이야"* + *"오늘의 핫딜은 원래 없었지 않아? 왜 생긴거지?"*):
                여기 있던 '오늘의 핫딜' 캐러셀(할인율 TOP5, 2026-04-30 `eb153b842`)을 제거했다. 이유 셋:
                ① **거리순을 가로챘다** — 시트는 거리순인데 그 위에 할인율순 다섯 장이 먼저 서 있었다.
                   "가까운 순이 가장 우선"이면 화면 맨 위가 가까운 것이어야 한다.
                ② **바로 아래 첫 줄과 겹쳤다** — 거리 1등과 할인 1등이 같은 상품이면 한 화면에 두 번 뜬다
                   (대표 실측 캡처). 홈에서 2026-09-06 에 고친 "같은 이용권이 두 번"과 같은 클래스인데
                   지도엔 그 처방이 안 갔다.
                ③ **"5곳"이 전체에서 고른 게 아니었다** — 2026-09-03 수요 로딩 이후 화면은 가까운 50개만
                   갖고 있어서, 위에 "338곳"이라 적혀 있어도 실제로는 그 50개 중 top 5 였다.
                🔁 되살리려면 `git revert` 로 이 커밋의 이 블록 + `heroDeals` + 컴포넌트 파일을 복원한다.
                   (같은 이름의 쇼핑/메인 '오늘의 핫딜'은 이미 2026-06-04 에 "불필요"로 제거됐다 — 그때
                    지도 쪽만 남아 있었고, 2026-09-03 재디자인으로 모양이 바뀌어 새것처럼 보였다.) */}
            <RestaurantList
              loading={loading || (stillHunting && viewportList.length === 0)}
              filtered={viewportList}
              selected={selected}
              userLoc={userLoc}
              onSelect={selectAndPan}
              fcfsMap={fcfsMap}
             
              voucherType={voucherType}
              onLoadMore={loadMore}
              hasMoreOnServer={!reachedEnd}
            />
          </ScrollArea>
        </div>
      )}

      {/* 🛡️ 옵션 B — 회색 핀 (일반 맛집) 클릭 모달 */}
      {suggestionFor && (
        <SuggestionModal
          place={suggestionFor}
          onClose={() => setSuggestionFor(null)}
        />
      )}

      {/* 🛍️ 2026-06-20 필터 시트 A안 — 지역 + 정렬 + 거리반경 + 가격대 */}
      {filterSheetOpen && (
        <FilterSheet
          region={region}
          district={district}
          sortBy={sortBy}
          radiusKm={radiusKm}
          priceRange={priceRange}
          hasUserLoc={!!userLoc}
          countFor={countFor}
          onApply={(rg, dist, sort, radius, price) => {
            setRegion(rg)
            setDistrict(dist)
            chooseSort(sort)
            setRadiusKm(radius)
            setPriceRange(price)
            setMapView(true)
            setFilterSheetOpen(false)
            // 🗺️ 2026-07-15 (대표 — "필터로 위치 설정하면 그거에 맞게 지도가 최대한 정확하게"):
            //   선택 지역에 매칭되는 딜 핀에 fit(가장 정확) → 없으면 지오코딩 → 시/도표 폴백. (기존 REGIONS 9개
            //   시/도 중심 pan 은 세부지역·미등록 시/도를 못 맞췄음.) 좌표 없는 rg 는 no-op(가드 내부 처리).
            if (rg && mapInstance.current && window.kakao?.maps) {
              const pins = enrichedRestaurants
                .filter(r => matchesFilter(r, rg, dist, radius, price) && r.restaurant_lat && r.restaurant_lng)
                .map(r => ({ lat: r.restaurant_lat, lng: r.restaurant_lng }))
              void panToRegionAccurate(mapInstance.current, rg, dist, pins)
            }
          }}
          onClose={() => setFilterSheetOpen(false)}
        />
      )}

      {/* 🗺️ 2026-07-15 (대표 — "내 주변 누르니 권한 필요 뜨면?"): 위치 실패 상황별 안내 시트. */}
      {geoHelp && (
        <GeoHelpSheet
          reason={geoHelp}
          onClose={() => setGeoHelp(null)}
          onRetry={requestNearMe}
        />
      )}
      {bell.sheet}
    </Screen>
  )
}

// FilterSheet 는 ./restaurant-map/FilterSheet 에서 import.

