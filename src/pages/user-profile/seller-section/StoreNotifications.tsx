/**
 * 🔔 마이 판매 구역의 **판매 알림** (2026-10-12, 셀러 대시보드 제거 4단계 선행)
 *
 * 판매 알림(결제 확정 · 정산 · 승인 · 제안 …)은 대시보드 껍데기의 종에서만 보였다. 3단계에서 사장님을 마이로 보내면서
 * 그 종을 볼 길이 사라졌다 — 그래서 마이 '내 가게' 머리에 종을 하나 둔다. 서버는 **사람 기준**으로 앉을 수 있는
 * 매장 전부의 알림을 준다(`/api/seller/my-stores/notifications`) — 좌석이 없어도 읽힌다(마이를 여는 것만으로 좌석을
 * 발급하지 않는 규칙을 지킨다).
 *
 * 누르면 그 화면을 시트로 연다. ⚠️ **지금 보고 있는 가게의 알림만** 바로 연다 — 다른 가게 알림을 지금 좌석으로 열면
 * 그 화면은 **지금 가게의 데이터**를 보여 준다(좌석 토큰이 매장을 정한다). 다른 가게 알림은 **그 가게 좌석에 앉은 뒤** 연다
 * (2026-12-25 — 종전엔 "위에서 가게를 바꾼 뒤 열어 주세요" 라고만 했다). 좌석을 못 받으면 열지 않는다.
 */
import { leaveAfterClose } from './sheet-history'
import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import api from '@/lib/api'
import { toast } from '@/hooks/useToast'
import { notifTarget } from '@/lib/notif-target'
import { enterStoreSeat } from '@/utils/enter-store'
import { ChevronRight } from 'lucide-react'
import { MailIcon } from '@/components/icons/urdeal-icons'
import { ROW_SHELL_CLS, ROW_LABEL_CLS } from '../list-grammar'
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) } // 움직임 CSS 를 이 부품이 불러올 때 한 번 꽂는다 — 공유 모듈로 빼면 묶음기가 화면마다 청크를 하나 더 만든다(2026-11-02 실측)
injectMotionCss('ur-m-ring', `@keyframes ur-ring { 0%,100% { transform: none; } 20% { transform: rotate(14deg); } 40% { transform: rotate(-12deg); } 60% { transform: rotate(8deg); } 80% { transform: rotate(-4deg); } }.ur-ring { animation: ur-ring .6s ease-in-out; transform-origin: 50% 10%; }@media (prefers-reduced-motion: reduce){.ur-ring{animation:none!important}}`)
injectMotionCss('ur-m-popin', `@keyframes ur-popin { 0% { opacity: 0; transform: scale(.5); } 70% { opacity: 1; transform: scale(1.1); } 100% { opacity: 1; transform: none; } }.ur-popin { animation: ur-popin .4s cubic-bezier(.3,1.3,.5,1) both; }@media (prefers-reduced-motion: reduce){.ur-popin{animation:none!important}}`)

const StoreNotificationSheet = lazy(() => import('./StoreNotificationSheet')) // 목록은 누를 때 받는다

export interface StoreNotification {
  id: number
  sellerId: number
  storeName: string | null
  type: string
  title: string
  message: string | null
  link: string | null
  isRead: boolean
  createdAt: string
}

export const STORE_NOTIF_PATH = '/api/seller/my-stores/notifications'

/** 링크 판정은 마이·콘솔 공용 — `@/lib/notif-target`. */
export { notifTarget }

/** 🧾 판 안의 **목록 줄**이다(`판매 알림 · 새 알림 N ›`, 2026-10-25 안 G). 그 전의 알약 모양은 아무도 안 써서 지웠다(2026-12-23). */
export default function StoreNotifButton({ currentSellerId, onOpenPage }: {
  /** 지금 보고 있는 가게 — 이 가게 알림만 바로 연다. */
  currentSellerId: number
  onOpenPage: (path: string) => void
}) {
  const [items, setItems] = useState<StoreNotification[] | null>(null)
  const [unread, setUnread] = useState(0)
  const [open, setOpen] = useState(false)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    setFailed(false)
    try {
      const r = await api.get(STORE_NOTIF_PATH, { params: { limit: 30 } })
      setItems(r.data?.data?.items ?? [])
      setUnread(Number(r.data?.data?.unread) || 0)
    } catch { setFailed(true) } // 못 불러온 것을 '새 알림 없음' 이라고 말하지 않는다
  }, [])

  useEffect(() => { void load() }, [load])

  async function markRead(ids: number[] | 'all') {
    try {
      await api.post(`${STORE_NOTIF_PATH}/read`, ids === 'all' ? { all: true } : { ids })
      setItems((prev) => prev?.map((n) => (ids === 'all' || ids.includes(n.id) ? { ...n, isRead: true } : n)) ?? prev)
      setUnread((u) => (ids === 'all' ? 0 : Math.max(0, u - ids.length)))
    } catch { /* 다음에 다시 열면 맞춰진다 */ }
  }

  async function pick(n: StoreNotification) {
    if (!n.isRead) void markRead([n.id])
    const t = notifTarget(n.link)
    if (!t) return
    if (t.kind === 'go') { leaveAfterClose(t.path); return }
    if (n.sellerId !== currentSellerId) {
      if (await enterStoreSeat(n.sellerId)) leaveAfterClose(t.path)
      else toast.error(`${n.storeName ?? '이 가게'} 화면을 열지 못했어요. 위에서 가게를 고른 뒤 다시 눌러 주세요`)
      return
    }
    setOpen(false)
    onOpenPage(t.path)
  }

  return (
    <>
        <button
          type="button"
          onClick={() => { setOpen(true); if (failed) void load() }}
          aria-label={unread > 0 ? `판매 알림 ${unread}건` : '판매 알림'}
          className={`${ROW_SHELL_CLS} active:opacity-70`}
        >
          {/* 🎬 2026-11-02 시안 B2: 새 알림이 있으면 봉투가 한 번 흔들리고 숫자가 톡 뜬다(값이 바뀔 때마다 key 로 다시). */}
          <span key={`m${unread}`} className={`shrink-0 text-gray-500 dark:text-gray-400 ${unread > 0 ? 'ur-ring' : ''}`}><MailIcon className="w-[18px] h-[18px]" aria-hidden="true" /></span>
          <span className={ROW_LABEL_CLS}>판매 알림</span>
          {/* 🔵 새 알림이 있을 때만 블루 — 0 이면 회색 '새 알림 없음'(0 을 잉크로 굵게 쓰지 않는다). 아직 모르면 안 그린다. */}
          {items !== null && (
            unread > 0
              ? <span key={`n${unread}`} className="ur-popin shrink-0 text-[13px] font-medium text-brand-text tabular-nums">새 알림 {unread > 99 ? '99+' : unread}</span>
              : <span className="shrink-0 text-[13px] text-gray-500 dark:text-gray-400">새 알림 없음</span>
          )}
          <ChevronRight className="w-4 h-4 shrink-0 text-gray-400" aria-hidden="true" />
        </button>
      {open && (
        <Suspense fallback={null}>
          <StoreNotificationSheet items={items} failed={failed} onRetry={() => { void load() }} unread={unread} onClose={() => setOpen(false)} onPick={(n) => { void pick(n) }} onReadAll={() => { void markRead('all') }} />
        </Suspense>
      )}
    </>
  )
}
