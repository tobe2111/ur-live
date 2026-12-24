import { leaveAfterClose } from '@/pages/user-profile/seller-section/sheet-history'
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { confirmDialog } from '@/components/ui/confirm-dialog'
import { toast } from '@/hooks/useToast'
import { formatNumber } from '@/utils/format'
import { currentSeatId } from '@/lib/seller-seat'
import { readToolParam } from '@/lib/seller-deep-link'
import { notifTarget } from '@/lib/notif-target'
import { agencyRequest, enterAgencyStore, isMyAgencySeat } from './agency-api'
import type { AgencyNotification } from './AgencyNotificationsSheet'
import { useAgencyStores, type StoreRow } from './agency-stores-model'
import AgencyStorePlate from './AgencyStorePlate'
import { ROLE_MAP_PX, roleMapUnseen } from './AgencyRoleMap'
import { ListRow, SECTION_TITLE_CLS } from '@/pages/user-profile/list-grammar'
import { readReservedHeight, writeReservedHeight } from '@/pages/user-profile/seller-reserve'
import { MailIcon, StoreIcon } from '@/components/icons/urdeal-icons'

const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) }
// 🎬 매장을 바꾸면 목록에서 아래에 있던 매장은 오른쪽에서, 위에 있던 매장은 왼쪽에서 들어온다 — 다른 매장으로 '옮겨 갔다' 는 것이 보인다.
injectMotionCss('ur-m-agstore', `@keyframes ur-ag-next { from { transform: translateX(28px); opacity: 0; } to { transform: none; opacity: 1; } }@keyframes ur-ag-prev { from { transform: translateX(-28px); opacity: 0; } to { transform: none; opacity: 1; } }.ur-ag-next { animation: ur-ag-next .34s cubic-bezier(.2,.8,.2,1) both; }.ur-ag-prev { animation: ur-ag-prev .34s cubic-bezier(.2,.8,.2,1) both; }@media (prefers-reduced-motion: reduce) { .ur-ag-next, .ur-ag-prev { animation: none; } }`)

/** 🚀 매장 0곳 첫 화면(2026-11-04 안 A) — 그 상태일 때만 받는다(첫 화면 실행 비용 예산). */
// 📊 누를 때만 받는다 — 창 부품(판매 숫자·탭·줄)이 첫 화면에서 같이 실행됐다(실행 비용 실측 405 → 453KB, 2026-12-24).
const AgencySalesSheet = lazy(() => import('./AgencySalesSheet'))
const AgencyNotificationsSheet = lazy(() => import('./AgencyNotificationsSheet'))
const StorePickerSheet = lazy(() => import('./AgencyStoreSheets').then((m) => ({ default: m.StorePickerSheet })))
const StoreRequestsSheet = lazy(() => import('./AgencyStoreSheets').then((m) => ({ default: m.StoreRequestsSheet })))
const AgencyGettingStarted = lazy(() => import('./AgencyGettingStarted').then((m) => ({ default: m.AgencyGettingStarted })))

/**
 * 🏢 에이전시 콘솔 본문 — 대표 확정 **안 A** (2026-10-12 · *"A안으로 해줘. 이건 PC버전도 중요해"*)
 *
 * - **폰**: [매장 영입 링크 보내기] → [맡은 매장 · 매장 고르기 칩] → 그 매장의 판 → [에이전시] 줄(맡김 요청 · 직원 · 매장 대신 등록).
 * - **PC**: 왼쪽 칸 = 맡은 매장 목록 + 에이전시 줄, 오른쪽 칸 = 고른 매장의 판(넓게).
 *   같은 DOM 을 순서(`order-*`)만 바꿔 쓴다 — 두 벌로 그리면 한쪽만 고쳐지는 날이 온다.
 *
 * 종전엔 매장마다 [운영하기] 를 눌러 **셀러 대시보드로** 들어갔다. 이제 판의 도구가 그 화면을
 * 시트로 바로 연다(`AgencyStorePlate`). 대시보드 껍데기를 지우기 위한 단계다.
 */
const STORE_STATUS_HINT: Record<string, string> = {
  pending: '유어딜 승인 대기',
  rejected: '유어딜 승인 반려',
  suspended: '이용 정지',
}

/**
 * 목록 한 줄의 오른쪽 짧은 값 — 상태가 먼저, 그다음 오늘 매출.
 * ✂️ 2026-12-24 '확인 대기 N' 은 뺐다 — 배송 주문 수라 사장님만 처리할 수 있는데 파란 글씨로 떠서 할 일처럼 보였다.
 */
