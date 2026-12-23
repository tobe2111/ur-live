/**
 * 🪟 **셀러 화면 전부가 마이 시트 안에서 — 라우트 표를 그대로 렌더한다** (2026-09-26)
 *   대표: *"드물게 하는 일도 일단 마이로 하고, 대시보드는 쓸 필요없게끔 하자"*
 *
 * ## 🔴 손으로 적은 지도를 버렸다 — 왜
 * 첫 판은 `주소 → 화면 모듈` 36줄을 손으로 적었다. 두 가지를 못 했다:
 *   ① **파라미터 화면**(`/seller/products/:id/edit`)은 주소를 미리 적을 수 없다. id 를 아는 건 목록뿐이다.
 *   ② 시트 안 목록이 `navigate()` 하면 **마이가 통째로 그 주소로 떠났다** — 시트만 닫히는 게 아니다.
 *      "저장하면 목록으로" 같은 마무리가 있는 화면은 열 때마다 마이 밖으로 나갔다.
 *
 * ⇒ **`MemoryRouter` 안에 실제 라우트 표(`SellerRoutes()`)를 넣는다.** 그러면
 *   · 모든 셀러 주소가 열린다(파라미터 포함) — 지도가 필요 없다. **라우트 표가 지도다.**
 *   · 시트 안 `<Link>`·`navigate()` 가 **시트 안에서** 움직인다(마이는 그대로 있다).
 *   · 화면은 여전히 **대시보드가 쓰는 바로 그 파일**이다. 복제 0.
 *   · 손으로 적은 목록이 없으니 **낡을 수도 없다**(드리프트 0).
 *
 * ## 🔙 뒤로가기 = 한 단계 (2026-12-22)
 * 안에서 두 화면 들어갔으면 두 번 눌러야 나간다. 안쪽 라우터의 자리(`InnerBridge`)를 `FullPage` 가 브라우저 이력에 맞춘다.
 * 종전엔 칸 하나로 묶어서 숙소 목록 → 숙소에서 뒤로가기를 누르면 목록이 아니라 마이로 나갔다.
 *
 * ## 🚪 셀러 밖으로 나가려 하면 진짜로 나간다
 * 안쪽 화면이 `/`·`/u/me` 처럼 셀러 밖을 가리킬 수 있다. 메모리 라우터엔 그 주소가 없으므로
 * 그대로 두면 **빈 화면**이 된다. `*` 로 받아서 시트를 닫고 바깥 라우터로 보낸다.
 *
 * ## 🏝️ 라이트 섬이 **주석이 아니라 클래스**여야 하는 이유
 * 대시보드 화면은 규칙상 `dark:` 가 금지돼 있다(라이트 고정). 마이는 다크를 지원한다. 그대로 넣으면
 * 전역 `.dark input`(특이도 0,5,1)이 흰 폼 위에 흰 글자를 만든다 — 2026-09-03 지도 검색창이
 * 정확히 그 사고였고 그때도 주석(`light-fixed`)은 달려 있었다.
 *
 * ## ⚠️ 이 시트가 못 하는 것 (정직하게)
 * - **폰용으로 다시 그리지 않았다.** 안에 들어간 것은 PC 폭을 전제로 만든 화면이다. 열리고
 *   동작하지만 손으로 만든 시트만큼 폰에 맞진 않다 — 그게 다음 일(UI 정리)이다.
 * - 안쪽에서 `window.location.assign()` 을 쓰는 화면은 여전히 통째로 이동한다(라우터 밖이다).
 */
import { Suspense, useCallback, useContext, useEffect, useRef, useState } from 'react'
import {
  MemoryRouter, Route, Routes, useLocation,
  UNSAFE_LocationContext, UNSAFE_NavigationContext, UNSAFE_RouteContext,
} from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import ErrorBoundary from '@/components/ErrorBoundary'
import { SellerEmbedProvider } from '@/shared/seller-embed'
import { SellerRoutes } from '@/routes/seller.routes'
import FullPage from './FullPage'
import { HOME_LIKE, STORE_SCAN_PATH } from '@/lib/seller-deep-link'
import { tabOnly } from './tool-pages'
import { ensureDashStrings } from '@/i18n'
import { useSellerNavModel } from '@/components/seller-layout/useSellerNavModel'
import { SELLER_TAB_GROUPS } from '@/components/seller/seller-tab-groups'

