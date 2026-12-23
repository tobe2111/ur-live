import { createContext, useContext, type ReactNode } from 'react'
import { formatNumber } from '@/utils/format'
import type { StoreRow } from './agency-stores-model'

/**
 * 🧾 에이전시 화면 — **토스 참고 안** (2026-11-03 대표 *"에이전시 화면은 토스 참고 안으로 해주고"*,
 *   시안 캔버스 H1·H2 · 참고 `docs/design/toss-reference-2026-11-03.md`).
 *
 * 무엇이 토스식인가: ① 관련 줄을 **둥근 판(16px)** 하나에 묶고 판 사이 여백(12px)이 구분선 역할을 한다
 *   ② 줄은 **두 줄**(제목 16·600 + 아래 13 회색) ③ 왼쪽은 옅은 블루 **타일**(40px) 안의 아이콘
 *   ④ 큰 숫자 하나(오늘 매출 합계)가 화면의 주인공.
 * ⚠️ 2026-11-02 "흐름 속 판은 평면(A안)" 의 **에이전시 화면 한정 예외**다 — 대표가 범위를 정했다. 판에 그림자는 없다.
 */
export const AgencyRowStyle = createContext<'flat' | 'toss'>('flat')
export const useAgencyRowStyle = () => useContext(AgencyRowStyle)

/** 판 하나 — 흰 면(다크는 한 톤 위) · 모서리 16(체계 `rounded-2xl` — 토스는 24 지만 shape-lock 체계 안 값) · 안쪽 여백은 줄이 갖는다. */
// 📱 2026-12-23 — 폰은 면을 빼고 왼쪽 끝을 머리·설정과 맞춘다. 화면 바탕이 흰색이 된 뒤(2026-11-01) 이 판은 라이트에서 안 보이면서 내용만
//   16px 안으로 밀었고, 다크에선 매장 판을 한 번 더 감싸 상자 안에 상자가 됐다. PC 는 판 그대로다.
export const TOSS_CARD_CLS = 'rounded-2xl bg-surface px-5 py-2 max-lg:bg-transparent max-lg:px-1'

export function TossCard({ title, children, testId }: { title?: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <div className={TOSS_CARD_CLS} data-testid={testId}>
      {title && <h3 className="pt-3 pb-1 text-[16px] font-semibold text-gray-900 dark:text-white">{title}</h3>}
      {children}
    </div>
  )
}

/** 줄 왼쪽의 타일 — 옅은 블루 면에 블루 아이콘(진한 블루 면은 '사용처리' 하나로 남긴다). */
export function TossTile({ children }: { children: ReactNode }) {
  return (
    <span aria-hidden="true" className="w-10 h-10 shrink-0 rounded-xl flex items-center justify-center bg-brand-tint text-brand-text">
      {children}
    </span>
  )
}

/** 오늘 매출 — 맡은 매장 전부의 합. 서버가 매장별로 준 `today` 를 더할 뿐, 화면이 계산을 지어내지 않는다. */
export function AgencyTodayCard({ rows }: { rows: StoreRow[] | null }) {
  const withToday = (rows ?? []).filter((r) => r.today)
  const sum = (k: 'todayRevenue' | 'todayOrders' | 'pending' | 'activeProducts') =>
    withToday.reduce((n, r) => n + (r.today?.[k] ?? 0), 0)
  const known = rows !== null && withToday.length > 0
  return (
    <div className="rounded-2xl bg-surface px-5 pt-5 pb-4" data-testid="agency-today-card">
      <p className="text-[13px] text-gray-500 dark:text-gray-400">오늘 매출{known && withToday.length > 1 ? ` · ${withToday.length}곳 합계` : ''}</p>
      {/* ⏳ 모르면 숫자를 지어내지 않는다 — 자리만 잡는다(0 으로 위장 금지). */}
      <p className="mt-1 text-[28px] font-bold tabular-nums leading-tight text-gray-900 dark:text-white min-h-[36px]">
        {known ? `${formatNumber(sum('todayRevenue'))}원` : rows === null ? '' : '—'}
      </p>
      <div className="mt-5 -mx-5 px-5 pt-3 grid grid-cols-3 border-t border-rule">
        {([['주문', 'todayOrders', '건'], ['확인 대기', 'pending', '건'], ['판매 중', 'activeProducts', '개']] as const).map(([label, k, unit], i) => (
          <div key={k} className={`text-center ${i > 0 ? 'border-l border-rule' : ''}`}>
            <p className="text-[12px] text-gray-500 dark:text-gray-400">{label}</p>
            <p className={`mt-1 text-[15px] font-medium tabular-nums ${k === 'pending' && sum('pending') > 0 ? 'text-brand-text' : 'text-gray-900 dark:text-white'}`}>
              {known ? `${formatNumber(sum(k))}${unit}` : '—'}
            </p>
          </div>
        ))}
      </div>
    </div>
  )
}
