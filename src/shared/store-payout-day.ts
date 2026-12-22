/**
 * 📅 매장 정산 요일 SSOT — 워커(`worker/utils/settlement-schedule.ts`)와 화면(정산 시트)이 같은 값을 쓴다.
 * 대표 결정(2026-06-23): 월~일 사용분 → **차주 목요일**. 2026-11-03 대표 *"매장들은 주 정산"* 재확인.
 * 정산 요일을 바꾸려면 **이 상수 + 테스트만** 고친다(화면 "다음 정산일" 도 따라 바뀐다).
 *   주(월~일, KST)의 그 주 일요일로부터 '며칠 뒤'에 정산하는가: 화=2 · 수=3 · 목=4(현행) · 금=5 …
 */
export const SETTLE_DAYS_AFTER_WEEK_SUNDAY = 4

const KST_MS = 9 * 60 * 60 * 1000
/**
 * 📅 다음 매장 정산일(KST, 'YYYY-MM-DD') — 화면이 "다음 정산일 11월 6일(목)" 을 그릴 때 쓴다(2026-11-03 대표
 * *"여기 아직 업데이트 안되어있네"*). 위 상수에서 요일을 뽑으므로 정산 요일을 바꾸면 화면도 같이 바뀐다.
 * cron 이 그날 03:00 KST 에 돌므로 **그날 03:00 전이면 오늘**, 지났으면 다음 주 같은 요일.
 */
export function nextWeeklySettlementDateKst(nowMs: number): string {
  const payDow = SETTLE_DAYS_AFTER_WEEK_SUNDAY % 7 // 일=0 기준 — 4 = 목요일
  const kst = new Date(nowMs + KST_MS)
  let add = (payDow - kst.getUTCDay() + 7) % 7
  if (add === 0 && kst.getUTCHours() >= 3) add = 7
  const d = new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate() + add))
  return d.toISOString().slice(0, 10)
}

/**
 * 🧾 2026-12-22 (대표 *"정산부분 수정하고"*): 사장님에게 하는 정산 약속은 **이 문장 하나**에서 나온다.
 *   실제 규칙(`worker/utils/payout-hold.ts`): 매주 월요일 09:45 에 그때까지 익은 돈을 묶어 그 주 목요일에 보낸다.
 *   이용권은 **사용 다음 날 + 결제 7일 뒤**에 익는다. 그래서 미리 산 이용권은 사용한 다음 주 목요일,
 *   결제한 지 일주일이 안 됐으면 한 주 더 뒤 목요일이다. "지난주 사용분이 전부 이번 목요일" 은 사실이 아니었다.
 */
export const STORE_PAYOUT_WHEN = '사용한 다음 주 목요일, 늦어도 그다음 주 목요일'

/**
 * 📅 아직 묶이지 않은 돈이 나가는 목요일(KST). 묶는 회차가 월요일 09:45 라, 그 뒤에 익은 돈은 이번 목요일이 아니라
 *   **다음 월요일 회차 → 그 주 목요일**이다. 이미 묶인 돈(송금 대기)은 `nextWeeklySettlementDateKst`.
 */
export function nextUnbatchedPayoutDateKst(nowMs: number): string {
  const kst = new Date(nowMs + KST_MS)
  let toMonday = (1 - kst.getUTCDay() + 7) % 7
  if (toMonday === 0 && kst.getUTCHours() * 60 + kst.getUTCMinutes() >= 9 * 60 + 45) toMonday = 7
  const d = new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate() + toMonday + (SETTLE_DAYS_AFTER_WEEK_SUNDAY - 1)))
  return d.toISOString().slice(0, 10)
}
