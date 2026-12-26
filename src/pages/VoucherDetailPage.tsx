import { DEAL_SHORT_MESSAGE } from '@/shared/deal-earn-hint'
import { useEffect, useRef, useState } from 'react'
import { voucherDetailTitle } from '@/shared/seo/detail-title'
import { InfoIcon } from '@/components/icons/urdeal-icons'
import { DEFAULT_QTY_CAP } from '@/shared/purchase-cap-default'
import { useParams, useNavigate, Navigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Link as LinkIcon } from 'lucide-react'
import api from '@/lib/api'
import { queryKeys } from '@/hooks/queries/queryKeys'
import { storeAffiliateRef, fireAffiliateTrack } from '@/utils/affiliate-track'
import { TOPUP_DISABLED } from '@/shared/feature-flags'
import SEO from '@/components/SEO'
import { cfImage, cfSrcSet, cfImageOnError } from '@/utils/cf-image'
import { toast } from '@/hooks/useToast'
import { PAY_CTA_ALT_CLS, PAY_CTA_CLS, payCtaLabel } from '@/shared/pay-cta'
import { formatNumber } from '@/utils/format'
import { getVoucherShortLabel } from '@/shared/constants/voucher-categories'
import { useInvalidateMyVouchers, useBalance } from '@/hooks/queries'
import { isLoggedInSync } from '@/utils/auth'
import { confirmDialog } from '@/components/ui/confirm-dialog'
import BrandLoader from '@/components/brand/BrandLoader'
// 🚑 2026-07-10 [UNLOCK_LOADING] (로딩 전수조사): 시드를 useEffect(페인트 후)가 아닌 useState 초기값에서
//   동기 소비 — 같은 DETAIL 슬롯을 쓰는 GroupBuyDetailPage(pickSeedDetail)와 동일 패턴으로 정렬.
//   기존엔 SSR/프리페치 데이터가 있어도 첫 프레임에 풀스크린 로더가 떴음(형제 페이지와 비대칭).
import { pickSeedDetail } from './group-buy/seed-detail'
import { getProductFlow, FLOW_CONFIG } from '@/shared/product-flow'
import { priceDisplay } from '@/shared/price-display'
import { useSafeBack } from '@/hooks/useSafeBack'
import { startExchangeCardPay } from './vouchers/exchange-card-pay'
import PayFailNotice, { usePayFail } from '@/components/payments/PayFailNotice'
import { useVoucherPaused } from './vouchers/useVoucherPaused'
import PhoneRegisterModal from './vouchers/PhoneRegisterModal'

/**
 * 🛡️ 2026-05-23: 교환권 전용 detail 페이지.
 *
 * 정책 (사용자 명시):
 *   - / + /browse 의 상품 → Toss 결제 (공구 / 일반 쇼핑)
 *   - /vouchers + /vouchers/:id 의 상품 → 딜 결제 (교환권 전용)
 *
 * 분리 배경:
 *   GroupBuyDetailPage 가 voucher + group-buy 두 분류를 같은 UI 로 렌더 →
 *   교환권에 "참여하기" / 진행률 같은 group-buy UI 노출 사고. 페이지 자체 분리로 영구 차단.
 *
 * UI 책임 (group-buy 와 다름):
 *   - 가격 표시 단위: 딜 (group-buy 는 원)
 *   - 버튼: "딜로 교환하기" (group-buy 는 "참여하기")
 *   - 진행률 / 참여자 수 / 마감 카운트다운 없음 (즉시 교환)
 *   - 사용 기간 + 사용처 안내
 */

interface VoucherProduct {
  id: number
  name: string
  description: string | null
  price: number
  original_price?: number | null
  discount_rate?: number | null
  image_url: string | null
  category: string
  deal_only?: number
  voucher_expiry?: string | null
  restaurant_name?: string | null
  restaurant_address?: string | null
  seller_id?: number
  seller_name?: string | null
  /** 🎯 1인당 최대 구매 수량 (설정 시, 없으면 무제한). */
  max_per_person?: number
  qty_cap?: number  // 🧾 실효 상한 — 서버(`purchase-cap.ts`)가 정한다
  min_review_level?: number
  card_payable?: boolean  // 💳 카드로도 살 수 있는 교환권(서버 판정)
  kt_paused?: boolean  // 🔋 KT 충전 잔액이 모자라 멈춤
}

