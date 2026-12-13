/**
 * 📦 상품 상세의 배송 공구 표시 (2026-12-12 — 결재 `docs/decisions/2026-12-12-shipping-group-buy.md`).
 *
 * 택배 상품에 기간 한정 특가가 진행 중이면 상세 화면이 **공구가**를 보여 주고 바로구매 단가도 공구가로 넘긴다.
 *   값은 `/api/shipping-deals/session/:id` — 서버가 주문과 같은 헬퍼로 만든 가격이라 결제 금액과 같다.
 *   🔴 종전엔 상세가 상시가를 보여 주고 결제는 공구가를 청구했다(공구 세션을 상세가 몰랐다).
 * 이용권·교환권·픽업 상품은 서버가 `live:false` 를 준다 — 기존 화면에 아무 변화가 없다.
 */
import { useQuery } from '@tanstack/react-query'
import api from '@/lib/api'
import { remainingLabel } from '@/shared/shipping-deals'

export interface ShippingDealSession {
  live: true
  price: number
  list_price: number
  original_price: number
  discount_pct: number
  deadline: string | null
  /** 👤 2026-12-13 소개 링크 전용 특가(그 소개자 링크로 온 손님만) */
  exclusive?: boolean
}

export function useShippingDealSession(productId: number | string | null | undefined): ShippingDealSession | null {
  const id = productId != null ? String(productId) : ''
  const { data } = useQuery({
    queryKey: ['shipping-deal-session', id],
    enabled: id !== '',
    staleTime: 15_000,
    queryFn: async () => {
      const raw = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('ref') : null
      // 🩸 2026-12-13 라이브 점검: 자기 링크로 들어오면 전용가를 보여 주면 안 된다 — 주문은 자기 링크를 소개로 안 쳐서 상시가로 청구한다.
      const ref = raw && raw !== (typeof localStorage !== 'undefined' ? localStorage.getItem('user_id') : null) ? raw : null
      const r = await api.get(`/api/shipping-deals/session/${encodeURIComponent(id)}${ref ? `?ref=${encodeURIComponent(ref)}` : ''}`)
      const d = r.data?.data
      return d?.live === true && Number(d.price) > 0 ? (d as ShippingDealSession) : null
    },
  })
  return data ?? null
}

export default function ShippingDealBanner({ deal }: { deal: ShippingDealSession | null }) {
  if (!deal) return null
  const left = remainingLabel(deal.deadline, Date.now())
  return (
    <p className="text-[13px] text-gray-600 dark:text-gray-300">
      <span className="font-medium text-brand-text">{deal.exclusive ? '소개 링크 전용 특가' : '배송 공구 특가'}</span>
      {left && <span> · {left}</span>}
    </p>
  )
}
