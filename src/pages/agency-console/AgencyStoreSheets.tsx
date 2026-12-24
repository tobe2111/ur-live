/**
 * 🪟 매장 고르기 · 맡김 요청 — 누를 때만 받는 창 둘(2026-12-24). 첫 화면이 안 쓰는 코드라 `AgencyStoresPanel` 에서 떼어냈다(실행 비용 검사).
 */
import type { ReactNode } from 'react'
import { Check } from 'lucide-react'
import Sheet from '@/pages/user-profile/seller-section/Sheet'
import type { StoreRow } from './agency-stores-model'

export function StorePickerSheet({ rows, pickedId, total, hintOf, onPick, footer, onClose }: {
  rows: StoreRow[]; pickedId?: number; total: string; hintOf: (r: StoreRow) => string; onPick: (sellerId: number) => void; footer: ReactNode; onClose: () => void
}) {
  return (
    <Sheet title="맡은 매장" onClose={onClose}>
      {total && <p className="px-4 pt-3 text-[13px] text-gray-500 dark:text-gray-400 tabular-nums">{total}</p>}
      <ul>
        {rows.map((r) => {
          const hint = hintOf(r)
          const on = r.sellerId === pickedId
          return (
            <li key={r.linkId}>
              <button
                type="button"
                aria-current={on || undefined}
                onClick={() => { onPick(r.sellerId); onClose() }}
                className="flex min-h-[56px] w-full items-center gap-3 px-4 text-left active:bg-gray-50 dark:active:bg-white/5"
              >
                <span className={`min-w-0 flex-1 truncate text-[15px] ${on ? 'font-bold text-gray-900 dark:text-white' : 'font-medium text-gray-700 dark:text-gray-200'}`}>{r.name}</span>
                {hint && <span className="shrink-0 text-[13px] text-gray-500 dark:text-gray-400 tabular-nums">{hint}</span>}
                <Check className={`h-4 w-4 shrink-0 text-brand-text ${on ? '' : 'invisible'}`} aria-hidden="true" />
              </button>
            </li>
          )
        })}
      </ul>
      {footer}
    </Sheet>
  )
}

export function StoreRequestsSheet({ rows, canManage, busyId, onAct, onClose }: {
  rows: StoreRow[]; canManage: boolean; busyId: number | null; onAct: (r: StoreRow, kind: 'accept' | 'decline') => void; onClose: () => void
}) {
  return (
    <Sheet title="맡김 요청" onClose={onClose}>
      {rows.length === 0 ? (
        <p className="px-4 py-8 text-center text-[13px] text-gray-500 dark:text-gray-400">기다리는 요청이 없어요.</p>
      ) : (
        <ul className="divide-y divide-rule">
          {rows.map((r) => (
            <li key={r.linkId} className="flex min-h-[64px] flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-medium text-gray-900 dark:text-white">{r.name}</p>
                <p className="text-[13px] text-brand-text">수락하면 운영을 시작해요</p>
              </div>
              {canManage ? (
                <div className="flex gap-2">
                  <button type="button" disabled={busyId === r.linkId} onClick={() => onAct(r, 'decline')}
                    className="h-9 rounded-full px-3 text-[13px] font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/10 disabled:opacity-50">거절</button>
                  <button type="button" disabled={busyId === r.linkId} onClick={() => onAct(r, 'accept')}
                    className="h-9 rounded-full bg-brand px-4 text-[13px] font-medium text-white disabled:opacity-50">수락</button>
                </div>
              ) : (
                <span className="text-[12px] text-gray-500 dark:text-gray-400">관리자가 수락하면 열려요</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  )
}
