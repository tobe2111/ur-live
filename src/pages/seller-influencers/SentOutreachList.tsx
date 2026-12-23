/**
 * 📣 보낸 제안 현황 — 사장님이 접수한 제안의 상태·수락 수를 한눈에 (2026-08-23 대표 승인 1번).
 *   접수한 제안이 없으면 아무것도 렌더하지 않는다.
 */
import { useEffect, useState } from 'react'
import api from '@/lib/api'
import { formatKSTShort } from '@/utils/date'

interface OutreachRow {
  id: number; target_count: number; commission_pct: number; product_support: string
  status: string; created_at: string; accepted_count: number
}

const STATUS: Record<string, string> = { submitted: '확인 중', approved: '곧 보내요', sent: '보냈어요', rejected: '못 보냈어요' }

export default function SentOutreachList({ refreshKey }: { refreshKey?: number }) {
  const [rows, setRows] = useState<OutreachRow[]>([])
  useEffect(() => {
    api.get('/api/seller/influencers/outreach')
      .then((r) => setRows(r.data?.data || []))
      .catch(() => { /* 보조 섹션 — 실패 시 침묵 */ })
  }, [refreshKey])

  if (rows.length === 0) return null
  return (
    <section>
      <h2 className="text-[13px] font-medium text-ink-soft">보낸 제안</h2>
      <ul className="divide-y divide-rule">
        {rows.slice(0, 5).map((r) => (
          <li key={r.id} className="flex min-h-[48px] items-center justify-between gap-3">
            <span className="min-w-0 truncate text-[15px] text-ink">{r.target_count}명, 소개비 {r.commission_pct}%
              <span className="ml-2 text-[13px] text-ink-soft">{formatKSTShort(r.created_at)}</span></span>
            <span className={`shrink-0 text-[13px] font-medium ${r.accepted_count > 0 ? 'text-brand-text' : 'text-ink-soft'}`}>
              {r.accepted_count > 0 ? `${r.accepted_count}명 수락` : STATUS[r.status] || STATUS.submitted}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
