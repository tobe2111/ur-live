/**
 * 💳 결제 버튼 모양 한 벌 (2026-12-23 대표 "결제하기 버튼 개선해줘. 지금 별로다").
 *   화면마다 달랐다: 숙소는 검회색 알약, 카드 결제 창은 모서리 8 짜리 네모, 결제 화면은 파란 알약, 교환권은 얇은 테두리.
 *   돈이 나가는 마지막 버튼은 어디서나 같은 색·높이·모서리·글자다. 문구는 `payCtaLabel` 의 "N원 결제하기" 하나.
 *   못 누르는 상태는 흐리게 하지 않고 회색으로 바꾼다. 흐린 파랑은 눌러도 될 것처럼 보인다.
 */
const BASE = 'h-14 rounded-xl text-[16px] font-bold tabular-nums flex items-center justify-center gap-2 active:scale-[0.98] transition-transform disabled:active:scale-100'
const OFF = 'disabled:bg-gray-200 dark:disabled:bg-gray-700 disabled:text-gray-500 dark:disabled:text-gray-400'
/** 주 결제 버튼. 폭은 호출부가 준다. */
export const PAY_CTA_CLS = `${BASE} bg-brand text-white ${OFF}`
/** 같은 줄에 나란히 서는 다른 결제 방법. */
export const PAY_CTA_ALT_CLS = `${BASE} bg-gray-100 dark:bg-gray-800 text-gray-900 dark:text-white ${OFF}`

export const payCtaLabel = (amount: unknown): string => {
  const n = Math.floor(Number(amount))
  return Number.isFinite(n) && n > 0 ? `${n.toLocaleString('ko-KR')}원 결제하기` : '결제하기'
}
