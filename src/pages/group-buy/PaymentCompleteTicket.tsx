/**
 * 🎫 이용권 결제 완료 — 티켓 한 장 (2026-09-02, 대표 시안: 코레일톡 "결제가 완료되었어요")
 *
 * ■ 왜 생겼나
 *   이용권 결제는 승인 확인 뒤 **1.5초 만에 지갑으로 자동 이동**했다. 사용자는 "완료되었어요"를 본 적이 없다.
 *   시안이 정확히 그 자리다: 제목 한 줄 → 티켓(밴드 + 본문 + outline 버튼) → 안내 3줄 → 크로스셀 → 서비스 줄.
 *
 * ■ 시안 → 우리 매핑 (docs/design/ticket-completion-reference-2026-09.md §3)
 *   밴드 `2026.09.21 (월)` · `19일 전`  →  `사용 기한까지` · `D-N`
 *   `기차 승차권 · 1매`                →  `{카테고리} 이용권 · N매`
 *   `동탄 16:09 → 부산 18:31`          →  매장명 + 상품명 + **가격 한 숫자**(시간 개념이 없으니 가격이 주인공)
 *   `승차권 확인`                       →  `이용권 확인` → /my-vouchers
 *   `오는 열차도 찾아볼까요?`           →  같은 매장 다른 이용권(SameStoreDeals — 상세 otherDeals 와 같은 데이터)
 *   `이용가능한 서비스`                 →  식사·미용·숙소·교환권·레저 타일(채색 flat 아이콘, category-icons)
 *
 * ■ 지키는 것
 *   체크 원 0 · 그라디언트 0 · 색깔 정보상자 0 · 카드 테두리 0(화이트만 shadow-lift). 로즈/블루는 밴드·outline 글자·강조 단어 셋에만.
 */
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronRight, X } from 'lucide-react'
import api from '@/lib/api'
import { useMyVouchers } from '@/hooks/queries'
import { formatNumber } from '@/utils/format'
import { useTranslation } from '@/lib/i18n-lite'
import { safeDate } from '@/utils/safe-date'
import { getVoucherShortLabel } from '@/shared/constants/voucher-categories'
import { TicketCard, TicketRow, TicketOutlineButton, TicketNotes } from '@/components/ticket/TicketCard'
import './payment-complete-motion.css'

const CallBookingBlock = lazy(() => import('@/pages/my-vouchers/CallBookingBlock'))

type ProductLite = {
  id: number
  name: string
  restaurant_name?: string | null
  restaurant_address?: string | null
  category?: string | null
  price?: number | null
  current_price?: number | null
  original_price?: number | null
  current_discount_pct?: number | null
  seller_id?: number | null
}

/** 밴드 왼쪽 문구 "2026.09.21 (월)까지". 기한 없으면 "사용 기한 없음"(2026-08-22 대표: 미설정 = 무기한). KST 규약은 utils/date SSOT. */
export function bandLeft(expiresRaw: string | null | undefined): string {
  const d = safeDate(expiresRaw)
  if (!d) return '사용 기한 없음'
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' })
      .formatToParts(d).map((x) => [x.type, x.value]),
  )
  return `${parts.year}.${parts.month}.${parts.day} (${String(parts.weekday).replace('요일', '')})까지`
}

/**
 * 🎬 2026-11-02 티켓 발급 움직임(대표 확정 — 모션 시안 1번 수정판). 약 1.4초 한 번 돌고 끝난다.
 *   - `playing` 동안만 `.ur-pc-play` 가 붙는다(payment-complete-motion.css). 끝나면 떼어 완성 화면이 남는다.
 *   - 화면을 누르면 즉시 끝난다 — 매장 앞에서 바로 이용권을 열어야 하는 손님을 기다리게 하지 않는다.
 *   - 금액은 0 → 결제액으로 올라간다(0.55초 시작 · 0.45초). 끝나거나 건너뛰면 항상 실제 값이다.
 *   - 휴대폰의 '동작 줄이기' 가 켜져 있으면 처음부터 움직이지 않는다.
 */
