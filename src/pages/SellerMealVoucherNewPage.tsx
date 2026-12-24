/**
 * 🎟️ 이용권 등록 — 3단계 위저드 (2026-08-23 대표 승인 리뉴얼)
 *   대표 요구: "처음에 카카오맵으로 매장 검색하고 최대한 자동입력. 매장 등록이 되어있으면
 *   자동으로. 매장이 여러개면 선택하면 되고. 임시저장도 돼야 해."
 *
 *   [1 매장] 등록 매장 자동 상속(GET /stores/context) · 다매장 칩 선택 · 카카오맵 검색
 *   [2 이용권] 종류·이름·가격·사진·실수령가
 *   [3 판매 설정] 재고·한도 · 유효기간 기본 무기한 · 미리보기 → 등록
 *   (2026-09-04 대표 "마감 개념은 없어" — '판매 마감' 입력은 이 단계에서 제거됐다.)
 *
 *   임시저장 = localStorage 드래프트(voucher-form.ts) — 자동저장 + 명시 버튼 + 복원 배너.
 *   제출 payload 는 종전과 동일 계약(POST /api/seller/products) — 단 group_buy_target 은
 *   항상 0(즉시판매 단일가 모델에서 목표 인원 입력 제거), voucher_expiry 미설정 = 무기한.
 *
 * ## 🪟 마이 안에서도 **이 파일 그대로** 열린다 (2026-09-26, 설계 §21)
 * 대표 *"이용권 등록, 숙소까지 해줘"*. 같은 폼을 시트용으로 다시 만들면 **반드시 한쪽만 고쳐지고**,
 * 그때부터 두 화면이 다른 상품을 만든다. 그래서 복제하지 않고 `embedded` 로 껍데기만 벗긴다:
 *   - `SellerLayout bare` — 사이드바·상단바·하단 탭·도매 리다이렉트 없음(좌석은 마이가 이미 확인했다)
 *   - 끝난 뒤 `navigate(...)` 대신 **콜백** — 시트 안에서 라우팅하면 마이가 통째로 사라진다
 *   - 로그인 리다이렉트도 하지 않는다(마이는 이미 로그인 상태이고, 튕기면 작성 중인 내용이 날아간다)
 * ⚠️ 폼·검증·제출 payload·임시저장은 **한 글자도 안 바뀐다** — 시험이 그것을 고정한다.
 */
import { useEffect, useRef, useState } from 'react'
import { noEnterSubmit } from '@/lib/no-enter-submit'
import SeedingOfferFields from '@/components/seeding/SeedingOfferFields'
import { isAgencySeatToken } from '@/shared/agency-seat-token'
import { DEFAULT_OFFER, type SeedingOffer } from '@/shared/seeding'
import { useTranslation } from '@/lib/i18n-lite'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Utensils, CheckCircle, ChevronLeft, ChevronRight } from 'lucide-react'
import api from '@/lib/api'
import { applyPinMove, type PinLocation } from '@/shared/pin-move'
import { toast } from '@/hooks/useToast'
import { kstInputToUTC } from '@/utils/date'
import { voucherMinPriceError } from '@/shared/constants/voucher-categories'
import { getSellerToken, isSellerAuthenticated, redirectToLogin } from '@/lib/seller-auth'
import { SELLER_PROMO_FIELD_ENABLED } from '@/shared/feature-flags'
import SellerLayout from '@/components/SellerLayout'
import KakaoShareButton from '@/components/KakaoShareButton'
import { DashboardPageHeader } from '@/components/dashboard'
import type { KakaoPlace } from '@/components/KakaoMapPicker'
import StoreStep from './seller-meal-voucher/StoreStep'
import StoreChannelRequired from './seller-meal-voucher/StoreChannelRequired'
import VoucherInfoStep from './seller-meal-voucher/VoucherInfoStep'
import SaleSettingsStep from './seller-meal-voucher/SaleSettingsStep'
import BookingModeSection from './seller-meal-voucher/BookingModeSection'
import { attachBooking } from './seller-meal-voucher/booking-submit'
import { isVoucherCategory } from '@/shared/constants/voucher-categories'
import { slotsError, stayStepError } from './seller-meal-voucher/booking-mode'
import { kakaoPlaceUrlFromId } from '@/shared/kakao-place-url'
import {
  emptyVoucherForm, applyStoreContext, lifeSubcatMissing,
  type StoreContext, type VoucherForm,
} from './seller-meal-voucher/voucher-form'
import { copyText } from '@/lib/copy-text'
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) } // 움직임 CSS 를 이 부품이 불러올 때 한 번 꽂는다 — 공유 모듈로 빼면 묶음기가 화면마다 청크를 하나 더 만든다(2026-11-02 실측)
injectMotionCss('ur-m-rise', `@keyframes ur-rise { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }.ur-rise { animation: ur-rise .35s cubic-bezier(.16,1,.3,1) both; }@media (prefers-reduced-motion: reduce){.ur-rise{animation:none!important}}`)
injectMotionCss('ur-m-popin', `@keyframes ur-popin { 0% { opacity: 0; transform: scale(.5); } 70% { opacity: 1; transform: scale(1.1); } 100% { opacity: 1; transform: none; } }.ur-popin { animation: ur-popin .4s cubic-bezier(.3,1.3,.5,1) both; }@media (prefers-reduced-motion: reduce){.ur-popin{animation:none!important}}`)
injectMotionCss('ur-m-step', `@keyframes ur-step-fwd { from { opacity: 0; transform: translateX(24px); } to { opacity: 1; transform: none; } }@keyframes ur-step-back { from { opacity: 0; transform: translateX(-24px); } to { opacity: 1; transform: none; } }.ur-step-fwd { animation: ur-step-fwd .3s cubic-bezier(.2,1,.3,1) backwards; }.ur-step-back { animation: ur-step-back .3s cubic-bezier(.2,1,.3,1) backwards; }@media (prefers-reduced-motion: reduce){.ur-step-fwd,.ur-step-back{animation:none!important}}`)