const TAB_TITLES = [
  ...SELLER_TAB_GROUPS.flatMap((g) => g.tabs.map((tab) => ({ path: tab.path, label: tab.fallback }))),
  // 메뉴에서 내려갔지만(휴면 숨김) 알림·마이 행으로 여전히 열리는 화면 — 묶음째 빠져 '판매 도구' 로 떨어졌다(2026-12-21 미리보기).
  //   이름은 탭 묶음의 fallback 과 같은 말이다(seller-tab-groups.ts 숙소·예약 · seller-nav 상품).
  { path: '/seller/stays', label: '숙소' },
  { path: '/seller/stays/bookings', label: '숙소 예약' },
  { path: '/seller/products', label: '상품' },
  { path: '/seller/experience-campaigns', label: '체험단' },
  { path: '/seller/review-verifications', label: '후기 인증' },
  // 2026-12-23 세 역할 화면 전수 점검 — 머리가 '판매 도구'·'상품' 이라 지금 무엇을 하는 화면인지 알 수 없던 곳들.
  { path: '/seller/products/new', label: '상품 등록' },
  { path: '/seller/products/quick', label: '빠른 공구' },
  { path: '/seller/inventory', label: '재고' },
  { path: '/seller/notify-followers', label: '단골에게 알림' },
  { path: '/seller/prospects', label: '매장 영입' },
  { path: '/seller/ledger', label: '돈 들어온 기록' },
  { path: '/seller/2fa', label: '2단계 인증' },
  { path: '/seller/profile', label: '로그인과 보안' },
]

const UNKNOWN_TITLE = '판매 도구'

/** 번호가 들어간 화면 — 접두로는 목록 이름이 나온다. */
const NUMBERED_TITLES: Array<[RegExp, string]> = [
  [/^\/seller\/products\/\d+\/edit$/, '고치기'],
  [/^\/seller\/products\/\d+\/booking-slots$/, '예약 시간'],
]

/**
 * 🚪 머리 이름을 못 받았을 때(대시보드 깊은 링크로 열린 경우 — 2026-10-12) 나브 색인에서 찾는다.
 *   정확히 같은 주소 → 가장 긴 접두(`/seller/products/12/edit` → 상품) → '판매 도구'.
 *   ⚠️ 이름을 여기서 새로 짓지 않는다 — 색인이 정본이다(메뉴 이름과 시트 이름이 갈리지 않게).
 */
