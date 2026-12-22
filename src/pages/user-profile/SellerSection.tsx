/**
 * 🏪 마이 판매 섹션 — "내 가게" (2026-09-25, 설계 §14 단계 1~2)
 *   대표 확정: *"하는 것도 마이에서 하는걸로. 근데 필수적인 것들 선별해서"*
 *
 * ## 무엇이 여기 있나 (2026-09-26 §21 — 낱개 목록 → **묶음**)
 * 오늘 카드 + 사용처리 + 할 일(주문 확인) + **묶음 다섯**(주문 · 이용권 · 정산 · 매출 분석 · 가게).
 *
 * 종전엔 낱개 버튼 목록이었다(등록·환불·분석·출금 + 전체 도구). 도구가 늘 때마다 그 목록이
 * 길어지고, 끝은 **마이 안의 두 번째 사이드바**다 — 화면만 옮겼을 뿐 대시보드를 없앤 게 아니다.
 * 그래서 사장님이 실제로 생각하는 단위로 묶고 **화면 수를 고정**한다. 도구는 묶음 *안*에서 자란다.
 *
 * ## 할 일은 카드에, 현황은 묶음에
 * `PendingOrders`(확인 대기)만 카드에 남는다 — 그건 **눌러야 할 것**이다. 판매 중 목록은 현황이라
 * 이용권 묶음 안으로 들어갔다(그래서 `SellingList` 를 지웠다 — 같은 목록이 두 곳에 있으면 갈린다).
 *
 * ## 🔴 좌석과 화면이 어긋나지 않게
 * 좌석 토큰은 JWT 안에 `seller_id` 가 박혀 있어 가게를 바꾸면 통째로 바뀐다. 그래서 일감은
 * **좌석이 맞을 때만** 그리고, 쓰기는 보내기 직전에 좌석을 다시 확인한다(§15-3).
 *
 * ## 셀러가 아니면 아무것도 안 그린다
 * 좌석이 0곳이면 `null`. 진입점은 이름 옆 `SellerSwitchInline` 칩(`내 가게 등록`) 그대로다 —
 * 여기에 또 하나를 두면 **진입점이 둘**이 되고, 둘은 반드시 갈린다.
 *
 * ## 🥕 승인 전에도 보인다
 * `isSeatableStoreStatus` 가 대기·반려도 좌석을 열어 준다(당근 모델). 그래서 이 카드는
 * 상태를 **직접 말한다** — 노출·정산이 왜 아직인지 화면이 설명하지 않으면 사장님은 고장으로 읽는다.
 */
import { Suspense, lazy, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, ChevronRight, Loader2, Search } from 'lucide-react'
// 🎨 2026-09-28: 판매 도구의 뜻 아이콘. lucide 로 남긴 넷은 전부 **조작**이다(펼치기·이동·로딩·검색).
import {
  OrdersIcon, WonCoinIcon, TicketStubIcon, ChartIcon,
} from '@/components/icons/urdeal-icons'
import { QrScanIcon } from '@/components/icons/qr-scan-icon' // 32 그리드라 24 그리드 세트와 파일을 나눴다
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) } // 움직임 CSS 를 이 부품이 불러올 때 한 번 꽂는다 — 공유 모듈로 빼면 묶음기가 화면마다 청크를 하나 더 만든다(2026-11-02 실측)
injectMotionCss('ur-m-scansweep', `@keyframes ur-scan-sweep { from { transform: translateY(-120%); } to { transform: translateY(260%); } }.ur-scan-sweep { position: absolute; left: 0; right: 0; top: 0; height: 40%; pointer-events: none; background: linear-gradient(180deg, transparent, rgba(255,255,255,.28), transparent); transform: translateY(-120%); animation: ur-scan-sweep 1s cubic-bezier(.65,0,.35,1) .4s backwards; }@keyframes ur-store-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }.ur-store-in { animation: ur-store-in .3s cubic-bezier(.2,1,.3,1) backwards; }@media (prefers-reduced-motion: reduce){.ur-scan-sweep{display:none}.ur-store-in{animation:none!important}}`) // 🎬 2026-11-02 시안 마이 — 사용처리 칸에 스캐너 빛줄기 한 번 · 매장을 바꾸면 가게 줄이 새로 올라온다
import { formatNumber } from '@/utils/format'
import { currentSeatId, onSeatChange, switchSeat } from '@/lib/seller-seat'
import { clearMyReturn, withMyReturn } from '@/lib/seller-return'
import { toast } from '@/hooks/useToast'
import type { MyStoresState } from './useMyStores'
import { writeReservedHeight } from './seller-reserve'
import { storeStatusNote, useRecordSellerStatus } from './seller-section/store-status-note'
import { useSellerWork } from './seller-section/useSellerWork'
import { useToolDeepLink } from './seller-section/useToolDeepLink' // 🚪 대시보드 깊은 링크 → 시트(2026-10-12)
import { leaveAfterClose } from './seller-section/sheet-history'
import StoreThumb from './seller-section/StoreThumb'
import { StartStepsSlot, useStartStep } from './seller-section/start-step-slot' // 🚀 첫 손님 전 할 일 셋(2026-12-23)
import StoreNotifButton from './seller-section/StoreNotifications'
import { useAgencyPresence } from './useAgencyPresence' // 🗂️ 에이전시면 '정산' → '매장 정산'(2026-11-03)
import TodayRevenueCount from './seller-section/TodayRevenueCount' // 🎬 오늘 매출 0원부터 올라가기 — 숫자 한 칸만 다시 그린다(2026-11-04)
// 🧾 2026-09-28: 묶음 라벨·줄은 손님 쪽 목록과 **같은 부품**이다(`list-grammar`).
//   (종전엔 한 화면에 목록 문법이 두 벌 — 대표 *"허술해"* 의 실체 중 하나.)
import { LIST_PLATE_CLS, ROW_SHELL_CLS, ROW_LABEL_CLS, ListRow as ToolRow } from './list-grammar'

