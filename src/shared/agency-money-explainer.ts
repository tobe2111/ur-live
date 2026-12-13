/**
 * 💸 에이전시 "돈은 이렇게 나뉘어요" 설명 한 장의 계산 SSOT (2026-12-13 대표 *"응 그 설명 한 장 만들어서 넣어줘"*)
 *
 * 왜 생겼나: 에이전시를 하려는 업체 대표가 같은 질문을 계속 했다(총 부담이 몇 %인지 · 에이전시가 직접
 * 홍보하면 둘 다 받는지 · 소개비를 상품마다 다르게 거는지). 원인은 화면이 %만 보여 주고 **언제 붙는지**와
 * **금액 예시**를 안 보여 준 것이었다. 이 파일은 그 예시 금액을 한 곳에서 계산한다.
 *
 * 규칙의 출처(이 파일은 계산만 한다 — 규칙을 바꾸려면 그쪽을 바꾼다):
 *   - 에이전시 수수료와 소개비는 따로 받고, 합은 마케팅 비용 상한 이하 — `features/agency-console/api/agency-influencer-deals.ts` `fitsBudget`
 *   - 에이전시 자기 링크에도 소개비가 붙는다 — 결정 `docs/decisions/archive/2026-11-11-agency-share-auto-split.md`(옛 규칙 1 폐기)
 *   - 소개비 계약은 (매장, 에이전시, 인플루언서) 단위 — 상품 칸이 없다(`agency_influencer_deals`)
 *   - 유어딜 수수료 % 는 어드민 값 — 화면은 `GET /api/agency-console/money-facts` 로 받는다(하드코딩 금지)
 *
 * ⚠️ 순수 모듈. 워커·화면·시험이 같이 쓴다.
 */

/** 설명 예시의 고정 가정 — 금액이 아니라 *예시*라서 상수로 둔다(화면에 "예시" 라고 적는다). */
export const AGENCY_MONEY_EXAMPLE = {
  price: 10_000,
  feePct: 5,
  budgetPct: 15,
} as const

export type AgencyMoneySplit = {
  price: number
  urdeal: number
  agency: number
  influencer: number
  store: number
}

const won = (price: number, pct: number) => Math.round((price * Math.max(0, pct)) / 100)

/**
 * 한 건이 팔렸을 때 누가 얼마를 받나. `dealPct` 는 인플루언서 소개비 %(링크 없이 팔리면 0).
 * 소개비는 상한에서 에이전시 수수료를 뺀 만큼까지만 붙는다(정산 때의 `capDealPct` 와 같은 방향).
 */
export function agencyMoneySplit(price: number, urdealPct: number, feePct: number, dealPct: number, budgetPct: number): AgencyMoneySplit {
  const room = Math.max(0, budgetPct - feePct)
  const deal = Math.min(Math.max(0, dealPct), room)
  const urdeal = won(price, urdealPct)
  const agency = won(price, feePct)
  const influencer = won(price, deal)
  return { price, urdeal, agency, influencer, store: price - urdeal - agency - influencer }
}

/** 설명 한 장의 두 경우 — 인플루언서 링크로 팔림(소개비 상한까지) / 링크 없이 팔림. */
export function agencyMoneyExample(urdealPct: number): { withLink: AgencyMoneySplit; withoutLink: AgencyMoneySplit; dealPct: number } {
  const { price, feePct, budgetPct } = AGENCY_MONEY_EXAMPLE
  const dealPct = budgetPct - feePct
  return {
    dealPct,
    withLink: agencyMoneySplit(price, urdealPct, feePct, dealPct, budgetPct),
    withoutLink: agencyMoneySplit(price, urdealPct, feePct, 0, budgetPct),
  }
}

export const formatWonKr = (n: number) => `${n.toLocaleString('ko-KR')}원`
