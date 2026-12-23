/**
 * 🚪 `/seller/*` 주소 판정 표 — 앱(`lib/seller-deep-link.ts`)과 워커(`worker/utils/my-snapshot-boot.ts`)가 같이 읽는다.
 *   2026-12-23 `seller-deep-link.ts` 에서 옮겼다(워커가 앱 파일을 끌고 가지 않게). 의존성 없음.
 */
/** 마이·콘솔이 읽는 쿼리 이름 — 열 화면의 주소. */
export const TOOL_PARAM = 'tool'

/** 시트가 아니라 **첫 화면** 자체가 답인 주소 — 옛 대시보드 홈·더보기. 마이의 판매 구역·'전체 도구'가 같은 일을 한다. */
export const HOME_LIKE = new Set(['/seller', '/seller/dashboard', '/seller/more'])

/** 보내지 않고 **틀 없이** 그 자리에서 렌더한다 — 외부 OAuth 복귀 주소. 쿼리(code·state)를 그 화면이 직접 읽어야 한다. */
export const RENDER_BARE = new Set(['/seller/youtube/callback'])

/**
 * 🚪 대시보드 대신 갈 **전용 길** — 마이 · 에이전시 콘솔 · 깊은 링크가 같은 표를 읽는다(2026-10-12).
 *   - `scan`       → `/store/scan`(매장 계산대 — 전체화면, 좌석 토큰으로 매장을 고른다)
 *   - `voucherNew` → `?tool=` 로 보내고, 받는 쪽(마이·콘솔)이 `VoucherNewSheet` 로 연다
 * ⚠️ 이 파일에 두는 이유: 마이가 이미 정적으로 import 하는 작은 판정 파일이다. 시트 지도(`tool-pages.ts`)를
 *   마이가 정적으로 읽으면 시트 청크가 붙으므로, 그 파일은 여기서 **재수출**만 한다.
 */
export type OwnPath = 'scan' | 'voucherNew'

export const OWN_PATH: Record<string, OwnPath> = {
  '/seller/scan': 'scan',
  '/seller/meal-voucher/new': 'voucherNew',
}
