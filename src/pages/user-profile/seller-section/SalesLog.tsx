/**
 * 🧾 판매와 사용 — 정산 화면 안에서 한 건씩 펼쳐 본다 (2026-12-26, 종전 `/seller/ledger` '돈 들어온 기록').
 *
 * 그 화면은 '앞으로 받을 돈 · 지금까지 받은 돈 · 입금 내역' 을 정산과 **다른 말로 한 번 더** 적고 있었다. 정산에 없던 것은 이 목록 하나라
 * 이것만 옮겨 왔다. 숫자는 같은 API(`/api/ledger/my`) 그대로이고, 펼칠 때 받는다.
 */
import { useState } from 'react'
import Fold from '@/pages/owner-kit/Fold'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { formatKSTDate } from '@/utils/date'
import { formatPrice } from '@/utils/format'

interface LedgerEntry { id: number; event_type: string; amount: number; debit_account?: string; fee_amount?: number | null; created_at: string }

const EVENT_LABEL: Record<string, string> = {
  voucher_used: '이용권 사용', voucher_refund: '환불', refund: '환불', group_buy_join: '이용권 판매', charge: '결제', settlement: '정산',
  order_paid: '상품 판매', order_paid_refund: '환불', partial_refund: '환불', voucher_use_reversal: '사용 취소', unclaimed_forfeit: '안 찾아간 이용권',
  influencer_commission: '소개비', broker_share: '소개비', agency_share: '에이전시 수수료', attribution_reversal: '소개비 되돌림', commission_reversal: '소개비 되돌림', admin_adjustment: '정산 조정',
}

export default function SalesLog() {
  const [open, setOpen] = useState(false)
  const { data, isError, refetch } = useApiQuery<LedgerEntry[] | null>(['seller', 'ledger'], '/api/ledger/my', {
    enabled: open,
    select: (r) => { const d = r as { success?: boolean; data?: { entries?: LedgerEntry[] } }; if (!d?.success) throw new Error('ledger'); return d.data?.entries ?? [] },
  })
  return (
    <div onClickCapture={() => setOpen(true)}>
      <Fold title="판매와 사용" className="mt-5 border-y border-rule" testId="sales-log">
        {isError ? (
          <p className="py-3 text-[13px] text-gray-500 dark:text-gray-400">불러오지 못했어요. <button type="button" onClick={() => { void refetch() }} className="font-medium text-brand-text">다시 불러오기</button></p>
        ) : !data ? (
          <p className="py-3 text-[13px] text-gray-500 dark:text-gray-400">불러오는 중</p>
        ) : data.length === 0 ? (
          <p className="py-3 text-[13px] text-gray-500 dark:text-gray-400">손님이 이용권을 쓰면 여기에 한 줄씩 쌓여요</p>
        ) : (
          <ul className="divide-y divide-rule">
            {data.map((e) => {
              // 우리 계정이 차변이면 나간 돈이다. 들어온 돈은 수수료를 뺀 값이 통장에 들어올 금액이다.
              const out = /^(seller|merchant):/.test(e.debit_account || '')
              return (
                <li key={e.id} className="flex items-center justify-between gap-3 py-3">
                  <span className="min-w-0">
                    <span className="block text-[15px] text-gray-900 dark:text-white">{EVENT_LABEL[e.event_type] ?? '기타'}</span>
                    <span className="mt-1 block text-[12px] text-gray-500 dark:text-gray-400">{formatKSTDate(e.created_at)}</span>
                  </span>
                  <span className="shrink-0 text-[15px] font-medium tabular-nums text-gray-900 dark:text-white">{out ? '-' : ''}{formatPrice(e.amount - (out ? 0 : Number(e.fee_amount) || 0))}</span>
                </li>
              )
            })}
          </ul>
        )}
        {data && data.length >= 50 && <p className="pt-3 text-[12px] text-gray-500 dark:text-gray-400">가장 최근 50개까지 보여요</p>}
      </Fold>
    </div>
  )
}
