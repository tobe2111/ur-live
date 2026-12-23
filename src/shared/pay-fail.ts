/**
 * 💬 결제가 안 됐을 때 손님에게 하는 말 한 벌 (2026-12-23 대표 "응 모두 고쳐서 배포해줘").
 *   종전: 장바구니·교환권은 돌아와도 아무 말이 없었고, 이용권은 `(REJECT_CARD_COMPANY)` 를 그대로 붙였다.
 *   규칙: 영어 코드는 절대 보이지 않는다. 모르는 코드면 토스가 준 한국어 문장을 쓰고, 그것도 없으면 짧은 기본 문장.
 */
export interface PayFail { canceled: boolean; reason: string; next: string }

const OTHER_CARD = '다른 카드로 결제해 보세요.'
const LATER = '잠시 뒤 다시 결제해 보세요.'
const REASONS: Record<string, readonly [string, string]> = {
  REJECT_CARD_COMPANY: ['카드사에서 결제를 거절했어요.', OTHER_CARD],
  INVALID_REJECT_CARD: ['카드사에서 결제를 거절했어요.', OTHER_CARD],
  NOT_ENOUGH_BALANCE: ['잔액이 부족해요.', '잔액을 확인하거나 다른 카드로 결제해 보세요.'],
  REJECT_ACCOUNT_PAYMENT: ['잔액이 부족해요.', '잔액을 확인하거나 다른 카드로 결제해 보세요.'],
  EXCEED_MAX_CARD_MONTHLY_LIMIT: ['카드의 이번 달 한도를 넘었어요.', OTHER_CARD],
  EXCEED_MAX_AMOUNT: ['결제 한도를 넘었어요.', OTHER_CARD],
  EXCEED_MAX_DAILY_PAYMENT_COUNT: ['하루에 결제할 수 있는 횟수를 넘었어요.', OTHER_CARD],
  INVALID_STOPPED_CARD: ['정지된 카드예요.', OTHER_CARD],
  INVALID_CARD_LOST_OR_STOLEN: ['분실이나 도난으로 신고된 카드예요.', OTHER_CARD],
  INVALID_CARD_EXPIRATION: ['카드 유효기간이 맞지 않아요.', '유효기간을 확인하고 다시 입력해 주세요.'],
  INVALID_CARD_NUMBER: ['카드 번호가 맞지 않아요.', '번호를 확인하고 다시 입력해 주세요.'],
  INVALID_PASSWORD: ['비밀번호가 맞지 않아요.', '비밀번호를 확인하고 다시 입력해 주세요.'],
  EXCEED_MAX_AUTH_COUNT: ['인증 횟수를 넘었어요.', LATER],
  INVALID_CARD_INSTALLMENT_PLAN: ['이 할부 개월로는 결제할 수 없어요.', '일시불로 결제해 보세요.'],
  INVALID_CARD_INSTALLMENT: ['할부가 안 되는 카드예요.', '일시불로 결제해 보세요.'],
  NOT_SUPPORTED_INSTALLMENT_PLAN_MERCHANT: ['할부로는 결제할 수 없어요.', '일시불로 결제해 보세요.'],
  NOT_AVAILABLE_BANK: ['은행 점검 시간이에요.', LATER],
  NOT_AVAILABLE_PAYMENT: ['지금은 결제할 수 없는 시간이에요.', LATER],
  // 이미 처리된 결제일 수 있다. "다시 결제해 보세요" 라고 하면 두 번 낸다.
  ALREADY_APPROVED_PAYMENT: ['이미 결제된 주문이에요.', '마이에서 구매 내역을 확인해 주세요.'],
  DUPLICATED_ORDER_ID: ['이미 처리된 주문이에요.', '마이에서 구매 내역을 먼저 확인해 주세요.'],
}
const CANCEL = new Set(['PAY_PROCESS_CANCELED', 'USER_CANCEL'])

export function payFail(code?: string | null, message?: string | null): PayFail {
  const c = (code || '').trim()
  if (CANCEL.has(c)) return { canceled: true, reason: '결제를 취소했어요.', next: '원하실 때 다시 결제할 수 있어요.' }
  const hit = Object.prototype.hasOwnProperty.call(REASONS, c) ? REASONS[c] : null
  if (hit) return { canceled: false, reason: hit[0], next: hit[1] }
  // 주소창에서 온 글이라 길이를 자르고, 한글 문장일 때만 믿는다.
  const msg = (message || '').trim().slice(0, 80)
  return { canceled: false, reason: /[가-힣]/.test(msg) ? msg : '결제가 되지 않았어요.', next: LATER }
}
