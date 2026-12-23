/**
 * 💰 돈 들어온 기록 (`/seller/ledger`) — 사장님이 언제 얼마를 벌었고 언제 통장으로 받았는지.
 *
 *   🧭 2026-12-23 (대표 *"사장들이 헷갈리는 부분들이 많다고"*): 종전 제목은 "내 ledger (정산 원장)", 부제는
 *   "단일 source of truth", 표 머리는 "TX ID" · "총 entries" 였다. 만든 사람의 말이라 사장님은 읽을 수 없었다.
 *   숫자는 같은 API(`/api/ledger/my`) 그대로이고 말과 모양만 바꿨다.
 */
import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { formatKSTDate } from '@/utils/date'
import { formatNumber } from '@/utils/format'
import SellerLayout from '@/components/SellerLayout'
import { DashboardLoading } from '@/components/dashboard'

interface LedgerEntry { id: number; event_type: string; reference_id: string; amount: number; debit_account?: string; created_at: string }
interface PayoutRow { id: number; amount: number; status: string; period_start: string; period_end: string; sent_at: string | null }
interface LedgerData {
  summary: { total_earned: number; total_paid: number; pending: number; entry_count: number }
  entries: LedgerEntry[]
  recent_payouts: PayoutRow[]
}

const EVENT_LABEL: Record<string, string> = {
  voucher_used: '이용권 사용', voucher_refund: '환불', refund: '환불', group_buy_join: '이용권 판매', charge: '결제', settlement: '정산',
}
const PAYOUT_LABEL: Record<string, string> = { pending: '확인 중', approved: '입금 준비', sent: '입금 완료', failed: '입금 실패', cancelled: '취소' }

const won = (n: number) => `${formatNumber(n)}원`

export default function MyLedgerPage() {
  const navigate = useNavigate()
  const signedIn = typeof window !== 'undefined' && !!localStorage.getItem('seller_token')
  useEffect(() => { if (!signedIn) navigate('/seller/login') }, [signedIn, navigate])
  const { data, isLoading, isError, refetch } = useApiQuery<LedgerData | null>(['seller', 'ledger'], '/api/ledger/my', { enabled: signedIn, select: (r: any) => (r?.success ? r.data : null) })

  return (
    <SellerLayout title="돈 들어온 기록">
      <div className="mx-auto max-w-2xl space-y-3" data-testid="money-log">
        {isLoading ? <DashboardLoading /> : isError || !data ? (
          <p className="rounded-xl bg-white p-6 text-center text-[13px] text-gray-500">불러오지 못했어요. <button type="button" onClick={() => refetch()} className="font-medium text-brand-text">다시 불러오기</button></p>
        ) : (
          <>
            <section className="rounded-xl bg-white p-4">
              <p className="text-[13px] text-gray-500">앞으로 받을 돈</p>
              <p className="mt-1 text-[28px] font-bold tabular-nums text-gray-900">{won(data.summary.pending)}</p>
              <dl className="mt-5 grid grid-cols-2 divide-x divide-rule border-t border-rule pt-3">
                <div><dt className="text-[12px] text-gray-500">지금까지 번 돈</dt><dd className="mt-1 text-[15px] font-medium tabular-nums text-gray-900">{won(data.summary.total_earned)}</dd></div>
                <div className="pl-4"><dt className="text-[12px] text-gray-500">통장으로 받은 돈</dt><dd className="mt-1 text-[15px] font-medium tabular-nums text-gray-900">{won(data.summary.total_paid)}</dd></div>
              </dl>
            </section>

            <section className="rounded-xl bg-white p-4">
              <h2 className="text-[16px] font-semibold text-gray-900">입금</h2>
              {data.recent_payouts.length === 0 ? <p className="py-4 text-[13px] text-gray-500">아직 입금된 돈이 없어요. 매주 목요일에 들어와요.</p> : (
                <ul className="divide-y divide-rule">
                  {data.recent_payouts.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3 py-3">
                      <span className="min-w-0"><span className="block text-[15px] font-medium tabular-nums text-gray-900">{won(p.amount)}</span><span className="mt-1 block text-[12px] text-gray-500">{p.period_start} ~ {p.period_end} 판매분</span></span>
                      <span className="shrink-0 text-right"><span className={`block text-[13px] font-medium ${p.status === 'failed' ? 'text-tone-bad' : p.status === 'sent' ? 'text-brand-text' : 'text-gray-500'}`}>{PAYOUT_LABEL[p.status] ?? '확인 중'}</span>{p.sent_at && <span className="mt-1 block text-[12px] text-gray-500">{formatKSTDate(p.sent_at)}</span>}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-xl bg-white p-4">
              <h2 className="text-[16px] font-semibold text-gray-900">판매와 사용</h2>
              {data.entries.length === 0 ? <p className="py-4 text-[13px] text-gray-500">손님이 이용권을 쓰면 여기에 한 줄씩 쌓여요.</p> : (
                <ul className="divide-y divide-rule">
                  {data.entries.map((e) => (
                    <li key={e.id} className="flex items-center justify-between gap-3 py-3">
                      <span className="min-w-0"><span className="block text-[15px] text-gray-900">{EVENT_LABEL[e.event_type] ?? '기타'}</span><span className="mt-1 block text-[12px] text-gray-500">{formatKSTDate(e.created_at)}</span></span>
                      <span className="shrink-0 text-[15px] font-medium tabular-nums text-gray-900">{/^(seller|merchant):/.test(e.debit_account || '') ? '-' : ''}{won(e.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
              {data.entries.length >= 50 && <p className="pt-3 text-[12px] text-gray-500">가장 최근 50개까지 보여요</p>}
            </section>
          </>
        )}
      </div>
    </SellerLayout>
  )
}
