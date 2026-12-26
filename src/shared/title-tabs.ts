/**
 * 🧭 **제목 자리의 탭** — 형제 화면을 제목에서 오간다 (2026-12-26 대표 *"합칠 수 있는건 최대한 합쳐줘"*).
 *
 * 마이에 '내 이용권' 과 '내 숙소 예약'(숙소도 이용권이다), '찜한 상품' 과 '내 단골 가게' 가 따로 서 있었다.
 * 줄은 하나씩으로 줄이고, 들어가면 제목이 곧 형제 화면으로 가는 길이다. 주소는 그대로다.
 * 🔴 **교환권은 넣지 않는다** — 2026-08-31 대표 *"이용권 페이지에 교환권이 들어있으면 안 되지 — 교환권은 교환권 페이지에만."*
 *
 * 서버 첫 화면(`worker/utils/title-tabs-html.ts`)과 부품(`components/ui/title-tabs.tsx`)이 이 파일을 같이 읽는다.
 */
export interface TitleTab {
  path: string
  label: string
  /** 번역 키 — 없으면 한국어 그대로. */
  i18nKey?: string
  /** `App.tsx` 가 `registerRoutePreload` 로 등록한 이름. 옆 화면 코드를 미리 받아 눌러도 로딩이 안 뜬다. */
  route: string
}

/** 이용권 — 마이 '내 이용권, 숙소 예약' 한 줄. */
export const WALLET_TABS: readonly TitleTab[] = [
  { path: '/my-vouchers', label: '내 이용권', i18nKey: 'voucher.myVouchers', route: 'myVouchers' },
  { path: '/my-stays', label: '숙소 예약', route: 'myStays' },
]
/** 좋아한 것 — 마이 '찜, 단골 가게' 한 줄. */
export const LIKED_TABS: readonly TitleTab[] = [
  { path: '/wishlist', label: '찜', route: 'wishlist' },
  { path: '/my/follows', label: '단골 가게', route: 'myFollows' },
]

export const TITLE_TABS_CLS = {
  list: 'flex items-center gap-3 min-w-0',
  on: 'shrink-0 text-[24px] font-bold tracking-[-0.02em] text-gray-900 dark:text-white',
  off: 'shrink-0 text-[24px] font-bold tracking-[-0.02em] text-gray-400 dark:text-gray-500',
} as const

const bare = (pathname: string) => (pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname)
/** 이용권 두 화면 중 하나면 그 탭, 아니면 null. */
export function walletTabOf(pathname: string): TitleTab | null {
  const p = bare(pathname)
  return WALLET_TABS.find((t) => t.path === p) ?? null
}
/** 이 주소가 속한 제목 탭 묶음(없으면 null). */
export function titleTabsOf(pathname: string): readonly TitleTab[] | null {
  const p = bare(pathname)
  return [WALLET_TABS, LIKED_TABS].find((g) => g.some((t) => t.path === p)) ?? null
}
