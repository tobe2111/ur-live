/**
 * 🏨 **숙소 영업신고 확인** (2026-12-23 대표 *"응 순서대로 모두 진행해줘"* · *"가장 이상적인 방향으로."*)
 *
 * 2026-11-12 부터 숙박 상품을 중개하는 곳은 영업신고를 **먼저 확인**해야 한다(공중위생관리법 시행령, 과태료).
 * 그래서 숙소 이용권은 사람이 서류를 확인한 뒤에만 손님 목록·상세에 나오고 결제된다.
 *
 * - 저장 자리: `product_supply_meta` (숙소 = 상품 하나. products 는 컬럼 예산제라 ALTER 금지)
 * - 상태: 안 냄(행 없음) → `pending` → `verified` / `rejected`
 * - **이 규칙 전에 올라온 입점 숙소**(`STAY_PERMIT_GATE_SINCE` 이전)는 자동으로 내리지 않는다. 파는 중인 매장을
 *   코드가 예고 없이 닫지 않고, 어드민 화면이 "확인 필요" 로 올려 사람이 확인하거나 멈춘다.
 *   단 한 번 반려하면 옛 숙소도 막힌다(반려 = 사람이 멈춘 것).
 *
 * ⚠️ 어떤 서류가 필요한지는 업종마다 근거 법이 다르다(숙박업 신고 · 농어촌민박 신고 · 관광사업 등록 …).
 *   여기는 종류 이름을 고르게 할 뿐이고 맞는 서류인지는 **사람이 본다**.
 */
export const STAY_PERMIT_KINDS = [
  { value: 'lodging', label: '숙박업 영업신고증' },
  { value: 'rural', label: '농어촌민박 신고필증' },
  { value: 'city_homestay', label: '외국인관광 도시민박업 등록증' },
  { value: 'hanok', label: '한옥체험업 등록증' },
  { value: 'tourist', label: '관광숙박업 등록증' },
  { value: 'camping', label: '야영장업 등록증' },
] as const
export type StayPermitKind = (typeof STAY_PERMIT_KINDS)[number]['value']
export type StayPermitStatus = 'none' | 'pending' | 'verified' | 'rejected'

/** 이 시각(UTC) 뒤에 만든 숙소는 확인 전까지 손님에게 안 보인다. 한국시간 12월 24일 0시. */
export const STAY_PERMIT_GATE_SINCE = '2026-12-23 15:00:00'

export const STAY_PERMIT_KEY = {
  kind: 'stay_permit_kind', no: 'stay_permit_no', url: 'stay_permit_url',
  status: 'stay_permit_status', reason: 'stay_permit_reason', checkedAt: 'stay_permit_checked_at',
  checkedBy: 'stay_permit_checked_by', submittedAt: 'stay_permit_submitted_at',
} as const

export const STAY_PERMIT_REQUIRED = {
  code: 'STAY_PERMIT_REQUIRED',
  error: '영업신고 확인이 끝나지 않은 숙소예요. 확인되면 예약할 수 있어요',
} as const

export const isStayPermitKind = (v: unknown): v is StayPermitKind => STAY_PERMIT_KINDS.some((k) => k.value === v)
export const stayPermitKindLabel = (v: unknown): string => STAY_PERMIT_KINDS.find((k) => k.value === v)?.label ?? '종류 모름'

export function toStayPermitStatus(v: unknown): StayPermitStatus {
  return v === 'pending' || v === 'verified' || v === 'rejected' ? v : 'none'
}

/** 업로드 결과 주소만 받는다. 어드민이 여는 사진이라 임의 주소를 받지 않는다(`/food-permit` 과 같은 규칙). */
export const isStayPermitUrl = (v: unknown): v is string =>
  typeof v === 'string' && v.length <= 500 && /^\/api\/media\/[A-Za-z0-9/_.-]+$/.test(v) && !v.includes('..')

/** 판매해도 되는가: 화면·시험용. SQL 판정(`stayPermitOkSql`)과 같은 규칙이다. */
export function stayPermitOk(p: { status: unknown; created_at?: string | null; seller_id?: number | null }): boolean {
  const s = toStayPermitStatus(p.status)
  if (s === 'verified') return true
  if (s === 'rejected' || p.seller_id == null) return false
  return !!p.created_at && p.created_at < STAY_PERMIT_GATE_SINCE
}

/** SQL 조각. 숙소가 아니면 항상 참(다른 이용권은 메타를 읽지도 않는다). */
export function stayPermitOkSql(alias: string): string {
  const has = (status: string) => `EXISTS (SELECT 1 FROM product_supply_meta sp_ok WHERE sp_ok.product_id = ${alias}.id AND sp_ok.key = '${STAY_PERMIT_KEY.status}' AND sp_ok.value = '${status}')`
  return `(COALESCE(${alias}.category,'') != 'stay_voucher' OR ${has('verified')} OR (${alias}.seller_id IS NOT NULL AND ${alias}.created_at < '${STAY_PERMIT_GATE_SINCE}' AND NOT ${has('rejected')}))`
}
