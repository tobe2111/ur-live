import { ListEmpty } from '@/components/ui/list-empty'
import { useNavigate } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import api from '@/lib/api'
import { useTranslation } from '@/lib/i18n-lite'
import SEO from '@/components/SEO'
import NotifDays from '@/components/notifications/NotifDays'
import { ListLoadError } from '@/components/ui/list-load-error'
import BrandLoader from '@/components/brand/BrandLoader'
import SubPageHeader from '@/components/ui/sub-page-header'
import { NOTIF_CLS, NOTIF_COPY, NOTIF_PULL_PATH } from '@/shared/notifications-page' // 🔔 2026-11-10 서버 첫 화면(worker/utils/notifications-first-screen.ts)과 같은 클래스·문구
import { toast } from '@/hooks/useToast'
import { openNotif } from '@/lib/open-notif'
import { useNotifications, useMarkAllNotificationsRead, useMarkNotificationRead } from '@/hooks/queries/useNotifications'
// 🎬 2026-11-02 시안 7차 "새 알림 들어옴"(대표 "7차도 다 해주고") — 화면을 열어 둔 사이 새로 온 알림만 위에서 미끄러져 들어온다(처음 목록은 안 움직인다).
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) } // 움직임 CSS 를 이 부품이 불러올 때 한 번 꽂는다 — 공유 모듈로 빼면 묶음기가 화면마다 청크를 하나 더 만든다(2026-11-02 실측)
injectMotionCss('ur-m-noti', `@keyframes ur-noti-in { from { opacity: 0; transform: translateY(-14px); } to { opacity: 1; transform: none; } }.ur-noti-new { animation: ur-noti-in .4s cubic-bezier(.2,1,.3,1) backwards; }@media (prefers-reduced-motion: reduce){.ur-noti-new{animation:none!important}}`)

