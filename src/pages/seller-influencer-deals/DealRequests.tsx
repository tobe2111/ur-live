/**
 * 📮 받은 소개비 요청 (2026-12-22) — 이용권 상세에서 [소개비 요청]을 누른 사람들. 몇 %를 줄지는 사장님이 정해 제안한다.
 * 종전엔 알림함 한 줄뿐이라, 카톡·메뉴로 이 화면에 들어오면 누가 요청했는지 안 보였다. 없으면 아무것도 안 그린다.
 */
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { formatKSTDate } from '@/utils/date'

export interface DealRequest { user_id: number; name: string | null; handle: string | null; created_at: string }
export const personLabel = (p: { handle?: string | null; name?: string | null; id: string | number }) =>
  p.handle ? `@${p.handle}` : (p.name || `회원 #${p.id}`)

export function useDealRequests(headers: Record<string, string>) {
  return useApiQuery<DealRequest[]>(['seller', 'influencer-deals', 'requests'], '/api/seller-marketing/deals/requests',
    { headers, select: (raw) => { const r = raw as { success?: boolean; data?: DealRequest[] }; return r?.success ? r.data || [] : [] } })
}

export default function DealRequests({ rows, onPropose }: { rows: DealRequest[]; onPropose: (userId: string) => void }) {
  if (!rows.length) return null
  return (
    <section>
      <h2 className="text-[13px] font-medium text-ink-soft">받은 요청</h2>
      <ul className="divide-y divide-rule">
        {rows.map((r) => (
          <li key={r.user_id} className="flex min-h-[64px] items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-medium text-ink">{personLabel({ ...r, id: r.user_id })}</p>
              <p className="text-[13px] text-ink-soft">{formatKSTDate(r.created_at)}</p>
            </div>
            <button type="button" onClick={() => onPropose(String(r.user_id))} className="ur-btn ur-btn-md ur-btn-primary shrink-0">소개비 제안</button>
          </li>
        ))}
      </ul>
    </section>
  )
}
