import Fold from '@/pages/owner-kit/Fold'
import { formatNumber, formatPrice, safeNum } from '@/utils/format'
import { formatKSTDate } from '@/utils/date'

/**
 * 🏬 모든 매장 — 종전 '운영 요약' 화면이 하던 일 (2026-12-23 대표 *"매출 분석이랑 운영 요약도 합쳐줘"*).
 *   고른 달의 매장별 매출을 견주고, 매장을 열면 전체 매출 · 맡은 뒤 매출 · 소개해 준 사람 · 내 몫이 나온다.
 * 🔴 여기 숫자는 **매장의 매출**이다 — 누가 운영해서 난 매출인지는 추적하지 않으므로 자기 실적처럼 쓰지 않는다(2026-09-04).
 */
export interface StoreRow {
  seller_id: number
  business_name: string | null
  source: 'link' | 'grant'
  granted_at: string | null
  products_active: number
  orders_total: number
  revenue_total: number
  orders_month?: number | null
  revenue_month?: number | null
  first_month?: string | null
  orders_since_grant: number | null
  revenue_since_grant: number | null
  influencers?: Array<{ deal_id: number; influencer_id: string; name: string | null; handle: string | null; commission_pct: number; status: string; orders_count: number; commission_total: number }>
  broker_share_pct?: number
  my_broker_share?: { pending_krw: number; confirmed_krw: number }
}

const Line = ({ k, v }: { k: string; v: string }) => (
  <div className="flex min-h-[32px] items-center gap-3 text-[13px]"><dt className="flex-1 text-ink-soft">{k}</dt><dd className="tabular-nums text-ink">{v}</dd></div>
)

export default function StoresSales({ rows, onStores }: { rows: StoreRow[]; onStores: () => void }) {
  const list = [...rows].sort((a, b) => safeNum(b.revenue_month) - safeNum(a.revenue_month) || b.revenue_total - a.revenue_total)
  const max = Math.max(1, ...list.map((r) => safeNum(r.revenue_month)))
  const managed = rows.some((r) => r.source === 'grant')
  return (
    <div data-testid="sales-stores">
      <ul className="mt-5 border-t border-rule">
        {list.map((r) => {
          const month = safeNum(r.revenue_month)
          const share = safeNum(r.broker_share_pct)
          return (
            <li key={r.seller_id} className="border-b border-rule">
              <Fold
                title={(
                  <span className="block py-3">
                    <span className="flex items-baseline gap-3">
                      <span className="min-w-0 flex-1 truncate">{r.business_name || `매장 #${r.seller_id}`}</span>
                      <span className={`shrink-0 tabular-nums ${month > 0 ? 'text-ink' : 'font-normal text-ink-soft'}`}>{r.revenue_month == null ? '—' : formatPrice(month)}</span>
                    </span>
                    <span className="mt-2 block h-1 rounded-full bg-wash" aria-hidden="true"><span className="ur-bar-grow block h-full rounded-full bg-brand" style={{ width: `${month > 0 ? Math.max(2, (month / max) * 100) : 0}%` }} /></span>
                  </span>
                )}
              >
                <dl>
                  <Line k="지금까지 매출" v={`${formatPrice(r.revenue_total)}, ${formatNumber(r.orders_total)}건`} />
                  {r.granted_at && <Line k={`맡은 뒤 매출 (${formatKSTDate(r.granted_at)}부터)`} v={r.revenue_since_grant == null ? '—' : `${formatPrice(r.revenue_since_grant)}, ${formatNumber(r.orders_since_grant)}건`} />}
                  <Line k="판매 중인 이용권" v={`${formatNumber(r.products_active)}개`} />
                  {r.source === 'grant' && share > 0 && <Line k={`내 몫 ${share}%`} v={`확정 ${formatPrice(r.my_broker_share?.confirmed_krw)}, 대기 ${formatPrice(r.my_broker_share?.pending_krw)}`} />}
                </dl>
                {(r.influencers?.length ?? 0) > 0 && (
                  <>
                    <p className="mt-3 text-[13px] font-medium text-ink">소개해 준 사람</p>
                    <dl>{r.influencers!.map((i) => <Line key={i.deal_id} k={`${i.name || (i.handle ? `@${i.handle}` : `유저 ${i.influencer_id}`)}, 소개비 ${i.commission_pct}%${i.status === 'active' ? '' : ' (대기)'}`} v={`${formatNumber(i.orders_count)}건, ${formatPrice(i.commission_total)}`} />)}</dl>
                  </>
                )}
              </Fold>
            </li>
          )
        })}
      </ul>
      {managed && <p className="mt-5 text-[13px] leading-[1.55] text-ink-soft">매장의 매출이에요. 내가 받을 보수는 사장님과 직접 정해요.</p>}
      <button type="button" onClick={onStores} className="mt-2 h-11 text-[15px] font-medium text-brand-text">매장 바꾸기</button>
    </div>
  )
}
