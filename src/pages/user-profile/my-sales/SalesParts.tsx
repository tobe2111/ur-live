import type { ReactNode } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import api from '@/lib/api'
import Fold from '@/pages/owner-kit/Fold'
import { formatNumber, formatPrice } from '@/utils/format'
import { AGENCY_SHARE_NOTE, AGENCY_SHARE_NOTE_PAID } from '@/shared/agency-share-note'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { blockLabel, type IdleHoursReport } from '@/shared/idle-hours'
import type { SalesMonth } from '@/shared/sales-month'

/** 📅 매출 화면의 아래 줄들 — 무엇이 · 누가 · 누구에게 · 언제. 말로 답할 수 있으면 말로 하고, 견줄 때만 줄을 긋는다. */
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) }
injectMotionCss('ur-m-salesbar', `@keyframes ur-bar-grow { from { transform: scaleX(0); } to { transform: none; } }.ur-bar-grow { transform-origin: left; animation: ur-bar-grow .6s .25s cubic-bezier(.2,.8,.2,1) both; }@media (prefers-reduced-motion: reduce) { .ur-bar-grow { animation: none; } }`)

export function Part({ title, children, testId }: { title: string; children: ReactNode; testId?: string }) {
  return <section className="mt-12" data-testid={testId}><h3 className="mb-2 text-[16px] font-semibold tracking-[-0.02em] text-ink">{title}</h3>{children}</section>
}

/** 이름과 값 아래 얇은 막대 하나 — 가장 큰 것에 견준 길이. */
export function BarRow({ label, value, share }: { label: string; value: string; /** 견줄 것이 하나뿐이면 null — 막대를 안 긋는다 */ share: number | null }) {
  return (
    <li className="py-3">
      <div className="flex items-baseline gap-3">
        <span className="min-w-0 flex-1 truncate text-[15px] text-ink">{label}</span>
        <span className="shrink-0 text-[15px] font-medium tabular-nums text-ink">{value}</span>
      </div>
      {share != null && <div className="mt-2 h-1 rounded-full bg-wash" aria-hidden="true"><div className="ur-bar-grow h-full rounded-full bg-brand" style={{ width: `${Math.max(share > 0 ? 2 : 0, Math.min(100, share * 100))}%` }} /></div>}
    </li>
  )
}

export function WhatSold({ rows }: { rows: SalesMonth['products'] }) {
  if (rows.length === 0) return null
  const max = Math.max(1, ...rows.map((r) => r.sold))
  const line = (r: SalesMonth['products'][number]) => <BarRow key={r.id} label={r.name} value={`${formatNumber(r.sold)}장`} share={rows.length > 1 ? r.sold / max : null} />
  return (
    <Part title="무엇이 팔렸나" testId="sales-what">
      <ul>{rows.slice(0, 3).map(line)}</ul>
      {rows.length > 3 && <Fold title="나머지 이용권" hint={`${rows.length - 3}개`}><ul>{rows.slice(3).map(line)}</ul></Fold>}
    </Part>
  )
}

/** 한 색의 진하기로 나눈다 — 첫 줄(가게 직접)이 가장 진하다. */
const shade = (i: number) => [1, 0.5, 0.28, 0.16][Math.min(i, 3)]

interface Metrics { sold: number; revenue: number; used: number; refunded: number }
interface Perf {
  rows: Array<Metrics & { kind: 'owner' | 'agency'; agencyId: number | null; name: string; sharePct: number | null; shareAmount: number }>
  referrals: Array<Metrics & { userId: number; name: string | null; handle: string | null; commission: number }>
}

/**
 * 누가 팔았나 — 가게 직접 · 맡긴 에이전시 · 소개 링크. 맡긴 곳도 소개한 사람도 없으면 답이 뻔하니 그리지 않는다.
 * 🔐 사장님 전용 자료라 직원은 403 을 받는다 — 그때도 그리지 않는다(지어낸 0 을 보이지 않는다).
 */
export function useWhoSold(month: string) {
  return useQuery<Perf | null>({
    queryKey: ['seller', 'analytics', 'channel-performance', month], retry: false, staleTime: 60_000, placeholderData: keepPreviousData,
    queryFn: () => api.get('/api/seller/agency-link/performance', { params: { month } }).then((r) => (r.data?.success ? r.data.data as Perf : null)),
  })
}

