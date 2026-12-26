/**
 * 🧾 아직 안 본 판매 — 마이 '주문' 줄의 '새 주문 N' 과 주문 화면의 점 (2026-12-26 대표 *"합칠 수 있는건 최대한 합쳐줘"*).
 *
 * 종전엔 '판매 알림' 과 '주문' 이 같은 판매를 두 화면에서 보여 줬다. 판매는 주문이 말하고, 그 밖의 가게 소식(계좌 · 정산 · 취소)은
 * 손님 알림과 같은 종으로 간다(`worker/utils/store-notice-inbox`). 서버는 사람 기준으로 앉을 수 있는 매장 전부를 준다 —
 * 마이를 여는 것만으로 좌석을 발급하지 않는 규칙을 지킨다.
 */
import { useCallback, useEffect, useState } from 'react'
import api from '@/lib/api'

export const STORE_NOTIF_PATH = '/api/seller/my-stores/notifications'
export interface OtherStoreSales { sellerId: number; name: string; n: number }
interface Row { sellerId: number; storeName: string | null }

export function useNewSales(sellerId: number | null) {
  const [rows, setRows] = useState<Row[]>([])
  const ready = sellerId != null
  useEffect(() => {
    if (!ready) return
    let alive = true
    // 못 불러오면 아무 말도 안 한다 — '새 주문 없음' 이라고 지어내지 않는다.
    api.get(STORE_NOTIF_PATH, { params: { new_sales: 1, limit: 100 } }).then((r) => { if (alive) setRows(r.data?.data?.items ?? []) }).catch(() => {})
    return () => { alive = false }
  }, [ready])

  const mine = rows.filter((r) => r.sellerId === sellerId).length
  const others = [...rows.reduce((m, r) => {
    if (r.sellerId === sellerId) return m
    const cur = m.get(r.sellerId)
    return m.set(r.sellerId, { sellerId: r.sellerId, name: r.storeName ?? '다른 매장', n: (cur?.n ?? 0) + 1 })
  }, new Map<number, OtherStoreSales>()).values()]

  /** 주문을 열면 이 매장의 새 주문은 본 것이다. 다른 매장 것은 그 매장으로 옮겨야 본 것이다. */
  const seen = useCallback(() => {
    if (sellerId == null || mine === 0) return
    void api.post(`${STORE_NOTIF_PATH}/read`, { sales_of: sellerId }).then(() => setRows((p) => p.filter((r) => r.sellerId !== sellerId))).catch(() => {})
  }, [sellerId, mine])

  return { mine, others, seen }
}

/** '주문' 줄의 짧은 값 — 손이 필요한 것(확인 대기) → 새 주문 → 다른 매장의 새 주문. 없으면 말하지 않는다. */
export function ordersHint(waiting: number, sales: { mine: number; others: OtherStoreSales[] }): string | undefined {
  if (waiting > 0) return `확인 대기 ${waiting}건`
  if (sales.mine > 0) return `새 주문 ${sales.mine > 99 ? '99+' : sales.mine}`
  const other = sales.others.reduce((n, o) => n + o.n, 0)
  return other > 0 ? `다른 매장 ${other > 99 ? '99+' : other}` : undefined
}
