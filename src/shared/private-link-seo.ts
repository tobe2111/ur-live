/**
 * 🔗 사람이 사람에게 보내는 링크의 카톡 카드 (2026-12-25).
 *
 * 🩸 라이브 실측(카카오 스크래퍼 UA): 소개비 제안 · 협업 코드 · 이용권 선물 · 판매 현황 · 이용권 확인 링크가 전부
 *   **유어딜 홈 카드**("유어딜 - 돈버는 쇼핑…")와 `robots: index, follow` 로 나갔다. 받는 사람은 광고로 읽고,
 *   한 사람에게만 보낸 주소는 검색에 올려도 된다고 말하고 있었다. (에이전시 초대만 2026-10-31 에 고쳐져 있었다.)
 *
 * 여기 문구는 **조회 없이** 답한다(이름을 모른다). 소개비 제안·협업 코드는 워커가 매장 이름·비율을 넣은 카드로
 * 덮는다(`worker/utils/collab-ssr.ts`) — 조회가 실패하면 이 문구가 남는다.
 * 🔴 전부 `noindex`. 주소가 곧 열쇠다.
 */
export interface PrivateLinkSeo { title: string; description: string; path: string; noindex: true }

const RULES: ReadonlyArray<readonly [RegExp, string, string]> = [
  [/^\/i\/(?:join|offer)\/[^/]+$/, '소개비 제안이 왔어요', '매장과 소개비를 확인하고 바로 시작할 수 있어요.'],
  [/^\/gift\/(?:v|claim)\/[^/]+$/, '선물이 도착했어요', '링크를 열어 선물을 받아 주세요.'],
  [/^\/store\/stats\/[^/]+$/, '판매 현황', '우리 매장 이용권이 얼마나 팔리고 쓰였는지 보여 드려요.'],
  [/^\/store\/partner\/[^/]+$/, '에이전시와 함께 입점하기', '이용권 등록과 판매를 에이전시가 대신 해 드려요.'],
  [/^\/store\/find$/, '내 가게 찾기', '다른 사람이 대신 등록한 내 가게를 찾아 사장님 이름으로 바꿔요.'],
  [/^\/v\/[^/]+$/, '이용권 확인', '매장에서 이용권을 확인하는 화면이에요.'],
]

export function privateLinkSurfaceSeo(path: string): PrivateLinkSeo | null {
  const hit = RULES.find(([re]) => re.test(path))
  return hit ? { title: hit[1], description: hit[2], path, noindex: true } : null
}