/**
 * 🧹 2026-06-17 (사용자 반복 요청): 소비자 교환권 화면에서 공급사(KT Alpha) 내부 정책 표기 제거.
 *
 * 배경: KT Alpha 카탈로그 sync 가 과거 description 에 "(KT Alpha B2B 정책)" 괄호를 붙여 저장 →
 *   sync 코드는 commit addbc2b 에서 고쳤지만 **이미 prod DB 에 저장된 description 행은 그대로** 라
 *   같은 상품을 다시 봐도 계속 노출됨. DB 재동기화 없이도 즉시 사라지도록 렌더 시점에서 strip.
 *   (공급사명 노출 방지 — 환불/사용 안내 같은 정상 문구는 보존.)
 */
function stripSupplierPolicy(desc: string): string {
  return desc
    // 괄호 표기: "(KT Alpha B2B 정책)", "(KT Alpha B2B 쿠폰 정책)" 등
    .replace(/\s*\([^)]*KT\s*Alpha[^)]*정책[^)]*\)/gi, '')
    // 괄호 없이 들어온 잔여 표기
    .replace(/\s*KT\s*Alpha\s*B2B\s*(?:쿠폰\s*)?정책/gi, '')
    .split('\n').map(l => l.replace(/[ \t]+$/g, '')).join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * 🎨 2026-06-17 (사용자 — "안내 문구 가시성 떨어짐"): KT Alpha 등 상품 안내(description) 평문 한 덩어리를
 *   구조화 렌더. **데이터(텍스트)는 무변경, 표시만 개선**:
 *     - `[유의사항]` 같은 대괄호-단독 라인 → 섹션 헤더(볼드)
 *     - `- ...` → 불릿 리스트
 *     - 단독 URL → 클릭 가능 링크
 *     - `⚠️` 경고 → amber 강조 / `📅` 등 → 콜아웃
 *   첫 줄이 `[브랜드] 상품명` 타이틀이면 상단 h2 와 중복이라 제거.
 */
function VoucherNotice({ text }: { text: string }) {
  let lines = text.split('\n')
  const firstIdx = lines.findIndex((l) => l.trim())
  if (firstIdx >= 0 && /^\[[^\]]+\]\s*\S/.test(lines[firstIdx].trim())) {
    lines = lines.filter((_, i) => i !== firstIdx)
  }
  return (
    <div className="space-y-2">
      {lines.map((raw, i) => {
        const line = raw.trim()
        if (!line) return <div key={i} className="h-1" />
        const url = line.match(/^(https?:\/\/\S+)$/)?.[1]
        if (url) {
          return (
            <a key={i} href={url} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[12px] font-medium text-gray-900 dark:text-white underline underline-offset-2 break-all">
              <LinkIcon className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden />안내 링크 열기
            </a>
          )
        }
        if (/^\[[^\]]+\]$/.test(line)) {
          return <p key={i} className="text-[12px] font-medium text-gray-900 dark:text-white mt-3 first:mt-0">{line.replace(/^\[|\]$/g, '')}</p>
        }
        if (/^[-•]\s+/.test(line)) {
          return (
            <div key={i} className="flex gap-2 text-[12px] text-gray-600 dark:text-gray-300 leading-relaxed">
              <span className="text-gray-300 dark:text-gray-600 shrink-0">•</span>
              <span className="flex-1">{line.replace(/^[-•]\s+/, '')}</span>
            </div>
          )
        }
        if (/^⚠️/.test(line)) {
          return <p key={i} className="text-[12px] font-medium text-amber-700 dark:text-amber-400 leading-relaxed">{line}</p>
        }
        if (/^(📅|❗|✅|💡|📌)/.test(line)) {
          return <p key={i} className="text-[12px] text-gray-500 dark:text-gray-400 leading-relaxed">{line}</p>
        }
        return <p key={i} className="text-[12px] text-gray-600 dark:text-gray-300 leading-relaxed">{line}</p>
      })}
    </div>
  )
}

