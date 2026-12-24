/**
 * 🏨 숙소 상세 PC 예약 패널 — B안 (2026-09-02 대표 선택: "B안으로 하는데")
 *
 * 우측 360px 안에서 [날짜/인원 → 객실 목록(수량) → 총액 → 예약] 이 한 카드로 끝난다(호텔 OTA).
 * 종전엔 아사이드가 날짜 상자 하나뿐이라 화면 오른쪽 절반이 비었고, 객실을 고르러 왼쪽 아래로
 * 내려갔다 다시 올라와야 했다. 시안·3안 비교: `docs/design/stay-detail-pc-layout-2026-09.md`.
 *
 * 규칙
 *   - 카드 테두리 0 + `shadow-lift`(🎫 디자인 시스템). 객실 행은 헤어라인(`border-rule`)으로만 나눈다.
 *   - 객실 행은 이름·정원·잔여·가격·수량 스테퍼뿐. 사진·긴 설명은 여기 안 넣는다(넣기 시작하면 패널이 곧 화면을 넘긴다).
 *   - 주 행동은 하나: 담긴 객실이 있을 때 "총액원 예약하기". 없으면 비활성으로 남겨 "무엇을 하면 되는지"를 버튼이 말한다.
 *   - 모바일(<lg)은 이 패널을 안 쓴다 — 페이지의 객실 카드 + 하단바가 종전대로 담당.
 */
import { formatNumber } from '@/utils/format'
import { stayDateText, stayNextOpenText, type StayNextOpenDate } from '@/shared/stay-day-prices'
import { stayCancelPolicyLabel } from '@/shared/stay-cancel-policy'
import { stayAutoCompleteNotice } from '@/shared/stay-auto-complete-notice'
import RollingNumber from '@/components/ui/RollingNumber' // 🎬 2026-11-03 14차 ④ — 객실 수·합계가 바뀌면 숫자가 위아래로 넘어간다
import { PURCHASE_BOX_CLS, PURCHASE_CTA_CLS } from '@/components/deal/BuyBar'

export interface PanelRoom {
  room_id: number
  name: string
  base_guests: number
  max_guests: number
  available: boolean
  available_count: number
  total_price: number
  extra_guest_fee?: number
  nights: number
}

/** 취소 정책 한 줄 — 페이지 본문 '이용 안내'와 같은 문장을 쓴다(두 벌이면 반드시 갈린다). 문구 SSOT: `shared/stay-cancel-policy`. */
export function cancellationLabel(policy?: string | null): string {
  return stayCancelPolicyLabel(policy)
}

