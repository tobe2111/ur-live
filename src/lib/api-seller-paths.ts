/**
 * 🏪 2026-12-22 사장님(매장 좌석)만 쓰는데 `/api/seller/` 밖에 있는 경로.
 *
 * 요청 인터셉터(`api.ts`)는 주소 모양으로 어느 토큰을 붙일지 정한다. 아래 주소들은 `/api/seller/` 로 시작하지 않아
 * 사장님 토큰 없이 나갔고, 서버는 같이 온 손님 세션으로 판정해 403 을 줬다. 사장님은 거의 다 손님 로그인(카카오)도
 * 되어 있으므로 **모든 사장님**에게 그랬다 — 환불 요청·상품 문의·실시간 현황·매장 원장 네 화면이 "불러오지 못했어요"
 * (2026-12-22 점검용 매장으로 라이브 실측, 같은 토큰을 직접 실으면 전부 200).
 *
 * 부르는 쪽이 헤더를 손으로 실은 요청은 그대로 둔다(어드민 환불 관리가 같은 `/api/returns/:id/approve` 를 어드민 토큰으로 부른다).
 * 가드: `src/tests/unit/seller-screens-auth-2026-12-22.test.ts` — 사장님 화면이 부르는 주소를 전수로 훑는다.
 */
const SELLER_ONLY = [
  /^\/api\/returns\/seller(\/|\?|$)/,
  /^\/api\/returns\/\d+\/(approve|reject|approve-cancel|inspect|exchange-ship)$/,
  /^\/api\/products\/qna\/(seller\/list|answer\/\d+)(\?|$)/,
  /^\/api\/seller-marketing\//,
  /^\/api\/seller-experience-campaigns(\/|\?|$)/,
  /^\/api\/ledger\/my(\?|$)/,
]

export function isSellerOnlyOutsidePrefix(url: string): boolean {
  return SELLER_ONLY.some((re) => re.test(url))
}
