import { useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
import FullPage from '../seller-section/FullPage'
import { useSellerVouchers } from '@/pages/seller-page/useSellerHome'
import VoucherManager from './VoucherManager'

/** 고치기·예약 시간으로 들어갈 때 보던 이용권. 돌아오면 목록이 아니라 그 이용권으로 — 창을 갈아 끼우느라 이 시트가 새로 뜬다. */
let leftFrom: { id: number; at: number } | null = null
const comeBack = () => (leftFrom && Date.now() - leftFrom.at < 30 * 60_000 ? leftFrom.id : null)

/**
 * 🎟️ 마이 — **이용권 관리**. 2026-11-03 대표 확정 *"좋다 다 해줘"*. 몸통은 `VoucherManager` 한 벌이다(2026-12-24).
 * 고치기(가격·수량·기간·사진)·재발행은 폼이 크고 이미 있으므로 **그 화면을 시트로** 연다(`onOpenPage`) — 폼을 두 벌 만들지 않는다.
 */
export default function MyVouchersSheet({ onClose, onOpenPage, onNew, under }: {
  /** 닫으면 돌아갈 창 수 — `FullPage` 의 `under` */
  under?: number
  onClose: () => void
  /** 셀러 화면을 시트로 연다(고치기·재발행). 닫으면 이 시트로 돌아온다 — 호출부가 정한다. */
  onOpenPage: (path: string, title: string) => void
  onNew: () => void
}) {
  const [pickedId, setPickedId] = useState<number | null>(comeBack)
  useEffect(() => { leftFrom = null }, [])
  const count = useSellerVouchers().data?.length ?? 0
  const footer = pickedId == null && count > 0 ? (
    <button type="button" onClick={onNew} className="ur-btn ur-btn-lg ur-btn-primary w-full" data-testid="my-vouchers-new">
      <Plus className="h-4 w-4" aria-hidden="true" /> 이용권 등록
    </button>
  ) : undefined
  return (
    <FullPage title="이용권 관리" onClose={onClose} onBack={pickedId != null ? () => setPickedId(null) : undefined} under={under} footer={footer}>
      <div className="pb-8" data-testid="my-vouchers-sheet">
        <VoucherManager pickedId={pickedId} onPick={setPickedId} onOpen={(path, title) => { leftFrom = pickedId == null ? null : { id: pickedId, at: Date.now() }; onOpenPage(path, title) }} onNew={onNew} />
      </div>
    </FullPage>
  )
}