const MOTION_TOTAL_MS = 1500
const COUNT_AT_MS = 550
const COUNT_DUR_MS = 450

function prefersReducedMotion(): boolean {
  try { return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false }
}

export function useTicketMotion(amount: number) {
  const [playing, setPlaying] = useState(() => !prefersReducedMotion())
  const [count, setCount] = useState(0)
  const raf = useRef(0)
  useEffect(() => {
    if (!playing) return
    // 📳 20차 ⑧ — 결제 완료는 조금 길게(0.04초). 브라우저가 '아직 화면을 누른 적 없는 새 페이지' 라며 막으면 조용히 넘어간다.
    try { navigator.vibrate?.(40) } catch { /* 진동 없음 */ }
    const start = window.setTimeout(() => {
      const t0 = performance.now()
      const step = (now: number) => {
        const p = Math.min(1, (now - t0) / COUNT_DUR_MS)
        setCount(1 - Math.pow(1 - p, 3))
        if (p < 1) raf.current = requestAnimationFrame(step)
      }
      raf.current = requestAnimationFrame(step)
    }, COUNT_AT_MS)
    const end = window.setTimeout(() => setPlaying(false), MOTION_TOTAL_MS)
    return () => { window.clearTimeout(start); window.clearTimeout(end); cancelAnimationFrame(raf.current) }
  }, [playing])
  return {
    playing,
    shownAmount: playing ? Math.round(amount * count) : amount,
    skip: () => setPlaying(false),
  }
}