export default function StayBookingPanel({
  modeTabs, selector, rooms, roomsLoading, cartQty, setCartQty, guests, nights, cancellation, saleMode, onBook, listPriceOf, raffle, nextOpen, onNextOpen,
}: {
  modeTabs: React.ReactNode
  selector: React.ReactNode
  rooms: PanelRoom[]
  roomsLoading: boolean
  cartQty: Record<number, number>
  setCartQty: React.Dispatch<React.SetStateAction<Record<number, number>>>
  guests: number
  nights: number
  cancellation: string
  /** 🏨 2026-12-02 결제 전 '기간 지나면 이용 완료' 안내의 문장 갈래 */
  saleMode?: 'date' | 'voucher'
  onBook: () => void
  /** 🗓️ 2026-12-24 모두 찼을 때 누르면 그 날로 옮겨 주는 가장 가까운 빈 날. */
  nextOpen?: StayNextOpenDate | null
  onNextOpen?: (checkIn: string) => void
  /** 그 객실 총액의 정가. 모르면 null. */
  listPriceOf?: (room: PanelRoom) => number | null
  /** 🎯 2026-10-27: 추첨 상품(당첨 전)이면 예약 대신 응모 — 폰 하단 바·이용권 상자와 같은 `useFcfsDetail` 값. */
  raffle?: { label: string; caption?: string; disabled: boolean; onApply: () => void } | null
}) {
  const items = rooms.filter((r) => (cartQty[r.room_id] || 0) > 0)
  const totalQty = items.reduce((s, r) => s + (cartQty[r.room_id] || 0), 0)
  const subtotal = items.reduce((s, r) => s + r.total_price * (cartQty[r.room_id] || 0), 0)
  const bump = (r: PanelRoom, d: 1 | -1) => setCartQty((q) => {
    const cur = q[r.room_id] || 0
    const next = d > 0 ? Math.min(Math.min(r.available_count, 10), cur + 1) : Math.max(0, cur - 1)
    return { ...q, [r.room_id]: next }
  })

  return (
    // 🖥️ 2026-10-27: 틀·버튼을 이용권 PC 상자와 같은 숫자로(대표 "통일할 건 통일").
    <div className={`${PURCHASE_BOX_CLS} space-y-3`}>
      {modeTabs}
      {selector}

      <div className="pt-1">
        <p className="text-[13px] font-medium text-gray-900 dark:text-white mb-1">객실 ({rooms.length})</p>
        {roomsLoading ? (
          <p className="py-3 text-[12px] text-gray-500 dark:text-gray-400">가용 객실 조회 중...</p>
        ) : rooms.length === 0 ? (
          <p className="py-3 text-[12px] text-gray-500 dark:text-gray-400">고른 날짜는 모두 예약됐어요</p>
        ) : rooms.map((r) => {
          const qty = cartQty[r.room_id] || 0
          const tooMany = guests > r.max_guests
          const disabled = !r.available || tooMany
          return (
            <div key={r.room_id} className={`flex items-center justify-between gap-3 py-3 border-t border-rule ${disabled ? 'opacity-55' : ''}`}>
              <div className="min-w-0">
                <p className="text-[15px] font-bold text-gray-900 dark:text-white truncate">{r.name}</p>
                <p className="text-[12px] text-gray-500 dark:text-gray-400 mt-1">
                  기준 {r.base_guests} / 최대 {r.max_guests} · {r.available ? `잔여 ${r.available_count}` : '매진'}
                  {tooMany && r.available ? ` · 최대 ${r.max_guests}인까지` : ''}
                  {!tooMany && (r.extra_guest_fee || 0) > 0 && guests > r.base_guests ? ` · 추가 ${guests - r.base_guests}명 요금 포함` : ''}
                </p>
                <p className="text-[15px] font-bold text-gray-900 dark:text-white mt-1 tabular-nums">
                  {formatNumber(r.total_price)}원 {r.available && listPriceOf?.(r) ? <s className="text-[12px] font-normal text-gray-500 dark:text-gray-400">{formatNumber(listPriceOf(r) || 0)}원</s> : null} <span className="text-[12px] font-normal text-gray-500 dark:text-gray-400">{r.nights}박</span>
                </p>
              </div>
              <div className="flex items-center gap-1 h-9 px-2 rounded-[10px] border border-rule-strong shrink-0">
                <button type="button" aria-label={`${r.name} 객실 수 줄이기`} onClick={() => bump(r, -1)} disabled={qty === 0}
                  className="w-7 h-7 rounded-full text-gray-600 dark:text-gray-300 disabled:opacity-25 font-bold">−</button>
                <span className={`w-5 text-center text-[13px] font-medium tabular-nums ${qty ? 'text-gray-900 dark:text-white' : 'text-gray-400'}`}><RollingNumber value={qty} /></span>
                <button type="button" aria-label={`${r.name} 객실 수 늘리기`} onClick={() => bump(r, 1)} disabled={disabled || qty >= Math.min(r.available_count, 10)}
                  className="w-7 h-7 rounded-full text-gray-600 dark:text-gray-300 disabled:opacity-25 font-bold">+</button>
              </div>
            </div>
          )
        })}
        {nextOpen && onNextOpen && !roomsLoading && (
          <div className="pt-3 border-t border-rule">
            <p className="text-[13px] text-gray-500 dark:text-gray-400">{stayNextOpenText(nextOpen)}</p>
            <button type="button" onClick={() => onNextOpen(nextOpen.checkIn)} className="mt-2 w-full h-11 rounded-xl bg-wash text-brand-text text-[15px] font-medium">{stayDateText(nextOpen.checkIn)} 보기</button>
          </div>
        )}
      </div>

      <div className="flex justify-between items-baseline pt-3 border-t border-rule">
        <span className="text-[13px] text-gray-500 dark:text-gray-400">{totalQty > 0 ? `${totalQty}객실 · ${nights}박` : '객실을 담아 주세요'}</span>
        <span className="text-[24px] font-bold text-gray-900 dark:text-white tabular-nums"><RollingNumber value={subtotal} format={(n) => `${formatNumber(n)}원`} /></span>
      </div>
      {raffle ? (
        <button type="button" onClick={raffle.onApply} disabled={raffle.disabled}
          className={`${PURCHASE_CTA_CLS} bg-brand hover:bg-brand-dark disabled:opacity-45 disabled:cursor-not-allowed`}>
          {raffle.label}
        </button>
      ) : (
      <button type="button" onClick={onBook} disabled={totalQty === 0}
        className={`${PURCHASE_CTA_CLS} bg-brand hover:bg-brand-dark disabled:opacity-45 disabled:cursor-not-allowed`}>
        {totalQty > 0 ? `${formatNumber(subtotal)}원 예약하기` : '예약하기'}
      </button>
      )}
      <p className="text-[12px] text-gray-500 dark:text-gray-400">{cancellation}</p>
      <p data-stay-auto-complete-note className="text-[12px] text-gray-500 dark:text-gray-400">{stayAutoCompleteNotice(saleMode ?? 'date')}</p>
    </div>
  )
}