export default function VoucherDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const payFailed = usePayFail()
  const goBack = useSafeBack('/vouchers')
  const invalidateVouchers = useInvalidateMyVouchers()
  const qc = useQueryClient()
  // 🎨 2026-06-17 (교환권 상세 리디자인): 보유 딜 + 교환 후 잔액 표시.
  // 🛠️ 2026-06-17 (사용자 신고 — "딜 부족"으로 잘못 뜸): 기본 useBalance() 는 initialData(localStorage,
  //   기본 0)를 staleTime(60s) 동안 fresh 로 간주 → 이 페이지를 직접 진입(잔액 미캐시 브라우저)하면
  //   refetch 없이 0 표시 → '딜 부족' 오표시. 결제 판단 페이지라 PointsChargePage 와 동일하게 fresh
  //   fetch(0s stale + mount 마다 refetch + focus refetch)로 항상 최신 잔액 반영.
  const { data: balance = 0, isFetching: balanceFetching, isError: balanceFailed } = useBalance({ fresh: true })
  // 🚑 2026-07-10 [UNLOCK_LOADING]: 첫 render 에 RQ 캐시(카드 프리페치) > SSR inject 를 동기 시드 —
  //   시드가 있으면 로더 프레임 0 (GroupBuyDetailPage 와 동일). 없으면 기존 로더+fetch fallback.
  const [product, setProduct] = useState<VoucherProduct | null>(() =>
    id
      ? pickSeedDetail<VoucherProduct>(Number(id), {
          rqCached: qc.getQueryData(queryKeys.groupBuyProduct(id)),
          ssrText: typeof document !== 'undefined' ? document.getElementById('__SSR_INITIAL_DETAIL__')?.textContent : null,
        })
      : null,
  )
  const [loading, setLoading] = useState(product == null)
  const [error, setError] = useState('')
  const [exchanging, setExchanging] = useState(false)
  const [quantity, setQuantity] = useState(1)
  const [showPhoneModal, setShowPhoneModal] = useState(false)
  const [phoneInput, setPhoneInput] = useState('')
  const [phoneConsent, setPhoneConsent] = useState(false)
  /** 번호를 저장한 뒤 이어서 할 일(딜 교환 · 카드 결제 중 방금 누른 것). */
  const retryRef = useRef<(() => Promise<void>) | null>(null)

  // 🧭 2026-06-10 (유어샵 적립): 핀 리다이렉트 ?aff= → affiliate_ref 저장 (물리 ?ref= 와 동일 키)
  // 🧭 2026-07-11 (감사 §R2): ?ref=(인플 share_url) fallback — GroupBuyDetailPage 와 정합. aff 우선.
  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search)
      storeAffiliateRef(q.get('aff') || q.get('ref'))
    } catch { /* noop */ }
  }, [])

  useEffect(() => {
    if (!id) return
    let cancelled = false

    // 🛡️ SSR inject(`__SSR_INITIAL_DETAIL__`) 소비는 2026-07-10 부터 useState 초기값(동기, 위 pickSeedDetail)
    //   에서 수행 — 페인트 후 effect 소비(로더 1프레임)를 제거. 여기선 fetchQuery 신선화만.

    // 🗑️ 2026-07-07 (로딩 낭비 감사): raw axios → RQ fetchQuery(staleTime 60s)로 dedupe.
    //   /group-buy/:id 와 같은 key(groupBuyProduct) → 홈 카드 touch-prefetch·GroupBuyDetailPage 의
    //   in-flight/캐시를 그대로 이어받아 SSR seed 위에 얹히던 중복 왕복 제거. (GroupBuyDetailPage 동일 패턴.)
    qc.fetchQuery({
      queryKey: queryKeys.groupBuyProduct(id),
      queryFn: async () => {
        const r = await api.get(`/api/group-buy/products/${id}`)
        if (!r.data?.success) throw new Error(r.data?.error || '교환권을 찾을 수 없습니다')
        return r.data.data as VoucherProduct
      },
      staleTime: 60_000,
    })
      .then(data => { if (!cancelled) setProduct(data) })
      .catch(err => {
        if (cancelled) return
        const msg = err?.response?.data?.error || err?.message || '교환권 로드 실패'
        setError(msg)
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [id, qc])

  // 💳 2026-12-23 (대표 "교환권은 카드로도 살 수 있게 해줘") — 되는 상품에만 서버가 `card_payable` 을 준다. `?card=1` 은 시험 계정용(판정은 서버).
  const [paused, markPaused] = useVoucherPaused(product?.id, product?.kt_paused === true)
  const canPayByCard = !paused && (product?.card_payable === true || (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('card') === '1'))
  async function handleCardPay() {
    if (!product) return
    if (!isLoggedInSync()) {
      localStorage.setItem('loginReturnUrl', `${window.location.pathname}${window.location.search}`)
      navigate('/login')
      return
    }
    setExchanging(true)
    retryRef.current = handleCardPay
    try {
      const r = await startExchangeCardPay({ product, quantity })
      if (r.kind === 'pay') navigate(r.to)
      else if (r.kind === 'phone') setShowPhoneModal(true)
      else toast.error(r.message)
    } finally {
      setExchanging(false)
    }
  }

  async function handleExchange() {
    retryRef.current = handleExchange
    if (!product) return
    const total = product.price * quantity
    // 🧾 2026-11-03 대표 *"굳이 저 곱하기 수식이 필요한가 싶어"* — 수식(1장 × 1,300딜 = 1,300딜)을 걷고 낼 금액만.
    //   2장 이상일 때만 장 수를 붙인다. 확인 버튼은 행동 이름('교환하기')·브랜드 블루 — 빨강은 파괴적 행동 전용이고
    //   아래 주 버튼(파랑)과 같은 행동이 두 색이면 안 된다. 환불 불가 고지는 문장으로 남긴다(⚠️ 이모지는 규칙 ⑥ 위반).
    const ok = await confirmDialog({
      title: product.name,
      message: `${quantity > 1 ? `${quantity}장 · ` : ''}${formatNumber(total)}딜\n\n교환하면 환불할 수 없어요.`,
      confirmText: '교환하기',
    })
    if (!ok) return
    setExchanging(true)
    try {
      const { getPurchaseRef } = await import('@/lib/seller-tracking')
      const ref = getPurchaseRef() || undefined
      // 🛡️ 2026-05-23: idempotency_key — 중복 클릭 / 네트워크 retry 시 중복 차감 영구 차단.
      //   server 가 같은 key 발견하면 기존 voucher 반환 (no double charge).
      const idempotency_key = `voucher_${product.id}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
      const res = await api.post(`/api/group-buy/join/${product.id}`, {
        quantity, payment_method: 'deal', ref, idempotency_key,
      })
      if (res.data?.success) {
        toast.success('교환권 발급 완료')
        fireAffiliateTrack(res.data?.data?.order_id, product.id, product.name) // 큐레이터 적립 (fail-soft)
        invalidateVouchers()
        navigate('/my-gifticons')  // 🎟️ 2026-08-31 지갑 분리 — 교환권은 교환권 보관함으로
      } else {
        toast.error(res.data?.error || '교환 실패')
      }
    } catch (err: unknown) {
      const e = err as { response?: { status?: number; data?: { error?: string; code?: string } } }
      const code = e?.response?.data?.code
      if (code === 'INSUFFICIENT_POINTS') {
        // 🛡️ 2026-07-18 (대표 "충전 자체를 빼자"): 충전 유도 → 적립 안내 (TOPUP_DISABLED)
        if (TOPUP_DISABLED) {
          toast.error(DEAL_SHORT_MESSAGE)
          return
        }
        const charge = await confirmDialog('딜이 부족합니다. 충전 페이지로 이동할까요?')
        if (charge) {
          localStorage.setItem('loginReturnUrl', window.location.pathname)
          navigate('/points/charge')
        }
        return
      }
      if (code === 'VOUCHER_PAUSED') markPaused()
      // 🛡️ 2026-05-24: KT Alpha 상품 phone 미등록 → 즉시 입력 모달.
      if (code === 'PHONE_REQUIRED') {
        setShowPhoneModal(true)
        return
      }
      toast.error(e?.response?.data?.error || '교환 실패')
    } finally {
      setExchanging(false)
    }
  }

  // 🛡️ 2026-05-24: phone 입력 후 자동 retry — 사용자가 모달 닫고 다시 클릭하지 않아도 됨.
  //   개인정보보호법: 수집·이용 동의 필수 (체크박스).
  async function savePhoneAndRetry(phoneInput: string) {
    if (!phoneConsent) {
      toast.error('개인정보 수집·이용 동의 후 진행 가능합니다')
      return
    }
    const clean = phoneInput.replace(/[-\s]/g, '')
    if (!/^01\d{8,9}$/.test(clean)) {
      toast.error('010 으로 시작하는 휴대폰 번호를 입력하세요')
      return
    }
    try {
      const res = await api.patch('/api/auth/profile', { phone: clean })
      if (!res.data?.success) {
        toast.error(res.data?.error || '전화번호 저장 실패')
        return
      }
      toast.success('전화번호 저장 완료')
      setShowPhoneModal(false)
      // 자동 retry
      void retryRef.current?.()
    } catch (err) {
      // 🛡️ React #31 — server 가 { error: { code, message } } 반환 시 string 만 추출.
      const e = err as { response?: { data?: { error?: string | { message?: string } } } }
      const errRaw = e?.response?.data?.error
      const errMsg = typeof errRaw === 'string' ? errRaw
        : (errRaw && typeof errRaw === 'object' && typeof errRaw.message === 'string') ? errRaw.message
        : '전화번호 저장 실패'
      toast.error(errMsg)
    }
  }

  if (loading) {
    // 🎨 2026-07-01 (대표 "로더 전면 통일"): 유어딜 BrandLoader(SSOT)로 통일.
    return <BrandLoader fullScreen />
  }

  if (error || !product) {
    return (
      <div className="min-h-screen bg-white dark:bg-[#11141C] p-4">
        <button onClick={goBack} aria-label="뒤로" className="mb-5"><ArrowLeft className="w-5 h-5 text-gray-900 dark:text-white" /></button>
        <div className="text-center mt-12">
          <p className="text-[15px] text-gray-700 dark:text-gray-200 mb-5">{error || '교환권을 찾을 수 없습니다'}</p>
          <button onClick={() => navigate('/vouchers')} className="px-4 py-2 bg-brand text-white rounded-lg text-[15px] font-bold">교환권 목록으로</button>
        </div>
      </div>
    )
  }

  // 🚦 2026-09-03 (QA 1라운드): 이 화면은 **딜 결제 전용**(파일 상단 docblock)인데 `/vouchers/:id` 는
  //   상품 종류를 안 가리고 아무 id 나 받아 왔다. 그래서 **카드로 사는 숙박 이용권**(2887)이 여기선
  //   "209,000 딜 · 딜로 교환하기 · 환불 불가" 로 떴다 — 결제 수단과 가격 단위가 통째로 틀린 화면이다.
  //   반대 방향은 이미 막혀 있다(`ProductDetailPage` 는 deal_only=1 이면 교환권 뷰로 전환).
  //   판정은 SSOT `getProductFlow` 에 맡긴다 — 여기서 조건을 베끼면 결제와 갈린다.
  //   ⚠️ 목록·사이트맵엔 이 URL 이 없어 도달은 옛 공유 링크·주소 직접 입력 한정이지만,
  //     그 사람에게 보이는 값이 틀린 것 자체가 결함이다.
  const flow = getProductFlow(product)
  if (flow !== 'voucher_deal') {
    return <Navigate to={FLOW_CONFIG[flow].detailPath(product.id)} replace />
  }

  const total = product.price * quantity
  // 🏷️ 2026-08-17 (UX 전수검사 P1): 딜 결제 기프티콘(deal_only=1)은 명칭 SSOT상 **교환권**이다 —
  //   기존엔 getVoucherShortLabel 폴백("이용권")이 떠서 하단 네비의 교환권/이용권 탭 구분과 정면
  //   충돌했다(교환권 상세인데 배지가 "이용권"). 카드 결제 이용권(비-deal)만 기존 라벨 유지.
  const label = product.deal_only === 1 ? '교환권' : getVoucherShortLabel(product.category)
  // 🎨 2026-06-17 (리디자인): 로그인 시에만 잔액 박스 노출. 교환 후 = 보유 − 결제 딜.
  const loggedIn = isLoggedInSync()
  const afterBalance = balance - total
  // 🛠️ 첫 조회 중(캐시값 없는 0)엔 '딜 부족' 오표시 금지 — 실제 잔액 확정 전까지 '…' 표시.
  const balancePending = (balanceFetching || balanceFailed) && balance === 0 // 못 불러온 0 을 '딜 부족' 이라고 하지 않는다
  const dealEnough = loggedIn && !balancePending && afterBalance >= 0
  // 🧹 공급사(KT Alpha) 내부 정책 표기 제거 후 표시 (prod DB 잔존 행도 즉시 정리).
  const cleanDescription = product.description ? stripSupplierPolicy(product.description) : ''
  // 🎨 정가(원) > 교환가(딜=원) 일 때만 할인 표시 (KT Alpha 교환권 등). 데이터 없으면 미표시.
  // 💸 2026-10-14: 할인율 규칙 사본 제거 → SSOT(`max(선언, 계산)`).
  const { showOriginal: hasDiscount, discount: discountPct } = priceDisplay(product)

  return (
    <div className="min-h-[100dvh] bg-white dark:bg-[#11141C] pb-52 lg:pb-40">
      {/* 🔎 2026-07-07 대표 결정 — 교환권 상세는 **noindex**. 2026-10-12 에 D1 으로 재서 그 결정이
          맞다는 것을 확인했고(대표 *"모두 다 진행해줘"*) 숫자를 여기 남긴다. 근거가 없으면 다음
          세션이 "색인 안 되고 있다" 만 보고 뒤집는다 — 그게 이 주석의 이유다.

            활성 교환권        2,260건
            설명 40자 이상     2,260건 (전부 — "본문이 없어서" 가 아니다)
            할인 보유            195건 (8.6%)  ← **2,065건(91%)이 정가**
            상품명 고유        2,203건 (내부 중복은 적다)

          🔑 **91% 가 할인이 없다.** 이 페이지들은 KT-Alpha 가 공급하는 **같은 SKU** 를 파는
          수십 개 사이트와 상품명·설명·사진이 같고, 우리만의 가격조차 없다 ⇒ 구글 눈에는
          *"같은 상품을 정가로 나열한 2,065장"* = thin/duplicate 다. 그걸 색인에 넣으면 얻는 것은
          적고 **사이트 전체 품질 신호**를 건다(현재 색인 대상 359건이 그 피해를 본다).

          🔴 **뒤집으려면 숫자를 먼저 바꿔라** — 할인 보유 비율이 올라가거나 우리만의 설명·재고가
          생기면 그때 다시 잴 일이다. 그리고 그건 **대표 결정**이고 서버(`detail-ssr-meta.ts` 의
          `isVoucher`)와 **함께** 바꿔야 한다(한쪽만이면 신호가 갈린다 — 가드가 양쪽을 고정한다).
          ⚠️ 대조: `/pass/:id`(이용권 310 · 숙소 49)는 **매장·주소·메뉴가 고유**해서 색인 대상이다. */}
      {/* 🏷️ 2026-10-14: 이름에 이미 `교환권` 이 든 ~135건이 `교환권 교환권` 이었다(실측 6/100).
          판정은 서버(`detail-ssr-meta`)와 **같은 함수**다. */}
      <SEO title={voucherDetailTitle(product.name)} description={cleanDescription} url={`/vouchers/${product.id}`} noindex />

      {/* 🛡️ 2026-06-16 (사용자 요청): 상단 '바우처' 타이틀 바 제거. 🎨 2026-06-17 리디자인: 헤더 바 + 뒤로가기. */}
      <div className="sticky top-0 z-40 bg-white/90 dark:bg-[#11141C]/90 backdrop-blur">
        <div className="ur-content-narrow lg:max-w-[1000px] h-14 px-2 flex items-center">
          <button
            onClick={goBack}
            aria-label="뒤로"
            className="w-10 h-10 rounded-full flex items-center justify-center text-gray-900 dark:text-white active:scale-95"
          >
            <ArrowLeft className="w-[22px] h-[22px]" />
          </button>
        </div>
      </div>

      {/* 🖥️ 2026-07-16 (대표 — 상세 PC 2단): lg+ 에서 좌 이미지(sticky) + 우 정보 2단(교환권 상세).
          모바일(<lg)은 기존 720 단일 컬럼 그대로(lg: no-op). */}
      <div className="ur-content-narrow lg:max-w-[1000px] px-5 lg:grid lg:grid-cols-2 lg:gap-8 lg:items-start lg:pt-6">
        {/* 🎨 상품 카드 — 사용자 요청: 사진이 카드를 가득 채움(object-cover, 정사각 풀블리드).
            그라데이션은 로딩 중/투명 이미지 대비 base 로만 유지(채워지면 안 보임). */}
        <div className="relative aspect-square w-full rounded-[28px] overflow-hidden bg-gradient-to-b from-[#F7F8FA] to-[#EFF1F4] dark:from-[#15171C] dark:to-[#0F1115] lg:sticky lg:top-20">
          {product.image_url && (
            // 🛡️ 2026-05-27 (loading P0): cfImage 변환 — 원본 (1MB+) → WebP. LCP 우선 → eager.
            <img
              src={cfImage(product.image_url, { width: 800, format: 'auto' }) || product.image_url}
              srcSet={cfSrcSet(product.image_url, 800) || undefined}
              sizes="(max-width: 640px) 100vw, 720px"
              alt={product.name}
              loading="eager"
              fetchPriority="high"
              decoding="async"
              className="w-full h-full object-cover"
              onError={(e) => cfImageOnError(e.currentTarget, product.image_url)}
            />
          )}
        </div>

        {/* 정보 */}
        <div className="pt-[18px] lg:pt-0">
          <div className="flex items-center">
            <span className="text-[12px] font-medium text-[#171B24] bg-[#d1d5db] rounded-md px-[9px] py-1 whitespace-nowrap">{label}</span>
          </div>
          {/* ♿ 2026-08-01 (모바일 실측): 이 페이지에 **h1 이 하나도 없었다**(h2 로 시작).
              스크린리더 랜드마크가 없고 검색엔진도 문서 주제를 못 잡는다. 상품명이 이 문서의 h1 이다.
              시각적 크기는 그대로 — 태그만 바꾼다. */}
          <h1 className="mt-[7px] text-[20px] font-semibold text-[#171B24] dark:text-white leading-tight tracking-tight">{product.name}</h1>
          {/* 🗺️ 2026-07-02 카카오맵 리뷰 게이미피케이션 — 레벨 전용 배지 (서버 게이트의 UX 안내) */}
          {product.min_review_level && product.min_review_level > 1 ? (
            <span className="inline-flex items-center gap-1 mt-2 px-2 py-1 rounded-full bg-gray-100 dark:bg-[#1A1A1A] text-[12px] font-medium text-gray-700 dark:text-gray-200">동네 리뷰어 Lv.{product.min_review_level} 전용</span>
          ) : null}
          {product.restaurant_name && (
            <div className="mt-1 text-[13px] text-gray-400 dark:text-gray-500">{product.restaurant_name}{product.restaurant_address ? ` · ${product.restaurant_address}` : ''}</div>
          )}
          {/* 🎨 2026-06-17: 시안 의도 복원 — original_price(정가) 있으면 취소선 + 실제 할인율 표시 */}
          <div className="mt-5 flex items-end justify-between gap-3">
            <div className="flex items-baseline gap-1">
              <span className="text-[34px] font-bold text-[#171B24] dark:text-white tracking-tight">{formatNumber(product.price)}</span>
              <span className="text-[16px] font-bold text-[#171B24] dark:text-white">딜</span>
            </div>
            {hasDiscount && (
              <div className="text-right leading-tight">
                <div className="text-[12px] text-gray-400 dark:text-gray-500 line-through">정가 ₩{formatNumber(product.original_price!)}</div>
                <div className="text-[12px] font-medium text-sale">{discountPct}% 할인 교환</div>
              </div>
            )}
          </div>

          <div className="h-px bg-[#EEF0F3] dark:bg-[#1D1F29] my-4" />

          <div className="flex flex-col gap-[11px]">
            <div className="flex justify-between items-start text-[13px]">
              <span className="text-gray-400 dark:text-gray-500">유효기간</span>
              <span className="text-[#3A404C] dark:text-gray-200 font-medium text-right">{product.voucher_expiry || '발급 후 사용 기간 적용'}</span>
            </div>
            <div className="flex justify-between items-start text-[13px]">
              <span className="text-gray-400 dark:text-gray-500">사용처</span>
              <span className="text-[#3A404C] dark:text-gray-200 font-medium text-right">{product.restaurant_name || '전국 가맹 매장'}</span>
            </div>
            <div className="flex justify-between items-start text-[13px]">
              <span className="text-gray-400 dark:text-gray-500">환불</span>
              <span className="text-[#3A404C] dark:text-gray-200 font-medium text-right">환불 불가</span>
            </div>
          </div>

          {/* 사용 안내 */}
          <div className="mt-[14px] flex items-center gap-2 text-gray-400 dark:text-gray-500">
            <InfoIcon className="w-3.5 h-3.5 shrink-0" />
            <span className="text-[12px]">매장에서 바코드 제시 후 사용 가능</span>
          </div>

          {/* 🎨 2026-06-17 (사용자 요청): 상품 상세 내용은 '매장에서 바코드 제시 후 사용 가능' 아래에.
              + 가시성 개선 — 평문 → 구조화 렌더(VoucherNotice). 데이터 무변경, 표시만. */}
          {cleanDescription && (
            <div className="mt-5 pt-5 border-t border-[#EEF0F3] dark:border-[#2C2F35]">
              <p className="text-[12px] font-medium text-gray-400 dark:text-gray-500 mb-2">상품 안내</p>
              <VoucherNotice text={cleanDescription} />
            </div>
          )}
        </div>
      </div>

      {/* 🛡️ 2026-05-23: BottomNav (h-14 + safe-area) 위에 표시. z-[10002] = nav (z-9999) 위. */}
      <div
        className="fixed bottom-14 left-0 right-0 bg-white dark:bg-[#11141C] border-t border-gray-100 dark:border-[#2C2F35] z-[10002] lg:bottom-0"
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
      >
        <div className="ur-content-narrow lg:max-w-[1000px] px-5 pt-3">
          <PayFailNotice {...payFailed} className="mb-3" />
          {/* 🎨 보유 딜 + 교환 후 잔액 (로그인 시). 🔋 멈춘 상품이면 잔액도 수량도 할 일이 아니라 '일시 품절' 만 남긴다. */}
          {loggedIn && !paused && (
            <div className="flex items-center justify-between bg-[#F6F7F9] dark:bg-[#1D1F29] rounded-xl px-4 py-2 mb-3">
              <span className="text-[12px] text-gray-500 dark:text-gray-400">보유 <b className="font-medium text-gray-700 dark:text-gray-200">{balancePending ? '…' : `${formatNumber(balance)}딜`}</b></span>
              <div className="flex items-baseline gap-2">
                <span className="text-[12px] font-medium text-gray-500 dark:text-gray-400">교환 후</span>
                {balancePending ? (
                  <span className="text-[16px] font-semibold text-gray-400 dark:text-gray-500 tracking-tight">…</span>
                ) : afterBalance >= 0 ? (
                  <span className="text-[16px] font-bold text-[#171B24] dark:text-white tracking-tight">{formatNumber(afterBalance)}딜</span>
                ) : (
                  <span className="text-[15px] font-bold text-red-500">딜 부족</span>
                )}
              </div>
            </div>
          )}
          {/* 💳 2026-12-23 (대표 "결제하기 버튼 개선해줘"): 카드로도 살 수 있으면 윗줄은 수량과 합계, 아랫줄은 버튼 둘이고
              **지금 바로 낼 수 있는 쪽**(딜이 충분하면 딜, 아니면 카드)만 파랗다. 종전엔 큰 버튼 두 개가 위아래로 쌓였다. */}
          <div className="flex items-center justify-between gap-3">
            {/* 👆 2026-08-01 (모바일 390px 실측): ± 버튼의 실제 탭 영역이 **16×30 / 13×30** 이었다.
                글자만 있고 크기가 없어서 손가락으로 누르기 어려웠다(WCAG 2.5.8 은 24×24 최소).
                컨테이너 높이 54px·테두리·간격은 그대로 두고 **버튼 자체에 44×44 탭 영역**만 준다. */}
            {!paused && (
            <div className="flex items-center border border-[#E6E9ED] dark:border-[#2C2F35] rounded-xl px-1 h-14 shrink-0">
              {/* 🎯 2026-07-01: 1인당 한도(max_per_person) cap — 미설정 시 10(서버 공통 상한과 별개 UX 가드). */}
              <button onClick={() => setQuantity(q => Math.max(1, q - 1))} disabled={quantity <= 1} aria-label="수량 감소" className="flex h-11 w-11 items-center justify-center text-[20px] font-semibold text-gray-900 dark:text-white disabled:text-gray-300 dark:disabled:text-gray-600">−</button>
              <span className="min-w-[20px] text-center text-[16px] font-semibold text-gray-900 dark:text-white">{quantity}</span>
              <button onClick={() => { const cap = product?.qty_cap && product.qty_cap > 0 ? product.qty_cap : (product?.max_per_person && product.max_per_person > 0 ? product.max_per_person : DEFAULT_QTY_CAP); setQuantity(q => Math.min(cap, q + 1)) }} disabled={quantity >= (product?.qty_cap && product.qty_cap > 0 ? product.qty_cap : (product?.max_per_person && product.max_per_person > 0 ? product.max_per_person : DEFAULT_QTY_CAP))} aria-label="수량 증가" className="flex h-11 w-11 items-center justify-center text-[20px] font-semibold text-gray-900 dark:text-white disabled:text-gray-300 dark:disabled:text-gray-600">+</button>
            </div>
            )}
            {canPayByCard ? (
              <p className="text-[20px] font-bold tabular-nums tracking-[-0.02em] text-gray-900 dark:text-white" aria-live="polite">
                <span className="mr-2 text-[13px] font-normal text-gray-500 dark:text-gray-400">합계</span>{formatNumber(total)}원
              </p>
            ) : (
              // 🔵 2026-11-03 대표 *"1300딜로 교환하기 버튼 색 변경하고 싶고"*: 주 행동은 브랜드 블루 하나(CLAUDE.md 🔵).
              <button onClick={handleExchange} disabled={exchanging || paused} className={`flex-1 ${PAY_CTA_CLS}`}>
                {paused ? '일시 품절' : exchanging ? '교환 중…' : `${formatNumber(total)}딜로 교환하기`}
              </button>
            )}
          </div>
          {canPayByCard && (
            <div className="mt-3 flex gap-2">
              <button onClick={handleExchange} disabled={exchanging} className={`flex-1 ${dealEnough ? PAY_CTA_CLS : PAY_CTA_ALT_CLS}`}>
                {exchanging ? '교환 중…' : '딜로 교환'}
              </button>
              <button type="button" onClick={handleCardPay} disabled={exchanging} className={`flex-1 ${dealEnough ? PAY_CTA_ALT_CLS : PAY_CTA_CLS}`} aria-label={payCtaLabel(total)}>
                카드로 결제
              </button>
            </div>
          )}
        </div>
      </div>

      {showPhoneModal && (
        <PhoneRegisterModal
          phone={phoneInput} setPhone={setPhoneInput} consent={phoneConsent} setConsent={setPhoneConsent}
          onClose={() => setShowPhoneModal(false)} onSave={() => savePhoneAndRetry(phoneInput)}
        />
      )}
    </div>
  )
}
