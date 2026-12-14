/**
 * 🧭 마진 계산기의 **실제 소개비** 부분 (2026-12-14 대표 *"그 안으로 전부 진행해줘"* ①②)
 *
 * 예전엔 저장되지 않는 소개비 입력칸이 있었고, 에이전시가 그걸 보고 "소개비 거는 기능이 없다" 고 읽었다.
 * 이제 계산기는 **이 매장에 실제로 걸린 계약**(`GET /api/seller/deal-overview`)을 보여 주고,
 * 그 자리에서 [+ 소개비 걸기] 로 바로 건다:
 *   - 에이전시 콘솔 안(바깥 주소 `/agency…`) → 그 자리에서 에이전시 소개비 시트가 올라온다
 *   - 사장님 → '인플 협업' 화면(`/seller/influencer-deals`)으로 간다
 * 같은 화면을 둘이 같이 쓰므로 바깥 주소로 가른다 — 에이전시 시트 안은 메모리 라우터라 `useLocation` 은 늘 `/seller/…` 다.
 *
 * 셀러 대시보드 = 라이트 고정(dark: 금지).
 */
import { Suspense, lazy, useState } from 'react'
import { Link, useInRouterContext } from 'react-router-dom'

const AgencyDealsSheet = lazy(() => import('@/pages/agency-console/AgencyDealsSheet'))

export interface DealItem { source: 'owner' | 'agency'; name: string; pct: number; status: 'active' | 'pending_owner'; agency_name?: string | null }
export interface DealOverview { seller_id: number; items: DealItem[] }

export const OWNER_DEALS_PATH = '/seller/influencer-deals'

export function isAgencySurface(pathname: string = typeof window === 'undefined' ? '' : window.location.pathname): boolean {
  return pathname === '/agency' || pathname.startsWith('/agency/') || pathname.startsWith('/agency?')
}

/** 계산에 쓰는 % — 지금 **적용 중인** 계약 중 가장 큰 값(승인 대기는 아직 안 붙는다). */
export function activeDealPct(items: DealItem[]): number {
  return items.filter((d) => d.status === 'active').reduce((mx, d) => Math.max(mx, Number(d.pct) || 0), 0)
}

export function DealList({ items }: { items: DealItem[] }) {
  if (items.length === 0) return null
  return (
    <ul className="mt-1 space-y-1" data-testid="margin-deal-list">
      {items.map((d, i) => (
        <li key={`${d.source}-${i}`} className="flex justify-between gap-3 pl-3 text-[12px] text-gray-500">
          <span className="min-w-0 truncate">{d.name}{d.source === 'agency' ? ' · 에이전시' : ''}</span>
          <span className="shrink-0 tabular-nums">{d.pct}%{d.status === 'pending_owner' ? ' · 승인 대기' : ''}</span>
        </li>
      ))}
    </ul>
  )
}

const BTN = 'mt-2 inline-flex h-9 items-center rounded-lg px-3 text-[13px] font-medium text-brand active:bg-gray-50'

export function AddDealButton({ sellerId, onChanged }: { sellerId: number; onChanged: () => void }) {
  const inRouter = useInRouterContext()
  const [open, setOpen] = useState(false)
  if (isAgencySurface()) {
    return (
      <>
        <button type="button" className={BTN} onClick={() => setOpen(true)} data-testid="margin-deal-add">+ 소개비 걸기</button>
        {open && (
          <Suspense fallback={null}>
            <AgencyDealsSheet sellerId={sellerId} onClose={() => { setOpen(false); onChanged() }} />
          </Suspense>
        )}
      </>
    )
  }
  return inRouter
    ? <Link to={OWNER_DEALS_PATH} className={BTN} data-testid="margin-deal-add">+ 소개비 걸기</Link>
    : <a href={OWNER_DEALS_PATH} className={BTN} data-testid="margin-deal-add">+ 소개비 걸기</a>
}