export function titleForPath(items: { path: string; label: string }[], path: string): string {
  const base = path.split(/[?#]/)[0]
  const exact = items.find((it) => it.path === base)
  if (exact) return exact.label
  const numbered = NUMBERED_TITLES.find(([re]) => re.test(base))
  if (numbered) return numbered[1]
  // 🏠 2026-12-21 — 대시보드 홈(`/seller`)은 접두로 쓰지 않는다. 쓰면 색인에 없는 **모든** 셀러 화면
  //   (숙소·숙소 예약·상품…)의 머리가 '대시보드' 가 됐다(미리보기 실측 — 대시보드는 2026-10-12 에 없어졌다).
  const prefix = items
    .filter((it) => !HOME_LIKE.has(it.path) && base.startsWith(`${it.path}/`))
    .sort((a, b) => b.path.length - a.path.length)[0]
  return prefix ? prefix.label : UNKNOWN_TITLE
}

/**
 * 🔌 **바깥 라우터와의 줄을 끊는다** — 이게 없으면 시트는 열리는 순간 터진다 (2026-09-28).
 *
 * ## 무슨 일이 있었나
 * ```
 * Error: You cannot render a <Router> inside another <Router>.
 * ```
 * 앱은 `BrowserRouter` 로 감싸여 있는데(`App.tsx`) 이 시트가 그 **안에** `MemoryRouter` 를 또 넣는다.
 * react-router v6 은 중첩 라우터를 금지한다 — 그래서 `ToolPageSheet` 는 **한 번도 동작한 적이 없었다.**
 * 아무도 몰랐던 이유: 이 경로를 지키던 시험이 전부 텍스트 가드라 "배선이 있는가" 만 봤고,
 * 프로덕션 빌드는 `drop_console: true` + react-router 의 메시지 제거로 화면에 `Error` 만 남았다.
 *
 * ## 왜 컨텍스트를 끊는가 (다른 길을 안 고른 이유)
 * - `<Routes location={…}>` 로 중첩을 피할 수는 있다. 그런데 그러면 안쪽 `navigate()`·`<Link>` 가
 *   **바깥 라우터를 움직인다** — 마이가 통째로 그 주소로 떠난다. 2026-09-26 이 `MemoryRouter` 를
 *   고른 이유가 정확히 그 문제였다. 고치려다 그 문제를 도로 불러오는 셈이다.
 * - 별도 React 루트로 띄우면 격리는 완전하지만 QueryClient·테마·i18n 을 다시 얹어야 하고,
 *   그 이음매가 새 사고 자리가 된다.
 * ⇒ **줄만 끊으면** 안쪽은 자기 라우터를 가진 최상위가 되고, 바깥은 아무것도 모른다.
 *
 * ## 무엇을 끊나 (둘 다 필요하다)
 * - `LocationContext` → `null`: react-router 의 `useInRouterContext()` 가 이 값을 보고
 *   "이미 라우터 안" 을 판정한다. 끊어야 위 invariant 를 지난다.
 * - `RouteContext` → 빈 matches: 안 끊으면 안쪽 절대경로(`/seller/profile`)가 바깥이 매치한
 *   `/user/profile` **아래로 중첩된 것**으로 계산돼 또 터진다.
 *
 * ⚠️ `UNSAFE_` 접두사는 react-router 가 **내부 구조가 바뀔 수 있다**고 경고하는 뜻이다(사설 API 는 아니다).
 *   버전을 올릴 때 깨질 수 있는 자리이므로 **렌더 시험이 이 파일을 지킨다**
 *   (`src/tests/unit/tool-page-sheet-renders-2026-09-28.test.tsx` — 터지면 거기서 빨간불).
 */
function RouterReset({ children }: { children: React.ReactNode }) {
  return (
    <UNSAFE_LocationContext.Provider value={null as never}>
      <UNSAFE_RouteContext.Provider value={{ outlet: null, matches: [], isDataRoute: false }}>
        {children}
      </UNSAFE_RouteContext.Provider>
    </UNSAFE_LocationContext.Provider>
  )
}

/**
 * 안쪽 라우터가 몇 단계 들어가 있는지 바깥(화면 머리·브라우저 이력)에 알려 주고, 되돌아오기 손잡이를 넘긴다.
 *
 * 🔁 이미 지나온 주소로 **앞으로** 가려 하면(고치고 저장 → 목록) 쌓지 않고 그 자리로 되돌아간다. 안 그러면 저장한 뒤
 *   뒤로가기가 방금 끝낸 고치기 화면으로 다시 들어간다 — 끝난 일은 이력에 남기지 않는다.
 */
export function InnerBridge({ onStep, backRef }: {
  onStep: (step: number, key: string) => void
  backRef: React.MutableRefObject<(() => void) | null>
}) {
  const location = useLocation()
  const { navigator } = useContext(UNSAFE_NavigationContext)
  const trail = useRef<string[]>([])
  backRef.current = () => navigator.go(-1)
  useEffect(() => {
    // 메모리 이력은 지금 자리를 `index` 로 안다(react-router `createMemoryHistory`). 렌더 시험이 이 값을 지킨다.
    const at = (navigator as { index?: number }).index ?? 0
    const here = location.pathname + location.search
    const before = trail.current.slice(0, at)
    trail.current = [...before, here]
    const seen = before.lastIndexOf(here)
    if (seen >= 0) navigator.go(seen - at)
    else onStep(at, here)
  }, [location, navigator, onStep])
  return null
}

/**
 * 🧭 안쪽 화면이 옛 대시보드 홈·더보기(`/seller` · `/seller/dashboard` · `/seller/more`)로 가려 했다 — 그 화면은
 * 지웠다(2026-10-12 대표 *"대시보드는 완전히 지워줘"*). 그 자리의 답은 이 시트를 연 곳(마이 판매 구역 · 콘솔 매장 판)이므로
 * **시트를 닫는다**. 저장 후 `navigate('/seller')` 하는 화면이 여럿이라(예: 등록·연동 콜백) 그 동작이 그대로 "끝" 이 된다.
 */
function CloseOnHome({ onClose }: { onClose: () => void }) {
  useEffect(() => { onClose() }, [onClose])
  return null
}

/**
 * 셀러 밖 주소를 안쪽에서 열려고 했다 — 시트를 닫고 바깥 라우터로 넘긴다.
 * `to` 가 있으면 그 주소로 — 이용권 화면의 '사용처리' 탭(`/seller/scan`)이 시트 안에 카메라를 띄우지 않고
 * 마이·콘솔과 **같은 계산대**(`/store/scan`)로 가게 한다(2026-10-12). 좌석은 시트를 열 때 이미 맞췄다.
 */
function Escape({ onLeave, to }: { onLeave: (path: string) => void; to?: string }) {
  const location = useLocation()
  const fired = useRef(false)
  if (!fired.current) { fired.current = true; onLeave(to ?? location.pathname + location.search) }
  return (
    <div className="flex items-center justify-center py-16">
      <Loader2 className="w-5 h-5 animate-spin text-gray-400" aria-hidden="true" />
    </div>
  )
}

export default function ToolPageSheet({ path, title, onClose, onLeave, under }: {
  /** 처음 열 주소. 이 뒤로는 안쪽 라우터가 스스로 움직인다. */
  path: string
  /** 시트 머리 이름 — 나브 색인의 라벨을 그대로 받는다(여기서 다시 짓지 않는다). */
  title: string
  onClose: () => void
  /** 안쪽이 셀러 밖으로 나가려 한다 — 호출부가 시트를 닫고 그 주소로 보낸다. */
  onLeave: (path: string) => void
  /** 닫으면 다른 창(전체 도구·이용권 목록)으로 돌아가는가 — `FullPage` 의 `under` */
  under?: number
}) {
  const [at, setAt] = useState({ step: 0, key: path })
  const onStep = useCallback((step: number, key: string) => setAt((p) => (p.step === step && p.key === key ? p : { step, key })), [])
  const backRef = useRef<(() => void) | null>(null)
  // 🌐 2026-10-11: 시트 안은 대시보드 화면이다 — 대시보드용 문구 절반을 받는다(손님 주소라 부팅 때 안 받았다).
  useEffect(() => { void ensureDashStrings() }, [])
  const back = useCallback(() => { backRef.current?.() }, [])
  const { commandItems } = useSellerNavModel()
  // 탭 묶음의 **첫 탭**(숙소 `/seller/stays` 등)은 ⌘K 색인에 안 들어간다(형제만 넣는다) — 머리 이름엔 필요하다.
  // 🏷️ 2026-12-23: 안에서 **다른 화면으로 옮겨 갔으면** 머리도 그 화면 이름이다(이용권 목록인데 머리는 '상품' 으로 남아 있었다). 모르는 화면이면 처음 이름을 그대로 둔다.
  const names = [...commandItems, ...TAB_TITLES]
  const here = at.key.split(/[?#]/)[0]
  const moved = here !== path.split(/[?#]/)[0] ? titleForPath(names, here) : UNKNOWN_TITLE
  const shownTitle = tabOnly(moved !== UNKNOWN_TITLE ? moved : title || titleForPath(names, path))

  return (
    <FullPage title={shownTitle} onClose={onClose} onBack={at.step > 0 ? back : undefined} step={at.step} pageKey={at.key}
      under={under} keepsDraft={at.key.startsWith('/seller/meal-voucher/new')} light wide>
      {/* 🏝️ 안쪽은 라이트 고정 — 대시보드 화면을 그대로 쓰기 때문이다(위 머리말). */}
      <div className="light-island ur-embed-sheet bg-white min-h-full">
        {/* 🪟 껍데기(사이드바·상단바·하단 탭)를 벗기는 신호. 페이지는 이걸 몰라도 된다. */}
        <SellerEmbedProvider onDone={at.step > 0 ? back : onClose}>
          <RouterReset>
          <MemoryRouter initialEntries={[path]}>
            <InnerBridge onStep={onStep} backRef={backRef} />
            <Suspense
              fallback={
                <div className="flex items-center justify-center py-16">
                  <Loader2 className="w-5 h-5 animate-spin text-gray-400" aria-hidden="true" />
                </div>
              }
            >
              {/* 🛡️ 안쪽 화면이 throw 하면 **마이가 통째로** 하얘진다(바운더리가 마이 위에 있다).
                  시트 안에 하나 두면 사고가 시트 안에 머문다 — 41개 화면을 한 자리로 막는다. */}
              <ErrorBoundary>
                <Routes>
                  {/* 🧾 같은 경로가 둘이면 먼저 선언한 쪽이 이긴다 — 셀러 라우트 표보다 **앞**에 둔다. */}
                  <Route path="/seller/scan" element={<Escape onLeave={onLeave} to={STORE_SCAN_PATH} />} />
                  {[...HOME_LIKE].map((p) => (
                    <Route key={p} path={p} element={<CloseOnHome onClose={onClose} />} />
                  ))}
                  {SellerRoutes()}
                  {/* 🔁 2026-12-24 모르는 셀러 주소를 밖으로 넘기면 바깥이 다시 이 창으로 돌려보내 새로고침이 되풀이됐다. 창만 닫는다. */}
                  <Route path="/seller/*" element={<CloseOnHome onClose={onClose} />} />
                  <Route path="*" element={<Escape onLeave={onLeave} />} />
                </Routes>
              </ErrorBoundary>
            </Suspense>
          </MemoryRouter>
          </RouterReset>
        </SellerEmbedProvider>
      </div>
    </FullPage>
  )
}
