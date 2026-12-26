/**
 * 🏨 숙소 이용권 '이용 방법' 문구 (2026-11-04 대표 *"이용 안내도 알려주고, 근데 숙소는 그냥 예약자 이름 숙소에다가 얘기하면 되려나?
 *  근데 그러면 사용 처리는 어떻게 하지?"*). 그림·움직임은 이용권 상세의 `RedeemHowTo` 그대로, 문구만 숙소 말로.
 *
 * 숙소 이용권은 **직원 스캔으로만** 쓴다(손님 셀프·확인코드 거절 — `stay-voucher-unify.ts` 불변식). 휴대폰이 없으면
 * 사장님이 예약 목록에서 이름으로 [체크인] 을 누르고, 그때 이용권도 같이 사용 처리·정산 기록된다
 * (`settleStayVoucherAfterManual` → `redeemVoucherForStore`). 그래서 갈래가 '확인코드' 가 아니라 '예약자 이름' 이다.
 *
 * 🩸 2026-12-20 현정 보고(플레이가비) — *"프런트에 보여주기"* 는 프런트 없는 펜션·무인 숙소에 안 맞았다. 그래서 '숙소에 보여주기
 * · 사장님·직원' 으로 넓히고, 만날 사람이 없는 숙소는 예약자 이름 체크인 갈래로 안내한다(동작은 위 그대로 — 문구만).
 */
export const STAY_STEPS: readonly { n: string; t: string; d: string }[] = [
  { n: '1', t: '체크인 QR 열기', d: '내 이용권 → 숙소 예약' },
  { n: '2', t: '숙소에 보여주기', d: '사장님·직원이 스캔해요' },
  { n: '3', t: '체크인 완료', d: '따로 누를 건 없어요' },
]
/** 🏨 2026-12-23 만날 사람이 없는 숙소(`isSelfCheckIn`)는 QR 을 보여줄 곳이 없다. 손님이 하는 일만 적는다. */
export const STAY_SELF_STEPS: readonly { n: string; t: string; d: string }[] = [
  { n: '1', t: '예약 확인', d: '내 이용권 → 숙소 예약' },
  { n: '2', t: '바로 입실', d: '숙소 안내대로 들어가요' },
  { n: '3', t: '이용 완료', d: '따로 누를 건 없어요' },
]
export const STAY_SELF_LABEL = '들어가는 방법이 궁금하면?'
export const STAY_SELF_FALLBACK = '내 숙소 예약에 있는 연락처로 숙소에 물어보세요.'
export const STAY_FALLBACK_LABEL = '무인 숙소거나 휴대폰이 없으면?'
export const STAY_REDEEM_FALLBACK = '따로 보여주지 않아도 돼요. 숙소가 예약 목록에서 예약자 이름으로 체크인하면 사용 처리까지 끝나요.'