export function WhoSold({ data, isError, payoutOn }: { data: Perf | null | undefined; isError: boolean; payoutOn: boolean | null }) {
  if (isError || !data) return null
  const agencies = data.rows.filter((r) => r.kind === 'agency')
  if (agencies.length === 0 && data.referrals.length === 0) return null
  const sold = data.rows.reduce((n, r) => n + r.sold, 0)
  const viaLink = data.referrals.filter((r) => r.sold > 0 || r.commission > 0)
  const note = (r: Perf['rows'][number]) => [
    r.kind === 'agency' && r.sold > 0 ? `${formatPrice(r.revenue)} 판매` : '',
    r.kind === 'agency' ? (r.sharePct == null ? '수수료 미정' : `수수료 ${r.sharePct}%${r.shareAmount > 0 ? ` ${formatPrice(r.shareAmount)}` : ''}`) : '',
    r.refunded > 0 ? `환불 ${formatNumber(r.refunded)}장` : '',
  ].filter(Boolean).join(', ')
  return (
    <Part title="누가 팔았나" testId="sales-who">
      {/* 한 달 판매가 어떻게 나뉘는지 — 더하면 전부가 되므로 막대 하나를 나눠 쓴다 */}
      {agencies.length > 0 && sold > 0 && (
        <div className="ur-bar-grow my-3 flex h-3 gap-[2px] overflow-hidden rounded-full" aria-hidden="true">
          {data.rows.map((r, i) => (r.sold > 0 ? <span key={r.agencyId ?? 'owner'} className="bg-brand" style={{ flexGrow: r.sold, opacity: shade(i) }} /> : null))}
        </div>
      )}
      {agencies.length > 0 && (
        <ul>
          {data.rows.map((r, i) => (
            <li key={r.agencyId ?? 'owner'} className="flex gap-3 py-2">
              <span aria-hidden="true" className="mt-[6px] h-3 w-3 shrink-0 rounded-full bg-brand" style={{ opacity: shade(i) }} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] text-ink">{r.kind === 'owner' ? '가게 직접' : r.name}</span>
                {note(r) && <span className="block text-[13px] leading-[1.55] text-ink-soft">{note(r)}</span>}
              </span>
              <span className="shrink-0 text-[15px] font-medium tabular-nums text-ink">{formatNumber(r.sold)}장</span>
            </li>
          ))}
        </ul>
      )}
      {viaLink.length > 0 && (
        <div className={agencies.length > 0 ? 'mt-3 border-t border-rule pt-3' : ''}>
          <p className="text-[13px] text-ink-soft">이 중 소개 링크로 팔린 것</p>
          <ul>
            {viaLink.map((r) => (
              <li key={r.userId} className="flex items-baseline gap-3 py-2">
                <span className="min-w-0 flex-1 truncate text-[15px] text-ink">{r.name || (r.handle ? `@${r.handle}` : '알 수 없는 유저')}</span>
                <span className="shrink-0 text-[13px] tabular-nums text-ink-soft">소개비 {formatPrice(r.commission)}</span>
                <span className="shrink-0 text-[15px] font-medium tabular-nums text-ink">{formatNumber(r.sold)}장</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {agencies.length > 0 && payoutOn !== null && <p className="mt-2 text-[12px] leading-[1.55] text-ink-soft">{payoutOn ? AGENCY_SHARE_NOTE_PAID : AGENCY_SHARE_NOTE}</p>}
    </Part>
  )
}

/** 손님 — 한 사람이 점 하나. 다시 온 사람만 진하다. */
export function Guests({ c }: { c: SalesMonth['customers'] }) {
  if (c.total <= 0) return null
  return (
    <Part title="손님" testId="sales-guests">
      <p className="text-[15px] text-ink">{c.repeat > 0 ? `지금까지 ${formatNumber(c.total)}명이 샀고, 그중 ${formatNumber(c.repeat)}명이 다시 샀어요` : `지금까지 ${formatNumber(c.total)}명이 샀어요`}</p>
      {c.repeat > 0 && c.total <= 60 && (
        <div className="mt-3 flex flex-wrap gap-1" aria-hidden="true">
          {Array.from({ length: c.total }, (_, i) => <span key={i} className={`h-3 w-3 rounded-full ${i < c.repeat ? 'bg-brand' : 'bg-brand-tint dark:bg-brand/30'}`} />)}
        </div>
      )}
      {c.top.length > 1 && (
        <Fold title="많이 산 손님" className="mt-1">
          <ul>
            {c.top.map((g, i) => (
              <li key={i} className="flex min-h-[40px] items-center gap-3 text-[15px] text-ink">
                <span className="min-w-0 flex-1 truncate">{g.name || '손님'}</span>
                <span className="text-[13px] tabular-nums text-ink-soft">{formatNumber(g.orders)}번</span>
                <span className="tabular-nums">{formatPrice(g.spent)}</span>
              </li>
            ))}
          </ul>
        </Fold>
      )}
    </Part>
  )
}

/** 한가한 시간 — 표본이 모자라면(서버 판정) 말하지 않는다. */
export function QuietHours({ onNew }: { onNew: () => void }) {
  const { data } = useApiQuery<IdleHoursReport | null>(['seller', 'analytics', 'idle-hours'], '/api/seller/analytics/idle-hours', { select: (r: unknown) => ((r as { success?: boolean; data?: IdleHoursReport })?.success ? (r as { data: IdleHoursReport }).data : null) })
  if (!data?.enough || !data.quietest) return null
  return (
    <Part title="한가한 시간" testId="sales-quiet">
      <p className="text-[15px] text-ink">{blockLabel(data.quietest)}에 손님이 가장 적어요</p>
      {data.busiest && <p className="mt-1 text-[13px] text-ink-soft">가장 바쁜 때는 {blockLabel(data.busiest)}예요. 최근 90일 사용 기준이에요.</p>}
      <button type="button" onClick={onNew} className="mt-3 h-11 text-[15px] font-medium text-brand-text">이 시간에만 쓰는 이용권 만들기</button>
    </Part>
  )
}