/** ✂️ 매장 단계를 건너뛰어도 되는가 — 등록 완료 · 운영 방식 선택 완료 · 매장 이름이 **모두** 확인됐을 때만. */
export function shouldSkipStoreStep(storeReady: boolean | null, channelSet: boolean | null, storeNamed: boolean): boolean {
  return storeReady === true && channelSet === true && storeNamed
}

export default function SellerMealVoucherNewPage({ embedded = false, onClose, onCreated }: {
  /** 🪟 마이 안 시트에서 열렸는가 — 껍데기를 벗고, 라우팅 대신 콜백으로 끝낸다. */
  embedded?: boolean
  /** 취소·닫기 (시트를 닫는다) */
  onClose?: () => void
  /** 등록이 끝났다 — 호출부가 목록을 새로 고친다 */
  onCreated?: (id: number | null) => void
} = {}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  // 🏨 2026-11-03 ?category=stay_voucher — 옛 숙소 등록 주소(`/seller/stays/new`)가 여기로 온다(같은 위저드, 숙박으로 시작).
  const [form, setForm] = useState<VoucherForm>(() => { const f = emptyVoucherForm(); const c = searchParams.get('category'); return c && isVoucherCategory(c) ? { ...f, category: c as VoucherForm['category'] } : f })
  // 🎁 2026-10-31 인플루언서 무상 체험 제공 — 등록 직후 같은 이용권에 저장(`PUT /api/seller/seeding/offers/:id`).
  const [seeding, setSeeding] = useState<SeedingOffer>(DEFAULT_OFFER)
  const [step, setStep] = useState(0)
  const stepDir = useRef(1) // 🎬 지난 단계보다 앞인가 뒤인가 — 칸이 들어오는 방향
  const prevStep = useRef(0)
  if (prevStep.current !== step) { stepDir.current = step > prevStep.current ? 1 : -1; prevStep.current = step }
  const [submitting, setSubmitting] = useState(false)
  const [done, setDone] = useState(false)
  const [createdId, setCreatedId] = useState<number | null>(null)
  const [placeSelected, setPlaceSelected] = useState(false)
  const [suggestedImages, setSuggestedImages] = useState<string[]>([])
  const [loadingImages, setLoadingImages] = useState(false)
  // 임시저장 복원 배너 — 결정 전에는 자동저장을 멈춰 기존 드래프트를 덮어쓰지 않는다.
  const skipContextPrefill = useRef(false)
  // 🚪 2026-08-24 (대표): 매장 등록이 무조건 선행 — 서버 판정(store_ready). false 면 1단계에서
  //   등록을 완료해야 다음 단계로 넘어갈 수 있다. null(판정 중/실패)은 막지 않는다(fail-open).
  const [storeReady, setStoreReady] = useState<boolean | null>(null)
  // 🏪 2026-09-07 결재 Q3-3: 채널(직접/중개) 미지정 좌석은 1단계에서 **고르고** 넘어간다(서버 set-once).
  //   null(판정 중/실패)은 막지 않는다(fail-open — storeReady 와 같은 규칙). 새 매장은 등록 문에서 이미 골랐다.
  const [channelSet, setChannelSet] = useState<boolean | null>(null)

  // 🧭 재발행 복사: ?copyFrom=<productId> 면 본인 소유 공구를 불러와 프리필(날짜는 리셋).
  useEffect(() => {
    const copyFrom = Number(searchParams.get('copyFrom'))
    if (!Number.isFinite(copyFrom) || copyFrom <= 0) return
    skipContextPrefill.current = true
    const token = getSellerToken()
    api.get(`/api/seller/products/${copyFrom}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then((r) => {
        if (!r.data?.success || !r.data.data) return
        const src = r.data.data as Record<string, unknown>
        const str = (v: unknown) => (typeof v === 'string' ? v : '')
        const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)
        setForm((f) => ({
          ...f,
          name: str(src.name) || f.name,
          description: str(src.description),
          price: num(src.price) || f.price,
          original_price: num(src.original_price),
          image_url: str(src.image_url),
          images: (() => {
            // 이전 공구 복사 — 사진도 함께. 문자열(JSON)/배열 둘 다 온다.
            const raw = src.images
            const arr = typeof raw === 'string' ? (() => { try { return JSON.parse(raw) } catch { return [] } })() : raw
            const list = Array.isArray(arr) ? arr.filter((u): u is string => typeof u === 'string' && !!u) : []
            return list.length ? list : (str(src.image_url) ? [str(src.image_url)] : [])
          })(),
          category: (str(src.category) || f.category) as VoucherForm['category'],
          life_subcat: str(src.life_subcat),
          restaurant_name: str(src.restaurant_name),
          restaurant_address: str(src.restaurant_address),
          restaurant_phone: str(src.restaurant_phone),
          restaurant_lat: src.restaurant_lat != null ? String(src.restaurant_lat) : '',
          restaurant_lng: src.restaurant_lng != null ? String(src.restaurant_lng) : '',
          voucher_terms: str(src.voucher_terms),
          stock: num(src.stock) || f.stock,
          // 만료(voucher_expiry)는 기본값 유지 — 값을 물려받지 않으므로 utcToKstInput 이 필요 없다.
          //   (마감은 2026-09-04 에 개념째 없어졌다 — 물려받을 값 자체가 없다.)
        }))
        toast.success(t('seller.groupBuy.copyLoaded', { defaultValue: '이전 공구 내용을 불러왔어요 — 날짜만 확인하고 발행하세요!' }))
      })
      .catch(() => toast.error(t('seller.groupBuy.copyFailed', { defaultValue: '이전 공구를 불러오지 못했어요' })))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 🗑️ 2026-10-06 (대표 "임시저장된 작성 내용이 있어요 이거 그냥 없애줘. 불편하네"): 임시저장 기능 전체 제거 —
  //   복원 배너 · 로컬/서버 자동저장 · 임시저장 버튼. 버튼만 남기면 저장은 되는데 **불러올 길이 없는**
  //   고장 난 기능이 된다. 이미 저장돼 있던 드래프트는 읽는 곳이 없으니 무해하게 남는다.

  // 🏪 등록 매장 자동 상속 — 매장 필드가 비어 있을 때만(드래프트/복사를 덮지 않는다).
  //   + store_ready(매장 등록 선행 게이트 판정)도 같은 응답에서 읽는다.
  useEffect(() => {
    let alive = true
    // ✂️ 2026-12-21 대표 *"필요없는 과정은 빼는"* — 매장이 이미 정해져 있으면(등록 완료 · 운영 방식 선택 완료 · 매장 이름 있음)
    //   '매장' 단계를 건너뛰고 '이용권' 부터 연다. 셋 중 하나라도 모르면 종전처럼 매장 단계에서 시작한다.
    let ready: boolean | null = null, channel: boolean | null = null, named = false
    const ctxReq = api.get('/api/seller/stores/context')
      .then(r => {
        if (!alive || !r.data?.success || !r.data.data) return
        if (typeof r.data.data.store_ready === 'boolean') { ready = r.data.data.store_ready; setStoreReady(r.data.data.store_ready) }
        const s = r.data.data.store as StoreContext | undefined
        named = !!s?.name
        if (skipContextPrefill.current) return
        if (!s?.name) return
        setForm(f => (f.restaurant_name ? f : applyStoreContext(f, s)))
      })
      .catch(() => { /* 프리필 실패는 조용히 — 지도 검색이 언제나 대안 */ })
    const feeReq = api.get('/api/seller/fee-context')
      .then(r => { if (alive && r.data?.success && typeof r.data.data?.channel_set === 'boolean') { channel = r.data.data.channel_set; setChannelSet(r.data.data.channel_set) } })
      .catch(() => { /* 판정 실패는 막지 않는다 */ })
    void Promise.all([ctxReq, feeReq]).then(() => {
      if (alive && shouldSkipStoreStep(ready, channel, named)) setStep(s => (s === 0 ? 1 : s))
    })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 🪟 시트 안에서는 튕기지 않는다 — 마이가 좌석을 확인하고 열었고, 튕기면 작성 중인 내용이 날아간다.
  if (!isSellerAuthenticated()) { if (!embedded) { redirectToLogin(navigate); return null } }

  const token = getSellerToken()
  const headers = { Authorization: `Bearer ${token}` }
  const KAKAO_JS_KEY = import.meta.env?.VITE_KAKAO_JAVASCRIPT_KEY || ''
  // 🖼️ 2026-09-03: 사진 목록(`images`)이 배열이라 값 타입을 넓혔다.
  const update = (key: string, value: unknown) => setForm(f => ({ ...f, [key]: value })) // 🗓️ 예약 방식(객실·시간표 배열)까지 받는다

  function searchImages(query: string) {
    setLoadingImages(true)
    api.get(`/api/naver/image/search?query=${encodeURIComponent(query)}&display=9`)
      .then(res => {
        if (res.data.success && res.data.data?.items) {
          setSuggestedImages(res.data.data.items.map((img: { link?: string }) => (img.link || '').replace(/^http:\/\//, 'https://')).filter(Boolean))
        }
      })
      .catch(() => { /* 추천 실패는 치명적이지 않다 — 직접 업로드/검색이 남는다 */ })
      .finally(() => setLoadingImages(false))
  }

  /**
   * 📍 2026-09-21 시안 ② — 지도 핀을 끌어 **위치만** 고친다.
   *
   * `selectPlace` 와 갈라 둔 이유: 저쪽은 "다른 매장을 골랐다" 라서 이름·전화·place id 까지 갈아엎는다.
   * 핀 이동은 "같은 매장의 위치를 더 정확히" 이므로 주소·좌표 둘만 건드린다 —
   * 합쳐 놨다면 핀을 조금 끌었다고 방금 채운 전화번호가 지워졌을 것이다.
   *
   * 주소를 못 되찾은 경우(역지오코딩 실패)에는 **좌표만** 반영하고 주소는 손대지 않는다.
   * 빈 문자열로 덮으면 이미 맞게 들어가 있던 주소가 사라진다.
   */
  function movePin(loc: PinLocation) {
    setForm(f => ({ ...f, ...applyPinMove(f, loc) }))
    setPlaceSelected(true)
  }

  function selectPlace(place: KakaoPlace) {
    setForm(f => ({
      ...f,
      restaurant_name: place.place_name || f.restaurant_name,
      restaurant_address: place.road_address_name || place.address_name || '',
      restaurant_phone: place.phone || '',
      restaurant_lat: place.y || '',
      restaurant_lng: place.x || '',
      kakao_place_url: kakaoPlaceUrlFromId(place.id) ?? f.kakao_place_url,
    }))
    setPlaceSelected(true)
    toast.success(t('seller.mealVoucher.placeAutoFilled', { name: place.place_name }))
    // 네이버 이미지 검색으로 매장 사진 추천 — place_name 이 가장 specific, 동(洞) 1개만 보조.
    if (place.place_name) {
      const fullAddr = place.road_address_name || place.address_name || ''
      const dongMatch = fullAddr.match(/[가-힣]+(동|읍|면|로|길)\s*\d*/)
      const dong = dongMatch ? dongMatch[0].replace(/\s*\d+/, '') : ''
      searchImages(dong ? `${place.place_name} ${dong}` : place.place_name)
    }
  }

  function validateStep(s: number): boolean {
    // 🚪 매장 등록 선행 — 등록 매장이 없으면(서버 판정) 지도에서 찾아 [매장 등록]을 완료해야 진행.
    if (s === 0 && storeReady === false) {
      toast.error(t('seller.mealVoucher.storeFirst', { defaultValue: '매장 등록이 먼저예요 — 지도에서 매장을 찾아 [매장 등록]을 완료해주세요' }))
      return false
    }
    if (s === 0 && !form.restaurant_name.trim()) {
      toast.error(t('seller.mealVoucher.needStore', { defaultValue: '매장을 먼저 선택하거나 입력해주세요' }))
      return false
    }
    // 🏪 채널 미지정 좌석 — 한 번 고르기 전엔 다음 단계로 못 간다(결재 Q3-3 "미지정 폴백 폐지").
    if (s === 0 && channelSet === false) {
      toast.error(t('seller.mealVoucher.channelFirst', { defaultValue: '이 매장을 누가 운영하는지 먼저 골라주세요' }))
      return false
    }
    const stayErr = s === 1 && form.category === 'stay_voucher' ? stayStepError(form) : null // 🏨 객실부터(판매가는 객실에서 나온다)
    if (stayErr) { toast.error(stayErr); return false }
    if (s === 2 && form.category !== 'stay_voucher' && form.booking_mode === 'time') { const e = slotsError(form.time_slots); if (e) { toast.error(e); return false } } // 🗓️ 시간 예약
    if (s === 1 && (!form.name.trim() || !(form.price > 0))) {
      toast.error(t('seller.mealVoucher.requiredFields'))
      return false
    }
    if (s === 1 && form.category !== 'stay_voucher' && !form.description.trim()) { toast.error(t('seller.mealVoucher.contentsRequired', { defaultValue: '무엇이 들어 있는지 적어 주세요. 예: 닭도리탕 2인분, 공깃밥 2개' })); return false } // 🧾 2026-12-22 손님 화면 '상품 구성'
    if (s === 1 && lifeSubcatMissing(form)) { toast.error('어떤 일인지(업종) 골라 주세요'); return false } // 🏠 생활 업종 필수
    const minErr = s === 1 ? voucherMinPriceError(form.category, form.price) : null // 💸 서버와 같은 SSOT
    if (minErr) { toast.error(minErr); return false }
    return true
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!form.name || !form.price || !form.restaurant_name) {
      toast.error(t('seller.mealVoucher.requiredFields'))
      return
    }
    const minErr = voucherMinPriceError(form.category, form.price)
    if (minErr) { toast.error(minErr); return }
    if (lifeSubcatMissing(form)) { toast.error('어떤 일인지(업종) 골라 주세요'); return }
    if (!validateStep(1) || !validateStep(2)) return // 🗓️ 객실·시간표 판정은 단계와 같은 함수
    setSubmitting(true)
    try {
      const payload = {
        name: form.name,
        description: form.description || `${form.restaurant_name} ${t('seller.mealVoucher.voucherSuffix')}`,
        price: form.price,
        original_price: form.original_price || form.price,
        image_url: form.image_url,
        // 🖼️ 2026-09-03: 사진 여러 장. 소비자 카드 캐러셀·상세 갤러리가 `products.images` 를 읽는다.
        //   첫 장은 `image_url` 과 같은 값(대표) — 서버가 그대로 저장한다.
        images: form.images.length ? JSON.stringify(form.images) : null,
        category: form.category,
        life_subcat: form.category === 'home_voucher' ? form.life_subcat : undefined, // 🏠 생활 업종
        product_type: 'featured',
        stock: form.stock,
        restaurant_name: form.restaurant_name,
        restaurant_address: form.restaurant_address,
        restaurant_phone: form.restaurant_phone,
        restaurant_lat: form.restaurant_lat ? parseFloat(form.restaurant_lat) : null,
        restaurant_lng: form.restaurant_lng ? parseFloat(form.restaurant_lng) : null,
        // 🗓️ 미설정('') = 무기한(expires_at NULL) — 2026-08-22 대표 정책.
        voucher_expiry: form.voucher_expiry || null,
        voucher_terms: form.voucher_terms || null,
        // 🎯 목표 인원 입력 제거(2026-08-23) — 즉시판매 단일가 모델이라 항상 0(=바로 판매).
        group_buy_target: 0,
        // 🕐 2026-09-02: 칸은 KST 벽시계, 저장은 UTC — 경계에서 한 번만 바꾼다(SSOT `utils/date`).
        //   종전엔 datetime-local 값을 그대로 보내 서버가 UTC 로 읽어 **마감이 9시간 늦게** 걸렸다.
        group_buy_deadline: kstInputToUTC(form.group_buy_deadline) || null,
        store_verify_pin: form.store_verify_pin || null,
        external_booking_url: form.booking_mode === 'external' && form.category !== 'stay_voucher' ? (form.external_booking_url || null) : null, // 🗓️ 외부 예약을 고른 때만
        // 지역 자동 파싱 — restaurant_address 첫 단어 = region_si.
        region_si: form.region_si || (form.restaurant_address ? form.restaurant_address.split(/\s+/)[0]?.replace(/(특별시|광역시|특별자치시|특별자치도|도)$/, '').slice(0, 4) : null),
        region_gu: form.region_gu || (form.restaurant_address ? form.restaurant_address.split(/\s+/)[1] || null : null),
        max_per_person: Number(form.max_per_person) > 0 ? Math.floor(Number(form.max_per_person)) : 0,
        kakao_place_url: form.kakao_place_url || undefined,
        // 즉시판매 단일가 모델 — 동적 tier 미사용.
        group_buy_tiers: null,
        // 💰 소개비 → referral_commission_rate(0~0.5) + referral_enabled (게이트 OFF 면 미전송).
        ...(SELLER_PROMO_FIELD_ENABLED && Number(form.promo_pct) > 0
          ? { referral_enabled: true, referral_commission_rate: Math.min(0.5, Number(form.promo_pct) / 100) }
          : {}),
      }

      const res = await api.post('/api/seller/products', payload, { headers })
      if (res.data.success) {
        const newId = Number(res.data.data?.id) || null
        setCreatedId(newId)
        // 🗓️ 2026-11-03 예약 방식 — 숙박이면 숙소 정보·객실, 시간 예약이면 시간표를 붙인다(실패해도 상품은 남긴다).
        const attachErr = newId ? await attachBooking(newId, form, headers) : null
        if (attachErr) toast.error(attachErr)
        if (newId && (form.unusable_dates.length || form.unusable_weekdays.length || form.open_dates.length)) { // 🚫📅 사용 불가 날짜·요일 — 실패해도 상품은 남는다(수정 화면에서 다시 고를 수 있다)
          await api.put(`/api/seller/products/${newId}/unusable-dates`, { dates: form.unusable_dates, weekdays: form.unusable_weekdays, open_dates: form.open_dates }, { headers })
            .catch(() => toast.error(t('seller.mealVoucher.unusableDatesSaveFailed', { defaultValue: '사용 불가 날짜는 저장하지 못했어요. 이용권 수정에서 다시 골라 주세요.' })))
        }
        if (newId && seeding.enabled && !isAgencySeatToken(token)) {
          await api.put(`/api/seller/seeding/offers/${newId}`, seeding, { headers })
            .catch(() => toast.error(t('seller.mealVoucher.seedingSaveFailed', { defaultValue: '무상 체험 설정은 저장하지 못했어요. 매장 요청함에서 다시 켜 주세요' })))
        }
        setDone(true)
        toast.success(t('seller.mealVoucher.registered'))
      } else {
        toast.error(res.data.error || t('seller.mealVoucher.registerFailed'))
      }
    } catch (err: unknown) {
      const axiosErr = err as { response?: { data?: { error?: string } } }
      toast.error(axiosErr?.response?.data?.error || t('seller.mealVoucher.registerFailed'))
    } finally {
      setSubmitting(false)
    }
  }

  const steps = [
    t('seller.mealVoucher.stepStore', { defaultValue: '매장' }),
    t('seller.mealVoucher.stepVoucher', { defaultValue: '이용권' }),
    t('seller.mealVoucher.stepSale', { defaultValue: '판매 설정' }),
  ]

  // ✅ 등록 완료 — 다음 행동으로 연결(인플루언서에게 제안).
  if (done) {
    return (
      <SellerLayout title={t('seller.mealVoucher.title')} bare={embedded}>
        <div className="mx-auto max-w-5xl">
          {/* 🎬 2026-11-02 시안 3차: 완료 카드가 올라오고 체크가 톡 박힌다(index.css .ur-rise · .ur-popin). */}
          <div className="ur-rise bg-white rounded-[var(--dash-radius,16px)] border border-gray-200 p-8 text-center mt-8">
            <CheckCircle className="ur-popin w-12 h-12 text-tone-ok mx-auto mb-3" style={{ animationDelay: '150ms' }} />
            <h2 className="text-lg font-bold text-gray-900">{t('seller.mealVoucher.doneTitle', { defaultValue: '이용권이 등록됐어요!' })}</h2>
            {/* 📣 2026-08-23: 첫 판로는 단골 카톡방 — 등록 즉시 공유(커머스 카드: 정가취소선+할인가). */}
            {createdId && (
              <div className="mt-5 space-y-2">
                <KakaoShareButton
                  title={form.name || t('seller.mealVoucher.title')}
                  description={form.restaurant_name ? `${form.restaurant_name} · ${t('seller.mealVoucher.shareDesc', { defaultValue: '유어딜에서 할인가로 만나요' })}` : t('seller.mealVoucher.shareDesc', { defaultValue: '유어딜에서 할인가로 만나요' })}
                  imageUrl={form.image_url && !form.image_url.startsWith('data:') ? form.image_url : undefined}
                  link={`${form.category === 'stay_voucher' ? '/stays' : '/pass'}/${createdId}`}
                  regularPrice={form.original_price > form.price ? form.original_price : undefined}
                  salePrice={form.price || undefined}
                />
                <button
                  onClick={() => {
                    copyText(`https://urdeal.kr${form.category === 'stay_voucher' ? '/stays' : '/pass'}/${createdId}`)
                      .then(() => toast.success(t('seller.mealVoucher.linkCopied', { defaultValue: '링크가 복사됐어요 — 단골 채팅방에 붙여넣어 보세요' })))
                      .catch(() => toast.error(t('common.copyFailed', { defaultValue: '복사에 실패했습니다' })))
                  }}
                  className="w-full py-2.5 rounded-xl border border-gray-200 text-gray-700 text-sm font-bold"
                >
                  {t('seller.mealVoucher.copyLink', { defaultValue: '판매 링크 복사' })}
                </button>
              </div>
            )}
            <div className="flex gap-3 mt-6">
              <button
                onClick={() => { if (embedded) { onCreated?.(createdId); return } navigate('/seller/group-buy') }}
                className="flex-1 py-3 bg-gray-100 text-gray-700 rounded-xl font-bold text-sm"
              >
                {t('seller.mealVoucher.viewMyProducts', { defaultValue: '내 이용권 보기' })}
              </button>
              <button
                onClick={() => { if (embedded) { onCreated?.(createdId); return } navigate('/seller/influencers') }}
                className="ur-btn ur-btn-lg ur-btn-primary flex-[2]"
              >
                {t('seller.mealVoucher.findInfluencers', { defaultValue: '소개해 줄 사람 찾기' })}
              </button>
            </div>
          </div>
        </div>
      </SellerLayout>
    )
  }

  return (
    <SellerLayout title={t('seller.mealVoucher.title')} bare={embedded}>
      <div className="mx-auto max-w-5xl space-y-4">
        {/* ✂️ 시트 안에서는 시트 제목('이용권 등록')이 이미 있다 — 같은 머리글을 두 번 그리지 않는다. */}
        {!embedded && <DashboardPageHeader title={t('seller.mealVoucher.title')} icon={<Utensils className="h-5 w-5" />} />}

        {/* 단계 표시 */}
        <div className="flex items-center gap-2">
          {steps.map((label, i) => (
            <button
              key={label}
              type="button"
              onClick={() => { if (i < step || (validateStep(0) && (i < 2 || validateStep(1)))) setStep(i) }}
              className={`flex-1 py-2 rounded-lg text-xs font-bold transition-colors ${
                i === step ? 'bg-brand-tint text-brand-text' : i < step ? 'bg-brand-tint text-brand-text' : 'bg-gray-100 text-gray-400'
              }`}
            >
              {i + 1}. {label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} onKeyDown={noEnterSubmit} className="space-y-4">
          <div key={step} className={`space-y-4 ${stepDir.current < 0 ? 'ur-step-back' : 'ur-step-fwd'}`}>
          {step === 0 && (
            <StoreStep
              form={form}
              update={update}
              onApplyContext={(ctx) => setForm(f => applyStoreContext({ ...f, restaurant_name: '', restaurant_address: '', restaurant_phone: '', restaurant_lat: '', restaurant_lng: '', kakao_place_url: '', store_verify_pin: '' }, ctx))}
              onPlaceSelect={selectPlace}
              onPinMove={movePin}
              placeSelected={placeSelected}
              kakaoJsKey={KAKAO_JS_KEY}
              storeRequired={storeReady === false}
              onStoreReady={() => setStoreReady(true)}
            />
          )}
          {step === 0 && channelSet === false && (
            <StoreChannelRequired onDone={() => setChannelSet(true)} />
          )}
          {step === 1 && form.restaurant_name && (
            <div className="flex items-center justify-between gap-3 px-1">
              <span className="truncate text-sm font-medium text-gray-700">{form.restaurant_name}</span>
              <button type="button" onClick={() => setStep(0)} className="shrink-0 text-sm font-medium text-brand-text">{t('seller.mealVoucher.changeStore', { defaultValue: '매장 바꾸기' })}</button>
            </div>
          )}
          {step === 1 && (
            <VoucherInfoStep
              form={form}
              update={update}
              setCategory={(c) => setForm(f => ({ ...f, category: c }))}
              suggestedImages={suggestedImages}
              loadingImages={loadingImages}
              onSearchImages={searchImages}
            />
          )}
          {step === 2 && (
            <SaleSettingsStep form={form} update={update} />
          )}
          {step === 2 && form.category !== 'stay_voucher' && <BookingModeSection form={form} update={update} />}
          {/* 🤝 2026-12-07 무상 체험은 매장이 비용을 대는 결정이라 에이전시 좌석엔 서버가 닫혀 있다(`agency-product-scope`) — 칸도 안 보인다.
              (보이면 켜고 등록해도 저장이 403 이라 "저장하지 못했어요" 만 뜬다 — 사용 불가 날짜가 그 모양으로 신고됐다.) */}
          {step === 2 && !isAgencySeatToken(token) && <SeedingOfferFields value={seeding} onChange={setSeeding} />}
          </div>

          {/* 하단 내비게이션 — 이전/임시저장/다음(또는 등록) */}
          <div className="flex gap-3">
            {step > 0 ? (
              <button
                type="button"
                onClick={() => setStep(s => Math.max(0, s - 1))}
                className="flex-1 py-3 bg-gray-100 text-gray-700 rounded-xl font-bold text-sm flex items-center justify-center gap-1"
              >
                <ChevronLeft className="w-4 h-4" /> {t('common.prev', { defaultValue: '이전' })}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => { if (embedded) { onClose?.(); return } navigate('/seller/group-buy') }}
                className="flex-1 py-3 bg-gray-100 text-gray-700 rounded-xl font-bold text-sm"
              >
                {t('common.cancel')}
              </button>
            )}
            {step < 2 ? (
              /* 🩸 2026-12-24 두 버튼의 key 를 지우지 말 것 — 없으면 React 가 같은 버튼을 다시 써서, '다음' 을 누른 그 클릭이
                 갓 바뀐 '등록' 버튼의 제출까지 일으킨다(3단계를 못 보고 바로 등록되던 라이브 사고). */
              <button
                key="next"
                type="button"
                onClick={() => { if (validateStep(step)) setStep(s => Math.min(2, s + 1)) }}
                className="ur-btn ur-btn-lg ur-btn-primary flex-[2]"
              >
                {t('common.next', { defaultValue: '다음' })} <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                key="submit"
                type="submit"
                disabled={submitting}
                className="ur-btn ur-btn-lg ur-btn-primary flex-[2]"
              >
                {submitting ? t('seller.registering') : t('seller.mealVoucher.registerSubmit')}
              </button>
            )}
          </div>
        </form>
      </div>
    </SellerLayout>
  )
}