export default function PaymentCompleteTicket({ productId, qty, amount, dealUsed = 0, stay }: {
  productId: number; qty: number; amount: number
  /**
   * 🏨 2026-11-04 숙소 결제 완료도 같은 티켓·같은 움직임(대표 *"모션그래픽들 … 숙소 이용권에도 다 적용"*).
   *   상품 정가·할인율은 숙소엔 맞지 않아(가격은 객실·날짜별) 안 그리고, 안내·버튼만 숙소 말로 바꾼다.
   */
  stay?: { rooms: number }
  /**
   * 🧾 2026-10-06: 이 결제에서 딜로 낸 금액. `amount` 는 **상품 총액**이고 카드 청구액이 아니다 —
   *   둘을 섞으면 7,500원짜리 이용권이 완료 화면에선 "100원", 지갑에선 "7,500원"이 된다(대표 신고).
   *   0 이면 줄이 아예 안 뜬다(딜을 안 쓴 사람 화면은 종전과 동일).
   */
  dealUsed?: number
}) {
  const navigate = useNavigate()
  const { t } = useTranslation()
  const [product, setProduct] = useState<ProductLite | null>(null)
  // 방금 발급된 이용권 — 지갑 쿼리는 confirm 직후 invalidate 됐으므로 여기서 다시 읽으면 새 행이 있다.
  const { data: vouchersRaw } = useMyVouchers()
  const issued = useMemo(() => {
    const list = (vouchersRaw ?? []) as Array<{ product_id?: number; status: string; expires_at?: string; created_at?: string; restaurant_name?: string; product_name?: string; code?: string }>
    return list
      .filter((v) => Number(v.product_id) === productId && v.status === 'unused')
      .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))[0] ?? null
  }, [vouchersRaw, productId])

  useEffect(() => {
    let alive = true
    api.get(`/api/group-buy/products/${productId}`)
      .then((r) => { if (alive) setProduct((r.data?.data ?? r.data?.product ?? null) as ProductLite | null) })
      .catch(() => { /* 상품 조회 실패 — 지갑 행과 결제 파라미터만으로 그린다 */ })
    return () => { alive = false }
  }, [productId])

  const expiresAt = safeDate(issued?.expires_at)
  const daysLeft = expiresAt ? Math.max(0, Math.ceil((expiresAt.getTime() - Date.now()) / 86400000)) : null
  const storeName = product?.restaurant_name || issued?.restaurant_name || ''
  const itemName = product?.name || issued?.product_name || t('passBuy.voucher', { defaultValue: '이용권' })
  const unit = qty > 0 ? Math.round(amount / qty) : amount
  const original = stay ? null : (product?.original_price ?? product?.price ?? null)
  const pct = stay ? null : (product?.current_discount_pct ?? (original && original > unit ? Math.round((1 - unit / original) * 100) : null))
  const kindLabel = stay ? '숙소 이용권' : getVoucherShortLabel(product?.category)
  const motion = useTicketMotion(amount)

  return (
    <div
      className={`min-h-[100dvh] bg-warm text-gray-900 dark:text-white ${motion.playing ? 'ur-pc-play' : ''}`}
      onPointerDown={motion.playing ? motion.skip : undefined}
    >
      <div className="ur-content-narrow px-5 lg:px-8 pt-3 pb-10">
        <div className="flex justify-end">
          <button type="button" onClick={() => navigate('/')} aria-label={t('passBuy.close', { defaultValue: '닫기' })} className="w-10 h-10 -mr-2 flex items-center justify-center text-gray-700 dark:text-gray-200 active:opacity-60">
            <X className="w-6 h-6" strokeWidth={1.6} />
          </button>
        </div>
        <h1 className="ur-pc-title text-center text-[20px] font-semibold tracking-[-0.02em] mt-3 mb-8">{t('passBuy.completeTitle', { defaultValue: '결제가 완료되었어요' })}</h1>

        <TicketCard className="ur-pc-ticket" bandLeft={expiresAt ? bandLeft(issued?.expires_at) : t('passBuy.noExpiry', { defaultValue: '사용 기한 없음' })} bandRight={daysLeft !== null ? (daysLeft === 0 ? 'D-DAY' : `D-${daysLeft}`) : undefined}>
          <div className="ur-pc-body">
          <TicketRow left={`${kindLabel}`} right={stay ? `${stay.rooms}객실` : t('passBuy.sheets', { defaultValue: '{{n}}매', n: qty })} />
          <div className="px-4 pt-4 pb-4">
            {storeName && <p className="ur-pc-step ur-pc-step-1 text-[13px] text-gray-500 dark:text-gray-400">{storeName}</p>}
            <p className="ur-pc-step ur-pc-step-2 text-[16px] font-semibold tracking-[-0.01em] mt-1">{itemName}</p>
            <div className="ur-pc-step ur-pc-step-3 flex items-baseline gap-2 mt-3 mb-5 tabular-nums">
              {pct !== null && pct > 0 && <span className="text-[16px] font-bold text-brand-text">{pct}%</span>}
              <span className="text-[28px] font-bold tracking-[-0.03em] leading-none">{t('passBuy.won', { defaultValue: '{{amount}}원', amount: formatNumber(motion.shownAmount) })}</span>
              {original !== null && original * qty > amount && <span className="text-[13px] text-gray-400 dark:text-gray-500 line-through">{t('passBuy.won', { defaultValue: '{{amount}}원', amount: formatNumber(original * qty) })}</span>}
            </div>
            {dealUsed > 0 && (
              <p className="-mt-2.5 mb-5 text-[13px] text-gray-500 dark:text-gray-400 tabular-nums">
                {t('passBuy.dealUsed', { defaultValue: '딜 {{amount}}', amount: formatNumber(Math.min(dealUsed, amount)) })}
                {amount > dealUsed && <> · {t('passBuy.cardPaid', { defaultValue: '카드 {{amount}}원', amount: formatNumber(amount - dealUsed) })}</>}
              </p>
            )}
            <div className="ur-pc-step ur-pc-step-4">
              {stay
                ? <TicketOutlineButton onClick={() => navigate('/my-stays')}>체크인 QR 보기</TicketOutlineButton>
                // 🪙 2026-12-21 (대표 "화면 전체 더 쉽게" 2번): 방금 산 이용권을 알면 지갑에서 그 장의 QR 을 바로 연다(지갑 → 줄 누르기 두 단계 생략).
                //   발급 행을 아직 못 읽었으면 종전대로 지갑 목록. 결제·발급 로직 무접촉 — 이동 주소만.
                : <TicketOutlineButton onClick={() => navigate(issued?.code ? `/my-vouchers?qr=${encodeURIComponent(issued.code)}` : '/my-vouchers')}>{issued?.code ? t('passBuy.viewQr', { defaultValue: 'QR 바로 보기' }) : t('passBuy.viewVouchers', { defaultValue: '이용권 확인' })}</TicketOutlineButton>}
            </div>
          </div>
          </div>
        </TicketCard>

        {/* 📞 2026-11-23 전화 예약형 이용권이면 바로 여기서 매장에 전화한다(아니면 아무것도 안 그린다 — 늦게 받는다). */}
        {!stay && issued?.code && <Suspense fallback={null}><CallBookingBlock code={issued.code} className="ur-pc-notes mt-5" /></Suspense>}
        <div className="ur-pc-notes mt-5 mb-8">
          <TicketNotes items={stay ? [
            '체크인할 때 숙소에 QR 을 보여 주세요. 무인 숙소거나 휴대폰이 없으면 숙소가 예약자 이름으로 체크인해요.',
            '예약 취소는 내 숙소 예약에서 해요. 날짜에 따라 환불 금액이 달라요.',
          ] : [
            t('passBuy.noteUseQr', { defaultValue: '매장에서 QR 또는 코드로 사용해요.' }),
            t('passBuy.noteAutoRefund', { defaultValue: '사용하지 않으면 기한이 지난 뒤 100% 자동 환불돼요.' }),
            t('passBuy.noteStoreRefund', { defaultValue: '매장 사정으로 사용이 어려우면 즉시 환불해 드려요.' }),
          ]} />
        </div>

        {/* 🧾 2026-10-06 대표 확정 **A안(영수증 정리형)** — `docs/design/payment-complete-screen-2026-10.md`.
            ① 종전 크로스셀 **카드**(제목 + 다른 이용권 목록 + 찾아보기 버튼)를 **한 줄 링크**로.
            ② '이런 서비스도 있어요' 다섯 타일 줄을 **뺐다** — 방금 산 사람에게 다른 서비스를 권하는 자리가 아니다
               (그 줄은 홈·이용권 탭이 맡는다). 완료 화면이 할 일은 "샀다"와 "어디서 보나" 둘이다. */}
        {/* 🏨 숙소는 매장 페이지가 아니라 숙소 목록으로(숙소 대부분은 매장 연결이 없다) — 아래 이용권 줄은 숨긴다. */}
        {stay && (
          <button type="button" onClick={() => navigate('/stays')} className="w-full flex items-center justify-between gap-2 px-1 py-4 border-t border-rule text-left active:opacity-70">
            <span className="text-[15px] font-bold">다른 숙소 보기</span>
            <ChevronRight className="w-4 h-4 shrink-0 text-gray-400 dark:text-gray-500" aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          onClick={() => navigate(product?.seller_id ? `/s/${product.seller_id}` : '/')}
          className={`w-full flex items-center justify-between gap-2 px-1 py-4 border-t border-rule text-left active:opacity-70 ${stay ? 'hidden' : ''}`}
        >
          <span className="text-[15px] font-bold">{storeName ? t('passBuy.moreFromStore', { defaultValue: '{{store}} 다른 이용권 보기', store: storeName }) : t('passBuy.moreVouchers', { defaultValue: '다른 이용권 보기' })}</span>
          <ChevronRight className="w-4 h-4 shrink-0 text-gray-400 dark:text-gray-500" aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}