export function storeRowHint(r: StoreRow): string {
  if (r.storeStatus && STORE_STATUS_HINT[r.storeStatus]) return STORE_STATUS_HINT[r.storeStatus]
  return r.today ? `오늘 ${formatNumber(r.today.todayRevenue)}원` : ''
}

/** 맡은 매장이 둘 이상일 때만 말하는 오늘 합계. 하나도 못 셌으면 빈 글자 — 0 으로 지어내지 않는다. */
export function todayTotal(active: StoreRow[]): string {
  const known = active.filter((r) => r.today)
  if (active.length < 2 || known.length === 0) return ''
  return `오늘 모두 ${formatNumber(known.reduce((n, r) => n + (r.today?.todayRevenue ?? 0), 0))}원`
}

/** 잰 값이 없을 때(처음 온 기기)의 매장 판 높이. */
const PLATE_FIRST_PX = 204
type AgencySheet = 'picker' | 'requests' | 'notifs' | 'sales' | null

export function AgencyStoresPanel({ onExpired, staffId, agencyRows, trailingRows, stacked = false, toolParam, ownSellerIds, mineSlot, onStoresReady }: {
  onStoresReady?: () => void
  /**
   * 🏪 2026-12-07 에이전시 직원 피드백 *"제 프로필 눌렀을 때 바로 휴일도로 안 넘어가서 좀 불편"* — 폰 '에이전시' 탭은
   *   이 사람의 '내 가게' 판이 맨 위였고, 고른 맡은 매장(휴일도)은 그 아래로 한 화면 밀려 있었다. 이제 **고른 매장 판이
   *   먼저**, 내 가게 판이 그다음, 에이전시 할 일·관리가 마지막이다. (한 칸 `stacked` 에서만 — 같은 order 값이면 DOM 순서.)
   */
  mineSlot?: ReactNode
  onExpired: () => void
  /**
   * 🧩 2026-11-02 대표 *"에이전시 계정 안에 저 업체들이 종속되는 형태잖아? 근데 왜 따로 노는 형태인거지?"* —
   *   마이(손님)에서는 이 사람이 운영자로 맡은 매장이 이미 위 '내 가게' 판에 있다. 에이전시가 맡은 매장이
   *   **전부** 그 안에 있으면 이 판(매장 고르기 + 매장 판)을 그리지 않는다 — 같은 매장이 두 번 그려졌다
   *   (그래서 '이용권 등록·관리' 도 두 번). 하나라도 밖에 있으면 종전대로 그린다.
   */
  ownSellerIds?: number[]
  /**
   * 🏠 2026-10-26 마이 안 — 마이의 PC 칸은 좁아서 두 칸(목록 300px + 판)을 못 담는다.
   *   켜면 PC 에서도 폰처럼 한 칸(판 → 에이전시 줄, 매장은 고르기 칩)으로 그린다.
   */
  stacked?: boolean
  /** 에이전시 줄 맨 끝(매장 초대 다음) — 마이에서는 '에이전시 로그아웃'. */
  trailingRows?: ReactNode
  /** 깊은 링크 쿼리 이름 — 마이에서는 `atool`(`?tool=` 은 사장님 판이 쓴다). */
  toolParam?: string
  /** 좌석이 '내 것' 인지 판정하는 직원 id(`isMyAgencySeat`). */
  staffId: number
  /** 에이전시 구역의 나머지 줄(직원 · 에이전시 정보) — 시트는 그 줄의 주인(페이지)이 연다. */
  agencyRows?: ReactNode
}) {
  const { rows, pending, active, picked, pick, canManage, error, load } = useAgencyStores(onExpired)
  /** 응답 전(rows null)에도 숨긴다 — 내 가게가 있으면 대개 같은 매장이라, 그렸다 지우면 아래가 통째로 튄다. */
  const coveredByMine = !!ownSellerIds && ownSellerIds.length > 0 && !error
    && (rows === null || active.every((r) => ownSellerIds.includes(r.sellerId)))
  /** 🚀 운영 중 매장이 0곳인 관리자에게는 빈 줄 대신 **첫 매장 맡기** 하나를 세운다(2026-11-04 안 A). 첫 매장이 연결되면 원래 화면으로. */
  const firstRun = !error && rows !== null && active.length === 0 && canManage
  const [sheet, setSheet] = useState<AgencySheet>(null)
  /** 🎬 사람이 매장을 바꾼 방향. 처음 그릴 때는 비어 있다(움직이지 않는다). */
  const [slide, setSlide] = useState('')
  function choose(id: number) {
    const from = active.findIndex((r) => r.sellerId === picked?.sellerId)
    const to = active.findIndex((r) => r.sellerId === id)
    if (from !== to) setSlide(to > from ? 'ur-ag-next' : 'ur-ag-prev')
    setOpenPath(null)
    pick(id)
  }
  // 📐 2026-12-23 매장이 오기 전엔 지난번에 잰 높이만큼 자리를 잡는다 — 작은 '불러오는 중…' 이 큰 판으로 바뀌며 아래가 통째로 밀렸다(밀림 0.54).
  const plateRef = useRef<HTMLElement | null>(null)
  const [reserved] = useState(() => readReservedHeight('agency') || PLATE_FIRST_PX + (roleMapUnseen() ? ROLE_MAP_PX : 0))
  useEffect(() => {
    if (rows === null || error) return
    onStoresReady?.()
    const save = () => { if (plateRef.current) writeReservedHeight(plateRef.current.offsetHeight, 'agency') }
    const id = requestAnimationFrame(save)
    // 역할 그림을 닫거나 다시 열면 판 높이가 바뀐다 — 그때마다 다시 적어야 다음 방문의 자리가 맞는다.
    const ro = typeof ResizeObserver === 'undefined' || !plateRef.current ? null : new ResizeObserver(save)
    if (ro && plateRef.current) ro.observe(plateRef.current)
    return () => { cancelAnimationFrame(id); ro?.disconnect() }
  }, [rows, error, picked?.sellerId, onStoresReady])
  // 🗑️ 2026-11-03 대표 *"마이페이지에 에이전시 측에서 볼 때 위젯 코드 만드는 홈페이지에 넣기는 빼줘"* —
  //   '홈페이지에 넣기' 줄과 그 줄이 쓰던 번호(`readAgencyProfile().agency.id`)를 걷었다. 위젯 자체(`/embed`)는 그대로다.
  const [busyId, setBusyId] = useState<number | null>(null)
  /**
   * 🚪 깊은 링크(`/agency?tool=/seller/orders`) — 대시보드 껍데기가 에이전시 직원을 이리로 보낸다
   *   (`sellerEntryRedirect`). 좌석 토큰이 가리키는 매장을 고르고 그 화면을 시트로 연다.
   *   ⚠️ **좌석을 새로 받지 않는다** — 이 직원의 그 매장 좌석이 이미 있을 때만 연다. 아니면(다른 직원 좌석 ·
   *   내려놓은 매장 · 목록 실패) 주소에서 지우고 **매장을 고르라고 말한다**. 2026-10-12 까지는 대시보드로
   *   되돌렸는데(`dash=1`) 대시보드는 지웠다 — 매장 판에서 그 화면을 다시 열면 된다.
   */
  const [deepPath] = useState(() => readToolParam(window.location.search, toolParam))
  const [openPath, setOpenPath] = useState<string | null>(null)
  /** 같은 화면을 다시 열 때도 판이 새로 서게(판의 열린 시트는 마운트 때 정해진다). */
  const [openNonce, setOpenNonce] = useState(0)
  /** 🔔 판매 알림 — 대시보드 껍데기의 종이 하던 일(2026-10-12). 콘솔을 열 때 한 번 받는다. */
  const [notifs, setNotifs] = useState<AgencyNotification[] | null>(null)
  const [notifUnread, setNotifUnread] = useState(0)
  /** 📊 판매 내역 시트의 매장(판의 버튼 · 판매 알림이 연다). */
  const [salesFor, setSalesFor] = useState<{ sellerId: number; name: string } | null>(null)
  useEffect(() => {
    void agencyRequest<{ data: { items: AgencyNotification[]; unread: number } }>('/notifications?limit=30').then((r) => {
      if (!r.ok) { setNotifs([]); return }
      setNotifs(r.data.data?.items ?? [])
      setNotifUnread(Number(r.data.data?.unread) || 0)
    })
  }, [])
  async function readNotifs(ids: number[] | 'all') {
    const r = await agencyRequest('/notifications/read', { method: 'POST', body: ids === 'all' ? { all: true } : { ids } })
    if (!r.ok) return
    setNotifs((prev) => prev?.map((n) => (ids === 'all' || ids.includes(n.id) ? { ...n, isRead: true } : n)) ?? prev)
    setNotifUnread((u) => (ids === 'all' ? 0 : Math.max(0, u - ids.length)))
  }
  /**
   * 알림을 누르면 그 매장을 고르고 화면을 시트로 연다. **좌석은 이 클릭에서만** 받는다(사람의 행동) —
   *   이미 이 직원의 그 매장 좌석이면 다시 받지 않는다.
   */
  async function openNotif(n: AgencyNotification) {
    if (!n.isRead) void readNotifs([n.id])
    // 📊 판매 알림(2026-10-24) — 그 매장의 우리 판매 내역을 연다. 좌석이 필요 없다(직원 토큰으로 본다).
    if (n.type === 'agency_sale') {
      const store = active.find((r) => r.sellerId === n.sellerId)
      if (!store) { toast.error('지금 맡고 있지 않은 매장 알림이에요.'); return }
      pick(store.sellerId)
      setSalesFor({ sellerId: store.sellerId, name: store.name })
      setSheet('sales')
      return
    }
    const t = notifTarget(n.link)
    if (!t) return
    if (t.kind === 'go') { leaveAfterClose(t.path); return }
    const store = active.find((r) => r.sellerId === n.sellerId)
    if (!store) { toast.error('지금 맡고 있지 않은 매장 알림이에요.'); return }
    if (!isMyAgencySeat(store.sellerId, staffId)) {
      const r = await enterAgencyStore(store.sellerId, store.name)
      if (!r.ok) { toast.error(r.error); return }
    }
    setSheet(null)
    pick(store.sellerId)
    setOpenPath(t.path)
    setOpenNonce((x) => x + 1)
  }
  /** 한 번만 쓴다 — 다른 매장을 골랐다 돌아와도 시트가 다시 열리지 않게. */
  const deepDone = useRef(false)
  useEffect(() => {
    if (!deepPath || deepDone.current) return
    if (!error && rows === null) return
    deepDone.current = true
    const seat = currentSeatId()
    const target = error ? undefined : active.find((r) => r.sellerId === seat)
    try {
      const q = new URLSearchParams(window.location.search); q.delete(toolParam ?? 'tool')
      window.history.replaceState(window.history.state, '', q.toString() ? `${window.location.pathname}?${q}` : window.location.pathname)
    } catch { /* 무해 — 새로고침이 시트를 한 번 더 열 뿐 */ }
    if (!target || !isMyAgencySeat(target.sellerId, staffId)) {
      toast.error('알림 속 화면을 열 매장에 들어가 있지 않아요. 아래에서 매장을 골라 다시 열어 주세요.')
      return
    }
    pick(target.sellerId)
    setOpenPath(deepPath)
  }, [deepPath, rows, error, active, staffId, pick])

  async function act(row: StoreRow, path: 'accept' | 'decline' | 'release') {
    if (path !== 'accept') {
      const message = path === 'decline'
        ? `${row.name} 사장님의 요청을 거절할까요?`
        : `${row.name} 운영을 내려놓을까요? 직원 모두가 이 매장에 들어갈 수 없게 돼요.`
      if (!(await confirmDialog({ message, danger: true }))) return
    }
    setBusyId(row.linkId)
    const r = await agencyRequest(`/stores/${row.linkId}/${path}`, { method: 'POST' })
    setBusyId(null)
    if (!r.ok) { toast.error(r.data.error || '처리하지 못했어요.'); load(); return }
    toast.success(r.data.message || '처리했어요.')
    if (path === 'release') setSheet(null)
    load()
  }

  /** 할 일은 **있을 때만** 줄로 선다 — '없음 · 없음' 이 늘 서 있으면 무엇을 하라는 건지 헷갈린다(2026-12-22). */
  const hasNotifs = !!notifs && notifs.length > 0
  const todoRows = (
    <>
      {pending.length > 0 && <ListRow
        icon={<StoreIcon className="h-[18px] w-[18px]" aria-hidden="true" />}
        label="맡김 요청"
        hint={`새 요청 ${pending.length}`}
        accent
        onClick={() => setSheet('requests')}
      />}
      {hasNotifs && <ListRow
        icon={<MailIcon className="h-[18px] w-[18px]" aria-hidden="true" />}
        label="판매 알림"
        hint={notifUnread > 0 ? `새 알림 ${notifUnread}` : undefined}
        accent={notifUnread > 0}
        onClick={() => setSheet('notifs')}
      />}
    </>
  )
  const total = todayTotal(active)
  const releaseButton = (cls: string) => canManage && picked ? (
    <button
      type="button"
      disabled={busyId === picked.linkId}
      onClick={() => { void act(picked, 'release') }}
      className={`${cls} min-h-[44px] px-4 text-[13px] text-gray-500 dark:text-gray-400 active:opacity-70 disabled:opacity-50`}
    >
      {picked.name} 운영 내려놓기
    </button>
  ) : null

  return (
    <div className={stacked ? 'flex flex-col gap-5' : 'mt-2 flex flex-col gap-5 lg:flex-row lg:items-start lg:gap-5'}>
      {/* ── 왼쪽(PC) / 아래(폰) ─────────────────────────────── */}
      <div className={stacked ? 'order-2' : firstRun ? 'order-2 w-full lg:max-w-[560px]' : 'order-2 lg:order-1 lg:w-[300px] lg:shrink-0'}>
        <nav aria-label="맡은 매장" className={stacked || firstRun ? 'hidden' : 'hidden lg:block pt-2 mb-8'}>
          <h2 className={`px-4 ${SECTION_TITLE_CLS}`}>맡은 매장</h2>
          {total && <p className="mt-1 px-4 text-[13px] text-gray-500 dark:text-gray-400 tabular-nums">{total}</p>}
          <div className="mt-3 flex flex-col gap-1">
            {active.map((r) => {
              const hint = storeRowHint(r)
              const on = picked?.sellerId === r.sellerId
              return (
                <button
                  key={r.linkId}
                  type="button"
                  aria-current={on || undefined}
                  onClick={() => choose(r.sellerId)}
                  className={`flex min-h-[56px] flex-col items-start justify-center gap-1 rounded-xl px-4 py-2 text-left ${
                    on ? 'bg-brand-tint' : 'hover:bg-gray-50 dark:hover:bg-white/5'
                  }`}
                >
                  <span className={`w-full truncate text-[15px] ${on ? 'font-bold text-gray-900 dark:text-white' : 'font-medium text-gray-700 dark:text-gray-200'}`}>{r.name}</span>
                  {hint && <span className="text-[12px] text-gray-500 dark:text-gray-400 tabular-nums">{hint}</span>}
                </button>
              )
            })}
            {rows !== null && active.length === 0 && <p className="px-4 text-[13px] text-gray-400 dark:text-gray-500">아직 없어요</p>}
          </div>
        </nav>

        {firstRun && (
          <Suspense fallback={<div className="h-[340px]" aria-hidden="true" />}>
            <AgencyGettingStarted pendingCount={pending.length} onRequests={() => setSheet('requests')} />
          </Suspense>
        )}
        <h2 className={`mb-1 px-4 ${firstRun ? 'mt-8 ' : ''}${SECTION_TITLE_CLS}`}>에이전시</h2>
        <div className="ur-my-flat" data-testid="agency-rows">
          {!firstRun && todoRows}
          {agencyRows}
        </div>
        {trailingRows}
      </div>

      {/* 🏪 내 가게 판 — 고른 매장 판(같은 order-1, DOM 이 앞) 바로 아래. 아래 섹션 뒤에 둔다. */}
      {/* ── 오른쪽(PC) / 위(폰) — 고른 매장의 판 ──────────────────── */}
      <section ref={plateRef} style={rows === null && !error ? { minHeight: reserved } : undefined} aria-label={picked ? `${picked.name} 판매` : '맡은 매장'} className={`${coveredByMine || firstRun ? 'hidden' : stacked ? 'order-1 min-w-0' : 'order-1 lg:order-2 min-w-0 flex-1'}`}>
        {/* 🔗 2026-11-02 대표 확정 버튼 ① — 매장 영입 입구는 **마이 머리** 하나다(`AgencyInviteButton`).
            종전엔 이 자리에 큰 카드 + 빈 칸 안 버튼으로 두 번 있었다. ('홈페이지에 넣기' 줄은 2026-11-03 대표 지시로 걷었다.) */}
        <div className="flex min-h-[34px] items-center gap-2 px-4">
          {/* 🖥️ PC 는 매장 이름이 제목이다(왼쪽 목록이 고르기를 맡는다). 폰은 '맡은 매장' + 고르기 칩. */}
          {!stacked && <h2 className={`hidden lg:block min-w-0 truncate ${SECTION_TITLE_CLS}`}>{picked?.name ?? '맡은 매장'}</h2>}
          <h2 className={`${stacked ? '' : 'lg:hidden '}${SECTION_TITLE_CLS}`}>맡은 매장</h2>
          <div className="flex-1" />
          {active.length > 0 && picked && (
            <button
              type="button"
              onClick={() => setSheet('picker')}
              className={`${stacked ? '' : 'lg:hidden '}inline-flex max-w-[64%] items-center gap-1 py-2 text-[13px] font-medium text-gray-500 dark:text-gray-400 active:opacity-70`}
            >
              <span className="truncate">{picked.name}</span>
              {active.length >= 2 && <span className="shrink-0">· {active.length}곳</span>}
              <ChevronDown className="h-3 w-3 shrink-0" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="mt-3">
          {error ? (
            <div className="px-4 py-2">
              <p className="text-[15px] text-gray-700 dark:text-gray-200">{error}</p>
              <button type="button" onClick={load} className="mt-5 h-10 rounded-xl bg-brand px-4 text-[15px] font-medium text-white">다시 시도</button>
            </div>
          ) : rows === null ? (
            // 글자 대신 올 모양 — 파란 버튼 자리 + 줄 둘.
            <div className="px-4" role="status" aria-label="불러오는 중" data-testid="agency-plate-loading">
              <div className="h-[52px] animate-pulse rounded-2xl bg-wash" />
              {[0, 1].map((i) => <div key={i} className="mt-5 h-6 w-3/5 animate-pulse rounded-lg bg-wash" />)}
            </div>
          ) : picked ? (
            // 🔑 매장이 바뀌면 판을 새로 세운다 — 열려 있던 시트·좌석 대기 상태가 다음 매장으로 새지 않게.
            <div key={picked.sellerId} className={slide}>
              <AgencyStorePlate
                key={`${picked.sellerId}:${openPath ?? ''}:${openNonce}`}
                store={picked}
                staffId={staffId}
                initialPath={openPath && picked.sellerId === currentSeatId() ? openPath : undefined}
                onOpenSales={() => { setSalesFor({ sellerId: picked.sellerId, name: picked.name }); setSheet('sales') }}
                onChanged={load}
              />
            </div>
          ) : (
            <div className="px-4 py-2">
              <p className="text-[15px] font-medium text-gray-900 dark:text-white">아직 운영 중인 매장이 없어요</p>
              {/* 관리자는 여기 오지 않는다(위 '첫 매장 맡기') — 직원이 보는 말이다. */}
              <p className="mt-1 text-[13px] text-gray-500 dark:text-gray-400">관리자가 매장을 배정하면 여기에 떠요.</p>
            </div>
          )}
        </div>

        {/* 🖥️ PC 는 매장 고르기 창이 없어(왼쪽 목록) 여기 남는다. 폰은 그 창 맨 아래 — 가끔 쓰는 되돌리기 어려운 일이라 첫 화면에 늘 세우지 않는다. */}
        {!stacked && <div className="hidden lg:block mt-3">{releaseButton('')}</div>}
      </section>
      {mineSlot && <div className="order-1 min-w-0" data-testid="agency-mine-slot">{mineSlot}</div>}

      <Suspense fallback={null}>
        {sheet === 'picker' && (
          <StorePickerSheet rows={active} pickedId={picked?.sellerId} total={total} hintOf={storeRowHint} onPick={choose}
            footer={releaseButton('block w-full border-t border-rule text-left')} onClose={() => setSheet(null)} />
        )}
        {sheet === 'requests' && (
          <StoreRequestsSheet rows={pending} canManage={canManage} busyId={busyId} onAct={(r, kind) => { void act(r, kind) }} onClose={() => setSheet(null)} />
        )}
        {sheet === 'sales' && salesFor && <AgencySalesSheet sellerId={salesFor.sellerId} storeName={salesFor.name} onClose={() => setSheet(null)} />}
        {sheet === 'notifs' && (
          <AgencyNotificationsSheet
            items={notifs}
            unread={notifUnread}
            onPick={(n) => { void openNotif(n) }}
            onReadAll={() => { void readNotifs('all') }}
            onClose={() => setSheet(null)}
          />
        )}
      </Suspense>
    </div>
  )
}