export default function NotificationsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  // 🛡️ 2026-06-01 Tier2: 수동 페칭 → React Query. 읽음 처리 시 벨 배지(unreadCount) 자동 갱신.
  const { data: firstPage = [], isLoading: loading, isError, refetch } = useNotifications()
  // 🏁 2026-06-12 (감사 🟢 — 50개 고정): '더 보기' 페이지네이션. 첫 페이지는 기존 RQ 훅
  //   (캐시/벨 동기 보존), 추가분만 로컬 append — 훅/캐시 동작 불변(additive).
  const [extra, setExtra] = useState<typeof firstPage>([])
  const [hasMore, setHasMore] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const notifications = [...firstPage, ...extra.filter(e => !firstPage.some(f => f.id === e.id))]
  const seenIds = useRef<Set<string | number> | null>(null)
  useEffect(() => {
    if (!notifications.length) return
    const set = seenIds.current ?? new Set<string | number>()
    for (const n of notifications) set.add(n.id)
    seenIds.current = set
  })
  // 더 불러오기로 아래에 붙는 옛 알림은 '새 알림' 이 아니다 — 첫 페이지(최신)에서 처음 보는 것만.
  const isNewNoti = (id: string | number) => seenIds.current != null && !seenIds.current.has(id) && firstPage.some(f => f.id === id)
  async function loadMore() {
    if (loadingMore) return
    setLoadingMore(true)
    try {
      const r = await api.get(`/api/social/notifications?limit=50&offset=${notifications.length}`)
      const rows = (r.data?.data || []) as typeof firstPage
      setExtra(prev => [...prev, ...rows])
      setHasMore(Boolean(r.data?.has_more) && rows.length > 0)
    } catch { setHasMore(false) } finally { setLoadingMore(false) }
  }
  const markAllMut = useMarkAllNotificationsRead()
  const markReadMut = useMarkNotificationRead()
  const error = isError ? t('notifications.loadError') : ''

  // 🎬 2026-11-02 13차 ② — '모두 읽음' 을 누른 순간만 파란 점이 위에서부터 차례로 꺼진다(하나씩 읽을 땐 바로).
  const [cascade, setCascade] = useState(false)
  function markAllRead() {
    setCascade(true)
    window.setTimeout(() => setCascade(false), 1400)
    markAllMut.mutate(undefined, {
      onError: () => toast.error(t('notifications.markAllReadFailed', { defaultValue: '읽음 처리에 실패했습니다' })),
    })
  }

  /**
   * 🎬 2026-11-03 18차 ⑤ — **당겨서 새로고침**: 맨 위에서 아래로 당기면 목록이 고무줄처럼 늘어나며 동그라미가 돌고,
   *   충분히 당겼다 놓으면 새로 불러온다. 이 화면에 있는 동안만 브라우저 자체 당겨서 새로고침(안드로이드)을 끈다(둘이 겹치지 않게).
   *   동작 줄이기면 안 한다.
   */
  const pullRef = useRef<HTMLDivElement | null>(null)
  const pullInd = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const el = pullRef.current, ind = pullInd.current
    if (!el || !ind) return
    try { if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return } catch { return }
    const root = document.documentElement, prevOb = root.style.overscrollBehaviorY
    root.style.overscrollBehaviorY = 'contain'
    let y0: number | null = null, d = 0, busy = false
    const set = (r: number) => { el.style.transform = r ? `translateY(${r}px)` : ''; ind.style.opacity = String(Math.min(1, r / 56)); ind.style.transform = `translateY(${r * 0.5}px) rotate(${r * 4}deg)` }
    const start = (e: TouchEvent) => { if (busy || window.scrollY > 0) return; y0 = e.touches[0].clientY; d = 0; el.style.transition = '' }
    const move = (e: TouchEvent) => { if (y0 == null) return; d = Math.max(0, e.touches[0].clientY - y0); set(Math.min(90, d * 0.45)) }
    const end = () => {
      if (y0 == null) return
      y0 = null
      el.style.transition = 'transform .3s cubic-bezier(.2,1,.3,1)'
      if (Math.min(90, d * 0.45) >= 56) {
        busy = true; el.style.transform = 'translateY(48px)'; ind.classList.add('animate-spin')
        Promise.resolve(refetch()).finally(() => { busy = false; ind.classList.remove('animate-spin'); set(0) })
      } else set(0)
    }
    el.addEventListener('touchstart', start, { passive: true })
    el.addEventListener('touchmove', move, { passive: true })
    el.addEventListener('touchend', end)
    el.addEventListener('touchcancel', end)
    return () => {
      root.style.overscrollBehaviorY = prevOb
      el.removeEventListener('touchstart', start); el.removeEventListener('touchmove', move)
      el.removeEventListener('touchend', end); el.removeEventListener('touchcancel', end)
    }
  }, [refetch, loading])

  // 🛡️ 2026-07-03: min-h-screen(100vh) → min-h-[100dvh] — 인앱/웹뷰 하단 네비 실종 방지(룰 #8, /vouchers 와 동일).
  return (
    <div className={NOTIF_CLS.root}>
      <SEO title={t('notifications.seoTitle', { defaultValue: '알림 - 유어딜' })} description={t('notifications.seoDesc', { defaultValue: '새로운 알림을 확인하세요' })} url="/notifications" noindex />
      {/* ← 2026-10-19: 마이 하위 화면 공용 머리줄. '모두 읽음' 은 안 읽은 게 있을 때만(누를 것이 없으면 안 선다). */}
      <SubPageHeader fallback="/"
        title={t('notifications.title', { defaultValue: NOTIF_COPY.title })}
        backLabel={t('notifications.back', { defaultValue: NOTIF_COPY.back })}
        wideSides
        right={notifications.some(n => !n.is_read) ? (
          <button type="button" onClick={markAllRead} className={NOTIF_CLS.markAll}>{t('notifications.markAllRead', { defaultValue: NOTIF_COPY.markAllRead })}</button>
        ) : null}
      />

      <div className={NOTIF_CLS.wrap}>
      <div ref={pullInd} aria-hidden="true" className={NOTIF_CLS.pullInd}>
        <svg viewBox="0 0 24 24" className={NOTIF_CLS.pullIcon} fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><path d={NOTIF_PULL_PATH} /></svg>
      </div>
      <div ref={pullRef} className={NOTIF_CLS.list}>
        {loading ? (
          <BrandLoader />
        ) : error ? (
          <ListLoadError title="알림을 불러오지 못했어요" onRetry={() => refetch()} className="py-20" />
        ) : notifications.length === 0 ? (
          // 🦦 2026-10-09 (대표 확정 시안 ⑤-a "모두 해줘"): 빈 알림함 = 갸웃하는 유달이 + 할 일 하나.
          //   종 아이콘은 "알림이 없다" 만 말하고 끝났다 — 무엇을 하면 소식이 오는지와 그 입구를 준다.
          <ListEmpty mood="notFound" title={t('notifications.empty')} desc={t('notifications.emptyDesc')} cta={{ label: t('notifications.emptyCta', { defaultValue: '내 주변 이용권 보기' }), to: '/' }} />
        ) : (
          <div>
            {/* 🔔 2026-12-26 — 날짜로 묶고 시각만 오른쪽에. 읽은 줄을 흐리게 하던 것은 뺐다(지난 소식도 읽는 글이다 — 새 것은 점이 말한다). */}
            <div className="py-3">
              <NotifDays stagger={cascade} onPick={(id) => {
                const n = notifications.find((x) => x.id === id)
                if (!n) return
                if (!n.is_read) markReadMut.mutate(n.id)
                void openNotif(n, navigate).then((ok) => { if (!ok) toast.error('화면을 열지 못했어요. 잠시 뒤 다시 눌러 주세요') })
              }} rows={notifications.map((n) => ({ id: n.id, title: n.title, sub: n.message, at: n.created_at, fresh: !n.is_read, className: isNewNoti(n.id) ? 'ur-noti-new' : undefined }))} />
            </div>
            {hasMore && notifications.length >= 50 && (
              <button onClick={loadMore} disabled={loadingMore}
                className="w-full py-4 text-[15px] font-medium text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white disabled:opacity-50">
                {loadingMore ? t('common.loading', { defaultValue: '불러오는 중…' }) : t('notifications.loadMore', { defaultValue: '더 보기' })}
              </button>
            )}
          </div>
        )}
      </div>
      </div>
    </div>
  )
}
