import { lazy } from 'react'
import type { OtherStoreSales } from '../seller-section/useNewSales'

const MyVouchersSheet = lazy(() => import('./MyVouchersSheet'))
const MyOrdersSheet = lazy(() => import('./MyOrdersSheet'))

export type MySalesSheet = 'myVouchers' | 'myOrders'
export const MY_SALES_SHEETS: readonly MySalesSheet[] = ['myVouchers', 'myOrders']

/**
 * 🧾 마이용 판매 시트 둘(2026-11-03 대표 확정 — 시안 M1~M5)을 고르는 자리. `SellerSection` 이 600줄 래칫에 닿아 뺐다.
 * @param onDeep 깊은 셀러 화면(고치기·더 보기)을 `ToolPageSheet` 로 — 닫으면 이 시트(`which`)로 돌아온다.
 * @param onNew 이용권 등록 시트 — 닫으면 이 시트로 돌아온다.
 */
export default function MySalesSheets({ which, onClose, onDeep, onNew, onVouchers, under, sales }: {
  under?: number
  /** 아직 안 본 판매(`useNewSales`) — 주문 목록의 점과 다른 매장 줄. */
  sales: { mine: number; others: OtherStoreSales[]; seen: () => void }
  which: MySalesSheet
  onClose: () => void
  onDeep: (path: string, title: string, from: MySalesSheet) => void
  onNew: (from: MySalesSheet) => void
  /** 주문이 하나도 없을 때 [내 이용권 보기] — 닫으면 주문으로 돌아온다. */
  onVouchers: (from: MySalesSheet) => void
}) {
  if (which === 'myVouchers') return <MyVouchersSheet under={under} onClose={onClose} onOpenPage={(p, t) => onDeep(p, t, which)} onNew={() => onNew(which)} />
  return <MyOrdersSheet under={under} onClose={onClose} onVouchers={() => onVouchers(which)} sales={sales} />
}
