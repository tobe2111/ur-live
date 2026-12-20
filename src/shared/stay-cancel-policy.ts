/**
 * 🏨 숙소 취소 정책 — 손님 화면 문구와 사장님 화면 선택지의 SSOT (2026-12-20 플레이가비 세팅 문의).
 *
 * 환불율 계산은 `features/group-buy/api/stay-cancel-amount.ts` `stayCancelRefundRate()` 가 한다 —
 * **문구와 계산이 같은 키로 갈린다.** 새 정책을 더하면 두 곳을 같은 커밋에서 바꾼다(가드가 키 목록을 대조).
 *
 * `pension`(펜션형) 은 2026-12-20 추가: 플레이가비 사장님 규정(21일 전 100% · 16일 전 80% · 11일 전 60% ·
 * 6일 전 40% · 5일 전부터 환불 불가)이 기존 네 가지 어디에도 없었다. 국내 펜션이 흔히 쓰는 단계라 한 매장 전용이 아니라 선택지로 둔다.
 */
export const STAY_CANCEL_POLICIES = [
  { value: 'flexible', label: '체크인 24시간 전까지 무료 취소' },
  { value: 'standard', label: '체크인 48시간 전 100% 환불 · 24시간 전 50% 환불' },
  { value: 'strict', label: '체크인 72시간 전 50% 환불 · 이후 환불 불가' },
  { value: 'pension', label: '이용 21일 전 100% · 16일 전 80% · 11일 전 60% · 6일 전 40% · 5일 전부터 환불 불가' },
  { value: 'non_refundable', label: '환불 불가 (대신 가격 할인)' },
] as const

export type StayCancelPolicy = (typeof STAY_CANCEL_POLICIES)[number]['value']

export function isStayCancelPolicy(v: unknown): v is StayCancelPolicy {
  return STAY_CANCEL_POLICIES.some((p) => p.value === v)
}

/** 모르는 값·빈 값은 기본(standard) 문구 — 서버 계산도 그 값을 standard 로 본다. */
export function stayCancelPolicyLabel(policy?: string | null): string {
  return (STAY_CANCEL_POLICIES.find((p) => p.value === policy) ?? STAY_CANCEL_POLICIES[1]).label
}

/** 펜션형 단계 — 이용일(체크인 날짜) 며칠 전인지(한국 날짜 기준) → 환불율. */
export const STAY_PENSION_TIERS: ReadonlyArray<{ daysBefore: number; rate: number }> = [
  { daysBefore: 21, rate: 1.0 }, { daysBefore: 16, rate: 0.8 }, { daysBefore: 11, rate: 0.6 }, { daysBefore: 6, rate: 0.4 },
]

export function stayPensionRefundRate(daysBefore: number): number {
  for (const t of STAY_PENSION_TIERS) if (daysBefore >= t.daysBefore) return t.rate
  return 0
}
