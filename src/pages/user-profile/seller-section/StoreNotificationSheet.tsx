/** 🔔 판매 알림 목록 — 줄을 누를 때만 받는다(2026-12-23, 마이 첫 화면 무게). 읽음·이동은 부모(`StoreNotifications`)가 한다. */
import { formatKSTShort } from '@/utils/date'
import Sheet from './Sheet'
import type { StoreNotification } from './StoreNotifications'

export default function StoreNotificationSheet({ items, failed, onRetry, unread, onClose, onPick, onReadAll }: {
  items: StoreNotification[] | null
  failed: boolean
  onRetry: () => void
  unread: number
  onClose: () => void
  onPick: (n: StoreNotification) => void
  onReadAll: () => void
}) {
  return (
    <Sheet title="판매 알림" onClose={onClose}>
      {items === null && failed ? (
        <div className="px-4 py-8 text-center">
          <p className="text-[15px] text-gray-700 dark:text-gray-200">알림을 불러오지 못했어요</p>
          <button type="button" onClick={onRetry} className="mt-3 text-[15px] font-medium text-brand-text">다시 불러오기</button>
        </div>
      ) : items === null ? (
        <p className="px-4 py-8 text-center text-[13px] text-gray-500 dark:text-gray-400">불러오는 중…</p>
      ) : items.length === 0 ? (
        <p className="px-4 py-8 text-center text-[13px] text-gray-500 dark:text-gray-400">아직 알림이 없어요.</p>
      ) : (
        <>
          {unread > 0 && (
            <div className="flex justify-end px-4 pt-3">
              <button type="button" onClick={onReadAll} className="text-[13px] font-medium text-brand-text">모두 읽음</button>
            </div>
          )}
          <ul className="divide-y divide-rule">
            {items.map((n) => (
              <li key={n.id}>
                <button type="button" onClick={() => onPick(n)} className="w-full flex gap-3 px-4 py-3 text-left active:bg-gray-50 dark:active:bg-[#1D1F29]">
                  <span aria-hidden="true" className={`mt-2 w-2 h-2 shrink-0 rounded-full ${n.isRead ? 'bg-transparent' : 'bg-brand'}`} />
                  <span className="min-w-0 flex-1">
                    <span className={`block text-[15px] truncate ${n.isRead ? 'font-medium text-gray-700 dark:text-gray-300' : 'font-bold text-gray-900 dark:text-white'}`}>{n.title}</span>
                    {n.message && <span className="mt-1 block text-[13px] text-gray-500 dark:text-gray-400 line-clamp-2">{n.message}</span>}
                    <span className="mt-1 block text-[12px] text-gray-400 dark:text-gray-500">
                      {n.storeName ? `${n.storeName} · ` : ''}{formatKSTShort(n.createdAt)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Sheet>
  )
}