/**
 * ⏳ **시트는 전부 열 때 받는다** (2026-09-26 — 대표 *"로딩 속도를 줄이고"*).
 *
 * 종전엔 열세 시트를 전부 정적으로 import 했다. 그래서 마이를 여는 것만으로 **판매 화면 전부의
 * 코드를 받았다** — 실측 `UserProfilePage` 청크 221KB 중 **129KB(58%)가 셀러 전용**이었고,
 * 마이를 쓰는 사람 대다수는 판매를 안 한다(라이브 승인 셀러 9곳). 그 값을 그들이 치르고 있었다.
 *
 * `lazy` 로 가르면 각 시트가 **눌린 순간** 별도 청크로 내려온다. 시트는 이미 로딩 표시를 갖고
 * 있고(각자 `loading` 상태), 아래 `Suspense` 폴백은 `null` 이다 — 시트가 열리기 전엔
 * 배경 스피너를 띄우지 않는다(누른 직후 화면이 깜빡이는 것보다 낫다).
 */
const StoreSwitchSheet = lazy(() => import('./StoreSwitchSheet'))
const PendingOrders = lazy(() => import('./seller-section/PendingOrders')) // 확인할 주문이 있을 때만
const PayoutSheet = lazy(() => import('./seller-section/PayoutSheet'))
const AllToolsSheet = lazy(() => import('./seller-section/AllToolsSheet'))
const PinSheet = lazy(() => import('./seller-section/PinSheet'))
const BankSheet = lazy(() => import('./seller-section/BankSheet'))
const ToolPageSheet = lazy(() => import('./seller-section/ToolPageSheet'))
const VoucherNewSheet = lazy(() => import('./seller-section/VoucherNewSheet'))
export const SIMPLE_VOUCHER_NEW_PATH = '/store/first-voucher?again=1' // 사장님 '이용권 등록'의 기본 — 가입 때와 같은 한 화면(2026-12-21)
const MySalesSheets = lazy(() => import('./my-sales/MySalesSheets')) // 🧾 2026-11-03 마이용 판매 시트(시안 M1~M5)


/**
 * 마이 안에서 열리는 묶음·도구. 하나가 늘면 여기와 `openTool` 두 곳이 같이 바뀐다.
 *
 * 🧹 **2026-10-01 철거** — 손수 만든 폰 시트 일곱(`orders`·`vouchers`·`analytics`·`store`
 *   ·`partners`·`messages` + 그 안의 `refund`)이 내려갔다. 그 일들은 이제 `page`
 *   (`ToolPageSheet` = 대시보드 화면을 시트 안에서 그대로 렌더)로 열린다. 근거는 아래 §철거.
 *   남은 `withdraw`·`pin`·`bank`·`settlements` 는 **돈이 나가는 흐름**이라 별도 판단 대기다.
 */
type Tool = 'payout' | 'tools' | 'pin' | 'bank' | 'page' | 'voucherNew' | 'myVouchers' | 'myOrders' | 'myAnalytics'

/**
 * 🔀 **같은 일에 화면이 둘이 되지 않게** — 이 표에 있는 일은 손수 만든 시트로, 나머지는 `ToolPageSheet`(셀러 화면 그대로)로 연다.
 *   · 2026-10-01 철거: 손수 시트 일곱을 내렸다(430px 전수 측정에서 깨지지 않았다 — 결재 `archive/2026-09-28-my-stage2-sheet-teardown.md`).
 *   · 정산(`/seller/settlements`)만 남았다 — 셀러 돈은 매주 자동 정산이라 *"얼마가 언제 들어오나 · 계좌가 있나"* 만 답한다(`PayoutSheet`).
 *   · 🧾 2026-11-03 대표 *"이런 페이지들 너무 붕 떠보이잖아"* → *"마이 용으로 만들어야"* → *"좋다 다 해줘"*(시안 M1~M5):
 *     이용권·주문·매출 분석은 다시 **마이용 시트**(`my-sales/*`). "깨지지 않는다" 는 맞았지만 대표가 본 것은 머리·몸통 두 조각 ·
 *     흰 위 테두리 카드 · 빈 아래였다. 데이터·서버 호출은 셀러 화면과 **한 벌**이다(같은 훅·같은 캐시 키·`useOrderActions`).
 */
const COVERED_BY_SHEET: Record<string, Tool> = {
  '/seller/settlements': 'payout',
  '/seller/group-buy': 'myVouchers', '/seller/orders': 'myOrders', '/seller/analytics': 'myAnalytics', // 🧾 2026-11-03
}

