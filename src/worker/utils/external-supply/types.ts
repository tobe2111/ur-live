/**
 * 🔌 외부 공급처 연결 — 공통 틀 (2026-12-14 대표 *"응 한번 만들어봐"*).
 *
 * ## 왜 숙소 전용이 아니라 공통 틀인가
 * 대표 *"숙소 뿐 아니라 식당도, 다른 카테고리들도 다 그런거 아니야?"* — 맞다. 손님 쪽에서는
 * 사장님이 직접 올린 이용권이든 외부 회사에서 받아온 상품이든 **사서 쓰는 이용권**이다
 * (숙소도 2026-11-03 부터 이용권 뼈대 — `stay-voucher-unify.ts`). 다른 것은 **상품이 바깥 시스템에서
 * 올 때** 생기는 세 칸뿐이다. 그래서 세 칸을 공급처마다 선언하게 하고, 지갑·QR·정산은 그대로 쓴다.
 *
 * | 칸 | 사장님이 직접 올린 이용권 | 외부 공급처 상품 |
 * |---|---|---|
 * | 사용 처리 | 사장님이 유어딜 QR 스캔 | 그 회사 시스템이 처리 → 결과를 받아온다 |
 * | 남은 수량 | 유어딜에서 관리 | 그 회사에서 받아온다 |
 * | 환불 규정 | 유어딜 규칙 | 그 회사 규칙을 받아온다 |
 *
 * 이미 있는 예: 교환권(KT 기프티쇼)이 이 오른쪽 열이다 — 이 틀에 옮기지는 않았다(동작 중인 머니 경로라
 * 건드리지 않는다). 새 공급처부터 이 틀로 들어온다. 온다(숙소)가 첫 번째다.
 *
 * ## 지금 단계(1단계)가 하는 일 / 안 하는 일
 * - 한다: 공급처의 상품 정보·날짜별 최저가를 **사이드 테이블**에 받아 둔다(어드민 화면에서만 보임).
 * - 안 한다: 소비자 화면 노출 · products 행 생성 · 결제 · 예약. ⇒ 머니 경로 접촉 0.
 *   소비자 노출·예약은 계약·돈 구조가 정해진 뒤 다음 단계에서 붙인다(SSOT `docs/design/external-supply-onda.md`).
 */

/** 손님이 산 이용권이 '사용됨' 으로 바뀌는 방식. */
export type UsageMode =
  | 'store_scan'          // 사장님이 유어딜 QR 을 스캔(직접 올린 이용권)
  | 'supplier_confirms'   // 공급처가 사용/체크인 결과를 알려준다
  | 'auto_after_date'     // 이용일이 지나면 자동으로 사용 처리(공급처가 결과를 안 줄 때)

/** 남은 수량·재고를 누가 갖고 있나. */
export type StockSource = 'urdeal' | 'supplier'

/** 환불 규정을 누가 정하나. */
export type RefundPolicySource = 'urdeal' | 'supplier'

/** 연결이 어디까지 됐나. 단계가 올라갈 때만 소비자에게 보인다. */
export type SupplyStage = 'content' | 'search' | 'booking'

export interface SupplierProfile {
  /** 코드 식별자. 사이드 테이블의 `supplier` 값과 같다. */
  id: string
  /** 사람이 읽는 이름. */
  label: string
  /** 유어딜 카테고리(이용권 카테고리 SSOT 값). */
  category: string
  usage: UsageMode
  stock: StockSource
  refundPolicy: RefundPolicySource
  /** 지금 구현된 단계. */
  stage: SupplyStage
}

/** 'mock' = 계약 전 가짜 데이터, 'live' = 실제 공급처 호출. */
export type SupplyMode = 'mock' | 'live'

/** 공급처 목록의 한 줄(가벼운 요약). */
export interface ExternalListingSummary {
  externalId: string
  name: string
  /** 'enabled' 만 받아 둔다. */
  status: string
  updatedAt: string | null
}

/** 공급처 상품 하나 — 유어딜 쪽 공통 모양으로 정규화한 것. */
export interface ExternalListing {
  externalId: string
  name: string
  status: string
  /** 공급처 분류(예: 펜션·호텔). 첫 번째 것. */
  kind: string | null
  region: string | null
  city: string | null
  address: string | null
  latitude: number | null
  longitude: number | null
  checkin: string | null
  checkout: string | null
  /** 대표 이미지(가장 앞 순서). 없으면 null. */
  imageUrl: string | null
  imageUrls: string[]
  description: string | null
  /** 공급처가 준 취소·환불 규정 원문. 노출 시 누락 없이 보여야 한다(온다 문서 요구). */
  refundText: string | null
  /** "N일 전 → 환불 %" 표. 예 `{ "10": 100, "0": 0 }`. 없으면 null. */
  refundTable: Record<string, number> | null
  updatedAt: string | null
}

export interface LowestPrice {
  /** YYYY-MM-DD (현지 날짜). */
  date: string
  /** 원. 0 이하는 '팔 수 없음' 으로 보고 버린다. */
  price: number
}

/** 공급처 어댑터 — 새 공급처는 이 모양만 구현하면 어드민 동기화·조회가 그대로 붙는다. */
export interface ExternalSupplier {
  profile: SupplierProfile
  mode: SupplyMode
  listListings(): Promise<ExternalListingSummary[]>
  getListing(externalId: string): Promise<ExternalListing | null>
  lowestPrices(externalId: string, from: string, to: string): Promise<LowestPrice[]>
}