/** ⚠️ 좌석은 **페이지가 한 번만** 묻고 내려 준다 — 여기서 또 부르면 같은 화면에 두 개의 진실이 생긴다. */
export default function SellerSection({ state }: { state: MyStoresState }) {
  const { stores, currentSellerId, loading, failed } = state
  // 🗂️ 2026-11-03 대표 확정 — 에이전시 화면엔 '에이전시 정산'(에이전시 몫)도 있어서, 이 판의 정산은 '매장 정산'(가게 매출)이라고 부른다.
  const agencyOn = useAgencyPresence().on
  const [sheetOpen, setSheetOpen] = useState(false)
  const [entering, setEntering] = useState(false)
  /** 열려 있는 판매 시트. 좌석이 바뀌면 시트는 스스로 닫는다(§15-3). */
  const [tool, setTool] = useState<Tool | null>(null)
  /**
   * 🪟 전체 도구에서 고른 화면. **대시보드 페이지를 그대로** 시트 안에 연다(`ToolPageSheet`).
   *   `title` 을 같이 들고 다니는 이유: 시트 머리 이름을 여기서 다시 짓지 않기 위해서다 —
   *   나브 색인이 정본이고, 두 벌이 되면 메뉴 이름과 시트 이름이 갈린다.
   */
  const [page, setPage] = useState<{ path: string; title: string } | null>(null)
  /**
   * ↩️ **그 화면을 어디서 열었나** — 닫을 때 돌아갈 곳이 다르다(2026-10-01 철거).
   *   전체 도구에서 골랐으면 그 목록으로 돌아와야 하고(도구를 하나 보고 다음을 보는 흐름),
   *   바로가기 줄에서 열었으면 **마이로** 닫힌다. 한쪽으로 고정하면 반드시 한쪽이 어색해진다.
   */
  const [pageFrom, setPageFrom] = useState<Tool | null>(null); const under = pageFrom ? 1 : 0 // 닫으면 돌아갈 창이 있다 — 뒤로가기 칸을 하나 더 둔다(FullPage)
  /**
   * 🪑 지금 토큰이 앉아 있는 좌석. **서버 응답이 아니라 토큰에서 읽는다** — 전환 직후에도 즉시 맞는다
   *   (`useMyStores` 의 `current_seller_id` 는 재조회 뒤에야 따라온다).
   */
  const seatId = useSyncExternalStore(onSeatChange, currentSeatId, () => null)

  /**
   * 지금 보고 있는 가게. 토큰이 앉아 있는 좌석이 목록에 있으면 그것, 아니면 첫 칸.
   * ⚠️ 여기서 토큰을 **새로 발급하지 않는다** — 마이를 여는 것만으로 남의 대시보드 세션을
   *   끊을 수 있다(`startDashboardSession`). 좌석 이동은 사람이 시트에서 고를 때만.
   */
  const store = useMemo(() => {
    if (stores.length === 0) return null
    return stores.find((s) => s.seller_id === currentSellerId) ?? stores[0]
  }, [stores, currentSellerId])

  const firstStore = useRef<number | null>(null) // 🎬 처음 보인 매장 — 다른 매장으로 바꿨을 때만 가게 줄이 새로 올라온다
  if (firstStore.current === null && store) firstStore.current = store.seller_id
  const seated = store != null && seatId === store.seller_id
  /** 좌석에 앉았을 때만 일감을 부른다(안 앉았으면 요청 0). 좌석이 어긋나면 안내하고 다시 부른다. */
  const work = useSellerWork(store?.seller_id ?? 0, seated, () => {
    toast.error('가게가 바뀌었어요. 목록을 다시 불러옵니다')
    // ⚡ 2026-10-06 — 상품 목록은 **아무도 안 받는다**. 첫 화면의 `판매 중 N개` 는
    //   `store.active_products`(1단계 응답)가 주고, 그 목록을 쓰던 시트는 10-01 철거로 사라졌다
    //   (`work.products` 소비처 0 — grep 확인). 종전엔 그 한 줄 때문에 상품 전체를 매번,
    //   그것도 좌석이 정해진 **뒤에** 받아 직렬 2단이었다.
  })

  /**
   * 🪑 사람이 누르는 순간에만 좌석에 앉는다(발급은 사용자 행동일 때만).
   * 경로의 id 가 아니라 **토큰**이 권한 근거다(§15-3 규칙 ③). 좌석이 이미 맞으면 발급도 안 한다.
   * @param to 주면 앉은 뒤 그 주소로 하드 진입(대시보드는 전역이 옛 매장을 캐싱하므로 — `StoreSwitcher` 와 같은 판단).
   */
  /**
   * 🪑 **좌석 맞추기 — 한 벌만 있다** (2026-10-01 철거와 함께 통합).
   *
   * 🩸 철거 때 `openPage` 가 `openTool` 의 이 블록을 **복사**했고 주입 검사가 바로 잡았다
   *   (*"주입 대상이 2곳 — 유일해야 한다"*). 고치려고 보니 `enterSeat` 에도 **세 번째 벌**이 있었다
   *   (선재 — 다만 좌석이 맞는데도 `entering` 을 켜는 차이가 있었다. 그건 없어지는 쪽이 맞다).
   *   같은 규칙이 여러 벌이면 한쪽만 고쳐지는 날이 온다 — 이 PR 이 없애려던 바로 그 클래스다.
   * @returns 열어도 되는가
   */
  async function ensureSeat(): Promise<boolean> {
    if (!store || entering) return false
    if (currentSeatId() === store.seller_id) return true
    setEntering(true)
    const ok = await switchSeat(store.seller_id, store.name).catch(() => false)
    setEntering(false)
    if (!ok) { toast.error('가게로 들어가지 못했습니다'); return false }
    return true
  }

  // 🎟️ 2026-12-21 화면 정리 6번: 등록은 한 화면으로. 옛 3단계(`VoucherNewSheet`)는 '더 자세히 등록하기'와 에이전시 좌석에 남는다.
  function openVoucherNew(from: Tool | null) { if (work.agencyScoped) { setPageFrom(from); setTool('voucherNew'); return } void enterSeat(SIMPLE_VOUCHER_NEW_PATH) }

  async function enterSeat(to?: string) {
    if (!(await ensureSeat())) return
    // ↩️ 표시를 달고 보낸다 — 계산대 맨 위에 "마이로 돌아가기" 띠가 뜬다(`StoreScanPage`). 2026-10-12 이후 여기로 오는 곳은 계산대뿐.
    if (to) leaveAfterClose(withMyReturn(to))
  }
  // ↩️ 마이에 도착했다 = 여정이 끝났다. 흔적을 지워야 다음 대시보드 방문에 띠가 안 남는다.
  useEffect(() => { clearMyReturn() }, [])

  /**
   * 🪑 **좌석이 바뀌면 열린 시트를 닫는다** (2026-10-01 철거와 함께 신설).
   *
   * 종전엔 손수 시트 **각자가** 이 일을 했다(`onSeatChange` + 자기 `onClose`). 그 시트들을
   * 내리면서 그 성질이 `ToolPageSheet` 에 없다는 것이 드러났다 — 대시보드 화면은 좌석 토큰으로
   * 스코프되지만, **열린 뒤에 좌석이 바뀌면** 가게 A 의 화면을 보며 가게 B 에 앉아 있게 된다.
   * ⇒ 자리를 한 곳으로 옮겨 **모든 시트**(page·withdraw·pin·bank·settlements)에 걸리게 했다.
   *
   * ⚠️ 첫 마운트에서 닫지 않는다 — `seatId` 는 첫 프레임에 이미 값이 있고, 그걸 '변화' 로 읽으면
   *   열자마자 닫힌다. 이전 값과 **다를 때만** 닫는다.
   * ⚠️ 이건 "쓰기를 막는" 장치가 아니다. 쓰기 직전 검증은 각 화면이 좌석 토큰으로 하고,
   *   서버도 토큰 스코프로 거른다. 이 효과는 **보고 있는 것과 앉아 있는 곳을 어긋나게 두지 않는** 것이다.
   */
  const lastSeatRef = useRef<number | null>(null)
  useEffect(() => {
    const prev = lastSeatRef.current
    lastSeatRef.current = seatId
    if (prev == null || prev === seatId) return
    setTool(null)
    setPage(null)
    setPageFrom(null)
  }, [seatId])

  /**
   * 📐 2026-09-30 — 이 구역의 **실제 높이**를 적어 둔다. 다음 방문의 첫 프레임이 그만큼을 비워 둬서
   * 손님 줄이 안 밀린다(대표 신고 *"2번째 이미지가 … 첫번째 이미지로 바뀌더라?"* — `SellerSectionLazy` 머리말).
   * ⚠️ 시트가 열린 상태의 높이를 적지 않으려고 **마운트/내용 변화 직후 한 프레임**만 잰다.
   */
  const rootRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const el = rootRef.current
    // ⏳ 껍데기(awaiting)의 높이는 적지 않는다 — 상태 안내문(`note`)이 빠져 있어 진짜보다 짧다.
    //   짧은 값을 적어 두면 다음 방문의 예약이 모자라 그만큼 또 밀린다.
    if (!el || !store) return
    const id = requestAnimationFrame(() => writeReservedHeight(el.offsetHeight))
    return () => cancelAnimationFrame(id)
  }, [stores.length, store?.seller_id, store?.status])

  useRecordSellerStatus(store?.status) // 🥕 유어애즈 메뉴 게이트용 심사 상태 기록(2026-10-12 대시보드 승인 배너에서 이전)
  const onWorkDone = () => { state.refetch() }

  /**
   * 🪑 판매 시트는 **좌석이 맞을 때만** 열린다 — 시트가 부르는 API 는 전부 좌석 토큰으로 스코프된다.
   *   안 맞으면 먼저 앉히고(사람이 누른 행동이다), 실패하면 열지 않는다.
   */
  async function openTool(which: Tool) {
    if (!(await ensureSeat())) return
    setTool(which)
  }

  /**
   * 🪟 **대시보드 화면을 시트로 연다** (2026-10-01 철거 — 손수 시트가 있던 자리).
   *   `openTool` 과 같은 좌석 규칙을 쓴다(그 화면들이 부르는 API 가 전부 좌석 토큰으로 스코프된다).
   *   ⚠️ 이름(`title`)을 여기서 짓지 않고 호출부가 넘긴다 — 나브 색인이 정본이고,
   *      두 벌이 되면 메뉴 이름과 시트 머리 이름이 갈린다.
   */
  async function openPage(path: string, title: string, from: Tool | null = null) {
    if (!(await ensureSeat())) return
    const covered = COVERED_BY_SHEET[path.split(/[?#]/)[0]]
    if (covered) { setPageFrom(from); setTool(covered); return }
    openRawPage(path, title, from)
  }
  /** 셀러 화면을 그대로 시트로(`ToolPageSheet`) — 마이용 시트의 깊은 화면도 이리로(닫으면 `from`). */
  function openRawPage(path: string, title: string, from: Tool | null = null) {
    setPage({ path, title })
    setPageFrom(from)
    setTool('page')
  }

  useToolDeepLink({ ready: !loading && store != null, seated, open: (p, own) => { if (own === 'voucherNew') { openVoucherNew(null); return } void openPage(p, '') } })

  const startStep = useStartStep(store) // 🚀 첫 손님 전이면 1~3, 아니면 null(원래 화면)

  // 좌석 0곳(= 셀러가 아님) · 실패 → 아무것도 그리지 않는다.
  //   실패를 0 으로 그리면 "오늘 매출 0원" 이라는 거짓말이 된다(머니 표면 룰).
  if (failed) return null
  if (!loading && !store) return null

  /**
   * ⏳ **기다리는 중에도 같은 자리를 차지한다** (2026-10-01 — 대표 *"저런 로딩이 발생되는 근본적인
   *   원인을 모두 없애줘"*).
   *
   * 09-30 의 처방은 *지난 렌더에서 잰 높이만큼 빈 칸*을 두는 것이었고, 그건 **재방문만** 고쳤다.
   * 하네스 전수 측정(2026-10-01, 19개 화면)에서 소비자 화면 중 **보이는 곳이 밀리는 건 여기 하나**였고,
   * 첫 방문은 여전히 `이동 29(보이는 곳 15) · +404px` 였다 — 대표가 찍은 바로 그 그림이다.
   *
   * ⇒ 빈 칸 대신 **이 구역의 진짜 마크업**을 그리고 **숫자만 비운다**(2026-09-16 `DealBalanceCard`
   *   가 잔액에 쓴 그 처방). 높이가 같은 CSS 에서 나오므로 디자인이 바뀌어도 저절로 따라온다 —
   *   마크업을 복제하지 않았으니 두 벌이 갈릴 자리도 없다.
   *
   * ⚠️ **0 을 적지 않는다.** 모르는 값과 0 은 다르고, 잠깐이라도 `0원` 을 보여 주면 매출이 있는
   *   사장님에게 "오늘 0원" 이라고 말하는 셈이다(머니 표면 룰). `invisible` 로 자리만 남긴다.
   * ⚠️ 기다리는 동안 **눌러도 아무 일도 안 일어난다** — 좌석·시트가 전부 `store` 를 요구한다.
   *   그래서 `pointer-events-none` 으로 아예 안 눌리게 한다(말없이 삼키는 탭을 만들지 않는다).
   *   흐리게(`opacity`) 하지는 않는다 — 도착 순간 화면이 또 한 번 바뀐다.
   *
   * ## 이 처방이 **못** 하는 것
   * - 상태 안내문(`note`, 승인 대기·반려)은 상태를 알아야 그릴 수 있어 껍데기에 없다. 그 매장은
   *   도착 순간 그 줄만큼(≈2줄) 밀린다 — 404 가 40 이 된 것이지 0 이 된 것은 아니다.
   * - 청크(`lazy`)가 오기 전 **첫 100ms 안팎**은 여전히 `SellerSectionLazy` 의 예약(첫 방문엔 0)이다.
   *   그 구간은 사람이 아직 읽기 전이고, 하네스의 첫 스냅(750ms)보다도 앞이라 측정에 안 잡힌다.
   *   **"첫 방문 0 밀림" 이라고 단정하지 말 것** — 측정이 못 본 구간이 있다.
   */
  const awaiting = !store
  /** 모르는 값의 자리. 글자는 있고 안 보인다 — 높이가 진짜와 같아진다. */
  const blank = (v: string) => (awaiting ? <span className="invisible">{v}</span> : v)

  const early = startStep === 1 || startStep === 2 // 아직 판 적이 없다 — 매출·주문·정산이 말할 것이 없다
  const note = storeStatusNote(store?.status, store?.cert_status)

  return (
    <div
      ref={rootRef}
      aria-busy={awaiting || undefined}
      className={`ur-content-medium lg:px-5 pt-4 ur-pc-card${awaiting ? ' pointer-events-none' : ''}`}
    >
      {/* 🔵 2026-09-29 (안 C) 구역 띠(`w-[3px] bg-brand`)를 걷었다 — 표시자는 판이 맡는다(강조색 자리는 셋뿐).
          ⚠️ 되살린다면 PC 는 음수 오프셋(`lg:-left-3`)이어야 한다 — 양수면 띠가 카드 안쪽을 세로로 관통한다(2026-09-28 실측). */}
      {/* 🏪 2026-10-31 (대표 확정 9번 **B안** — *"B로 해줘. 매장이 여러개라면?"* → 시안 확인 *"그래 그대로 해줘"*):
          구역 머리가 '내 가게' 제목 → **가게 머리줄** [사진 · 이름 ⌄ / 판매 중 N개 · 매장 N곳 · 가게 보기 ›].
          판·구분선을 걷은 화면에서 *"여기가 파는 쪽"* 을 말하는 표시자가 이 줄이다(누구 가게인지가 먼저 보인다).
          머리줄을 누르면 매장 고르기 창(`StoreSwitchSheet`) — 매장이 하나여도 연다(맨 아래 [+ 매장 추가]).
          ⚠️ 제목 글자는 화면에서 빠졌지만 읽기 도구를 위해 `sr-only` 로 남긴다. */}
      <h2 className="sr-only">내 가게</h2>
      <div className="flex items-center gap-3 mb-3 px-4">
        <button
          type="button"
          disabled={awaiting}
          onClick={() => setSheetOpen(true)}
          aria-label={awaiting ? undefined : `${store.name} — 매장 고르기`}
          className="flex-1 min-w-0 flex items-center gap-3 text-left active:opacity-70"
        >
          <StoreThumb src={store?.image ?? null} name={store?.name ?? ''} hidden={awaiting} />
          <span key={store?.seller_id} className={`min-w-0${firstStore.current !== null && firstStore.current !== store?.seller_id ? ' ur-store-in' : ''}`}>
            <span className="flex items-center gap-1 min-w-0">
              <span className="text-[16px] font-semibold text-gray-900 dark:text-white truncate">{blank(store?.name ?? '가게 이름')}</span>
              {!awaiting && stores.length >= 2 && <ChevronDown className="w-4 h-4 shrink-0 text-gray-500 dark:text-gray-400" aria-hidden="true" />}
            </span>
            <span className="block text-[13px] text-gray-500 dark:text-gray-400 tabular-nums truncate">
              {/* 판매 중 개수를 모르면 0 을 적지 않는다(모르는 것과 0 은 다르다) — 매장 수만 말한다. */}
              {blank([store?.active_products != null ? `판매 중 ${formatNumber(store.active_products)}개` : '', stores.length >= 2 ? `매장 ${stores.length}곳` : ''].filter(Boolean).join(' · ') || '\u00a0')}
            </span>
          </span>
        </button>
        {!awaiting && (
          <Link
            to={`/s/${encodeURIComponent(store.username || String(store.seller_id))}`}
            className="shrink-0 inline-flex items-center gap-1 text-[13px] font-medium text-brand-text active:opacity-70"
          >
            가게 보기<ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        )}
      </div>

      {/* 🔵 2026-09-29 (안 C) 판매 구역은 **판 하나**다(종전 흰 판 넷 — 폰 한 화면에 손님 메뉴가 0줄이었다). PC 도 같은 판이다. */}
      {/* 🎟️ 2026-10-25 (대표 확정 **안 G** — *"안 G로 하고, 이용권 등록 및 관리로 명칭 바꾸면 되잖아"*):
          **매일 누르는 둘은 판 밖 위에 나란히 두 칸**, 나머지는 위쪽(내 딜 · 이용권 · 쿠폰)과 **같은 목록 판**.
          종전엔 한 판 안에 [28px 오늘 숫자] [옅은 블루 QR 티켓] [진한 블루 줄] [줄 셋] 으로 모양이 넷,
          파란 면이 셋이었다(대표 *"분산되고 복잡해 보여"*).
          🔴 2026-10-10 의 *"사용처리와 등록은 달라도 티가 나야"* 는 그대로 지킨다 — 사용처리는 **진한 블루 칸**,
             등록은 **흰 칸**이다(파란 면은 이 구역에 하나뿐). */}
      {/* 🧱 두 칸과 판은 위쪽 판(내 딜 · 이용권 · 쿠폰)과 같은 16px 바깥 여백 안에 선다 — 렌더로 보니 화면 끝까지 붙어 있었다. */}
      <div className="px-4">
      {/* 🚀 2026-12-23 (대표 *"네 곳 다 실제 화면으로"*): 첫 손님 전에는 두 칸 대신 지금 할 일 하나. 매출·주문·정산 줄은 팔린 뒤(3단계)부터. */}
      {startStep ? (
        <StartStepsSlot key={store?.seller_id} step={startStep} busy={entering} storeName={store?.name ?? ''} shopPath={store ? `/s/${encodeURIComponent(store.username || String(store.seller_id))}` : '/'}
          onCreate={() => openVoucherNew(null)} onScan={() => { void enterSeat('/store/scan') }} />
      ) : (
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={entering}
          onClick={() => enterSeat('/store/scan')}
          className="relative overflow-hidden min-w-0 flex items-center gap-2 h-16 px-3 rounded-2xl bg-brand text-white text-left active:opacity-90 disabled:opacity-60"
        >
          <span aria-hidden="true" className="ur-scan-sweep" />
          {/* ⚠️ **어느 가게로 소각되는지는 좌석이 정한다** — 먼저 이 가게 좌석에 앉히고 보낸다(되돌릴 수 없다). */}
          <span className="shrink-0">
            {entering
              ? <Loader2 className="w-6 h-6 animate-spin" aria-hidden="true" />
              : <QrScanIcon size={28} aria-hidden="true" />}
          </span>
          <span className="min-w-0">
            <span className="block text-[15px] font-bold truncate">사용처리</span>
            <span className="block text-[12px] text-white/85 truncate">손님 QR 찍기</span>
          </span>
        </button>
        <button
          type="button"
          disabled={entering}
          onClick={() => openPage('/seller/group-buy', '이용권')}
          className="min-w-0 flex items-center gap-2 h-16 px-3 rounded-2xl bg-surface shadow-lift text-left active:opacity-70 disabled:opacity-60"
        >
          <span className="shrink-0 text-brand-text"><TicketStubIcon className="w-6 h-6" aria-hidden="true" /></span>
          <span className="min-w-0">
            {/* 📏 '등록 및 관리' 는 390px 에서 두 줄이 된다(시안 실측) — 가운뎃점으로 붙여 한 줄에 둔다. */}
            <span className="block text-[15px] font-bold text-gray-900 dark:text-white whitespace-nowrap truncate">이용권 등록·관리</span>
            {/* 오른쪽 값은 모르면 안 그린다 — 줄 높이는 같은 자리의 투명 글자가 잡는다(도착해도 안 밀린다). */}
            <span className={`block text-[12px] text-gray-500 dark:text-gray-400 tabular-nums truncate${store?.active_products == null ? ' invisible' : ''}`}>
              {store?.active_products != null && store.active_products > 0 ? `판매 중 ${formatNumber(store.active_products)}개` : '아직 0개'}
            </span>
          </span>
        </button>
      </div>
      )}

      <div className="mt-3">
      <div className={LIST_PLATE_CLS}>
        {startStep !== null && startStep > 1 && (
          <ToolRow icon={<TicketStubIcon className="w-[18px] h-[18px]" aria-hidden="true" />} label="이용권 등록·관리" busy={entering} onClick={() => openPage('/seller/group-buy', '이용권')} />
        )}
        {/* 🔢 오늘 = 매출 분석의 입구(2026-09-30 결정 승계). 큰 숫자 카드 → 줄의 오른쪽 값. 숫자가 0 이면 회색. */}
        {!early && (
        <button
          type="button"
          disabled={entering}
          onClick={() => openPage('/seller/analytics', '매출 분석')}
          className={`${ROW_SHELL_CLS} active:opacity-70 disabled:opacity-50`}
        >
          <span className="shrink-0 text-gray-500 dark:text-gray-400"><ChartIcon className="w-[18px] h-[18px]" aria-hidden="true" /></span>
          <span className={ROW_LABEL_CLS}>오늘 매출</span>
          <span className="shrink-0 text-[13px] text-gray-500 dark:text-gray-400 tabular-nums whitespace-nowrap">
            <span className={`text-[15px] font-bold ${(store?.today_revenue ?? 0) > 0 ? 'text-gray-900 dark:text-white' : 'text-gray-400 dark:text-gray-500'}`}>
              {awaiting ? <span className="invisible">{formatNumber(undefined)}</span> : <TodayRevenueCount value={store?.today_revenue} resetKey={store?.seller_id ?? null} />}
            </span>
            <span className={awaiting ? 'invisible' : ''}>원 · 주문 {formatNumber(store?.today_orders)}건</span>
          </span>
          <ChevronRight className="w-4 h-4 shrink-0 text-gray-400" aria-hidden="true" />
        </button>
        )}
        {note && (
          <p className="text-[13px] leading-[1.55] text-gray-500 dark:text-gray-400 px-4 py-3 border-b border-rule">
            {note}
          </p>
        )}
        {/* 🔔 판매 알림 — 머리의 알약이 줄로 내려왔다(같은 시트 · 같은 데이터). */}
        {awaiting ? (
          <div className={`${ROW_SHELL_CLS} invisible`} aria-hidden="true"><span className={ROW_LABEL_CLS}>판매 알림</span></div>
        ) : (
          <StoreNotifButton variant="row" currentSellerId={store.seller_id} onOpenPage={(p) => { void openPage(p, '') }} />
        )}
        {!early && (<>
        <ToolRow
          icon={<OrdersIcon className="w-[18px] h-[18px]" aria-hidden="true" />}
          label="주문"
          hint={work.orders.length > 0 ? `확인 대기 ${formatNumber(work.orders.length)}건` : '지난 주문 · 환불'}
          busy={entering}
          onClick={() => openPage('/seller/orders', '주문')}
        />
        <ToolRow
          icon={<WonCoinIcon className="w-[18px] h-[18px]" aria-hidden="true" />}
          label={agencyOn ? '매장 정산' : '정산'}
          hint="매주 자동 입금"
          busy={entering}
          onClick={() => openTool('payout')}
        />
        </>)}
        {/* 🧹 바로가기는 **하루에 몇 번 여는가**로 남긴다(2026-09-30 ⑥). 나머지는 `전체 도구` 가 같은 시트로 연다. */}
        <ToolRow
          icon={<Search className="w-[18px] h-[18px]" aria-hidden="true" />}
          label="전체 도구"
          hint="찾아서 바로 열기"
          busy={entering}
          onClick={() => openTool('tools')}
        />
      </div>
      {/* 🏠 2026-10-26 대표 *"참여권은 사장님 마이에서 갯수·차감 내역을 볼 수 있나"* — 생활 견적 업체만.
          판 밖의 별도 판이다: 판매 판은 줄 다섯이 상한(2026-09-30 ⑥ — 가드). 누르면 요청함·충전·내역(`/life/pro`). */}
      {store?.life_credits != null && (
        <div className={`${LIST_PLATE_CLS} mt-3`}>
          <ToolRow
            icon={<TicketStubIcon className="w-[18px] h-[18px]" aria-hidden="true" />}
            label="생활 요청 받기"
            hint={`참여권 ${formatNumber(store.life_credits)}장`}
            to="/life/pro"
          />
        </div>
      )}
      </div>
      </div>

      {/* 🧰 할 일 — 좌석에 앉아 있을 때만, 그리고 **확인 대기가 있을 때만** 그린다
          (`PendingOrders` 는 0건이면 `null` 이라 평소엔 판이 하나로 남는다).
          ⚠️ **마이를 여는 것만으로 좌석을 발급하지 않는다**(`startDashboardSession` 이 단일 세션을
          갱신해 다른 기기의 대시보드를 끊는다). 사람이 펼치는 순간에만 앉는다 —
          오늘 숫자는 좌석 없이도 보이므로, 앉지 않은 사람도 "볼 것" 은 다 본다. */}
      {/* 🪑 기다리는 중엔 **좌석 토큰**으로 가른다 — `seatId` 는 동기라 첫 프레임에 이미 안다.
          ⚠️ 이 줄이 없으면 껍데기가 늘 '주문 확인' 버튼(60px)을 그리고, 좌석에 앉은 사람은
             도착 순간 그 60px 이 사라지며 손님 줄이 위로 당겨진다(2026-10-01 실측 −60px —
             빈 칸 예약으로 이미 0 이던 **재방문까지** 나빠졌다). 측정이 그걸 잡았다. */}
      {(awaiting ? seatId != null : seated) ? (
        awaiting ? null : (
        <>
          {work.orders.length > 0 && <Suspense fallback={null}>
          <PendingOrders work={work} onDone={onWorkDone} />
          </Suspense>}
          {/* 🪑 2026-10-07 — "승인 대기" 와 "못 불러왔다" 는 다른 말이다. 종전엔 둘 다 후자로
              보였고(서버가 401 을 주던 시절엔 아예 셀러 로그인으로 튕겼다), 사장님은 자기가
              뭘 잘못한 줄 안다. 할 일이 **기다리는 것뿐**이라면 그렇게 말해야 한다. */}
          {work.pendingApproval ? (
            <p className="mt-2 px-4 text-[12px] text-gray-500 dark:text-gray-400">
              매장 승인 대기 중이에요 — 승인되면 주문이 여기에 보여요.
            </p>
          ) : work.agencyScoped ? (
            <p className="mt-2 px-4 text-[12px] text-gray-500 dark:text-gray-400" data-agency-scoped-note>
              에이전시로 들어와 있어 매장 주문은 사장님 화면에서만 보여요. 맡은 이용권은 아래 '전체 도구'에서 관리해요.
            </p>
          ) : work.failed && (
            /* 🩸 2026-12-20 현정 보고 — "잠시 후 다시 열어 주세요" 만으로는 무엇을 누를지 몰랐다. 바로 다시 부르는 버튼을 준다. */
            <p className="mt-2 px-4 text-[12px] text-gray-500 dark:text-gray-400">
              목록을 불러오지 못했어요.{' '}
              <button type="button" onClick={work.refetch} className="font-medium text-brand-text underline">다시 불러오기</button>
            </p>
          )}
        </>
        )
      ) : early ? null : (
        <button
          type="button"
          disabled={entering}
          onClick={() => enterSeat()}
          className="w-full flex items-center gap-2 mt-3 px-4 h-12 rounded-2xl bg-surface shadow-lift text-left active:opacity-70 disabled:opacity-50"
        >
          <span className="flex-1 min-w-0 text-[15px] font-medium text-gray-900 dark:text-white truncate">
            {awaiting ? <span className="invisible">주문 확인</span> : `주문 확인${store.pending > 0 ? ` ${formatNumber(store.pending)}건` : ''}`}
          </span>
          {entering
            ? <Loader2 className="w-4 h-4 shrink-0 animate-spin text-gray-400" aria-hidden="true" />
            : <ChevronRight className="w-4 h-4 shrink-0 text-gray-400" aria-hidden="true" />}
        </button>
      )}

      {/* ⏳ 시트는 전부 lazy 다 — 폴백이 `null` 인 이유는 머리말에 적었다(누른 직후 깜빡임 방지).
          시트 자신이 각자 로딩 표시를 갖고 있으므로 여기서 또 그리면 표시가 두 겹이 된다. */}
      {/* 🪟 판매 시트는 **가게를 알 때만** 존재한다 — 기다리는 중(껍데기)엔 `store` 가 null 이고,
          그 사이에는 열 수 있는 길도 없다(`pointer-events-none` + 모든 핸들러가 `!store` 가드). */}
      {store && (
      <Suspense fallback={null}>
      {/* 🧹 **2026-10-01 철거** — 여기 있던 손수 시트 일곱(주문·이용권·가게·환불·매출 분석
          ·소개 파트너·브랜드메시지)을 지웠다. 그 일들은 `page`(`ToolPageSheet`)로 열린다 =
          **대시보드가 쓰는 바로 그 화면**이 시트 안에서 그대로 렌더된다(복제 0).
          근거: 일곱을 430px 로 전수 측정해 가로스크롤·하드 클립·표 오버플로가 전부 0 이었다
          (결재 `2026-09-28-my-stage2-sheet-teardown.md` §측정 3차). 되돌리기는 revert 한 번. */}
      {/* 💰 2026-10-12 정산 = **매주 자동으로 들어오는 돈**(읽기 전용). 종전 `WithdrawSheet` 는 한 번도
          적립되지 않는 잔액(`seller_deal_balances`)으로 출금 신청을 받아 늘 0원이었다 — 진짜 돈은
          원장 → 주간 자동 정산(`payouts`)이고, 사장님이 할 일은 계좌 등록 하나다. */}
      {tool === 'payout' && (
        <PayoutSheet
          sellerId={store.seller_id}
          onClose={() => setTool(null)}
          onFixBank={() => setTool('bank')}
        />
      )}
      {/* 🔑 계좌 변경은 412(PIN)를 준다(서버가 계좌 탈취를 막는다) — 풀고 나면 **계좌로** 돌아온다. */}
      {tool === 'pin' && <PinSheet sellerId={store.seller_id} onClose={() => setTool(null)} onDone={() => setTool('bank')} />}
      {tool === 'bank' && (
        <BankSheet
          sellerId={store.seller_id}
          onClose={() => setTool(null)}
          onDone={() => setTool('payout')}
          onFixPin={() => setTool('pin')}
        />
      )}
      {tool === 'tools' && (
        <AllToolsSheet
          storeName={store.name}
          onClose={() => setTool(null)}
          onPick={(path, label, inSheet, own) => {
            // 🔀 손수 시트가 남은 일(= 돈 하나, `/seller/settlements`)이면 **그리로** — 같은 일에 화면이 둘이 되지 않게(위 표).
            const covered = COVERED_BY_SHEET[path]
            if (covered) { setTool(covered); return }
            // 🚪 계산대·등록은 대시보드가 아니라 **마이의 전용 길**로(`tool-pages.ts` `OWN_PATH`, 2026-10-12). 판정은 시트가
            //   넘긴다 — 여기서 `tool-pages` 를 읽으면 정적 의존이 되어 시트 청크가 마이에 붙는다. 나머지는 시트 안에서 열린다.
            if (own === 'scan') { setTool(null); enterSeat('/store/scan'); return }
            if (own === 'voucherNew') { openVoucherNew('tools'); return }
            if (inSheet) { setPage({ path, title: label }); setPageFrom('tools'); setTool('page'); return }
            // 🧭 2026-10-12 대시보드 삭제 — 시트로 못 여는 화면은 위 두 전용 길뿐이다(갈 대시보드 전체화면이 없다).
          }}
        />
      )}
      {tool === 'voucherNew' && <VoucherNewSheet under={under} onClose={() => { const back = pageFrom; setPageFrom(null); setTool(back) }} onCreated={() => { state.refetch(); setPage(null); setPageFrom(null); setTool('myVouchers') }} />}
      {/* 🧾 2026-11-03 마이용 판매 시트 — 닫으면 연 곳으로 · 깊은 화면(고치기·더 보기)·등록은 닫으면 이 시트로 돌아온다. */}
      {(tool === 'myVouchers' || tool === 'myOrders' || tool === 'myAnalytics') && (
        <MySalesSheets which={tool} under={under} onClose={() => { const back = pageFrom; setPageFrom(null); setTool(back) }}
          onDeep={(p, t, from) => openRawPage(p, t, from)} onNew={(from) => openVoucherNew(from)} />
      )}
      {/* ↩️ 닫으면 **전체 도구로** 돌아온다 — 도구를 하나 보고 다음 도구를 보는 흐름이 끊기지 않게. */}
      {tool === 'page' && page && (
        <ToolPageSheet
          path={page.path} under={under}
          title={page.title}
          onClose={() => { const back = pageFrom; setPage(null); setPageFrom(null); setTool(back) }}
          /* 🚪 안쪽이 셀러 밖(`/`·`/u/me` …)을 가리켰다 — 닫고 진짜로 보낸다(메모리 라우터엔 그 주소가 없어 빈 화면이 된다). */
          onLeave={(to) => { setPage(null); setPageFrom(null); setTool(null); leaveAfterClose(to) }}
        />
      )}

      {sheetOpen && (
        <StoreSwitchSheet currentSellerId={store.seller_id} summaries={stores} onClose={() => setSheetOpen(false)} />
      )}
      </Suspense>
      )}

      {/* ─ 구역 경계 (2026-09-28 이름 E) — 여기까지가 **파는 쪽**이고 아래는 손님 쪽이다.
          선을 이 컴포넌트 안에 두는 이유: 이 섹션은 좌석이 없거나 조회가 실패하면 `null` 을 돌려주는데,
          페이지가 `stores.length` 로 따로 판정해 선을 그리면 **위에 아무것도 없는 선**이 뜨는 날이 온다
          (판정이 두 곳이면 갈린다 — 이 레포가 반복해 당한 클래스). 같은 렌더에 붙여 두면 갈릴 수가 없다.
          🖥️ 2026-09-28 `lg:hidden`: PC 는 09-28 부터 **두 열**이라 손님 쪽이 아래가 아니라 **옆**에 있다.
             그 화면에서 이 선은 아무것도 가르지 않고 판매 열 끝에 뜬 유리선으로 보였다(하네스 실측). */}
      {/* 🔵 2026-09-29 (안 C): 구역 경계선을 걷었다 — 아래 구역이 **자기 24px 제목**으로 시작하므로
          선이 할 일이 없다(09-28 에는 손님 구역에 제목이 없어서 선이 그 경계를 대신했다). */}
    </div>
  )
}
