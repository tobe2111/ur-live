/**
 * 📸 **마이는 마지막에 본 내 화면부터 뜬다** (2026-12-23 대표 *"더 개선할 걸 찾아"* · *"최대한 심플하고 쉽게"*).
 *
 * ## 무엇이 문제였나 (라이브 · 폰 4G · CPU 4배, 장면별 촬영)
 *  - 에이전시: 이메일로 로그인해 둔 사람이 마이를 열면 3초 동안 **"반가워요! 카카오로 시작하기"**(로그인 전 화면)가 떴다.
 *    서버는 손님 세션 쿠키만 보고 게스트 화면을 그리는데 에이전시 로그인은 쿠키가 아니다.
 *  - 사장님: 흰 화면 → 회색 막대 → 색 번쩍 → 머리만 → 목록 → 가게 칸이 끼어들며 아래로 밀림(3.3초).
 *  - `/seller/*` 주소(알림톡·메일): 빈 회색 → 회색 막대 → 흰 막대 → 마이 → 그 화면. 다섯 번 바뀌었다.
 *
 * ## 무엇을 하나
 * 마이가 다 그려진 뒤 그 화면을 **이 기기에만** 적어 두고, 다음에 열 때 서버 HTML 속 작은 스크립트가 바로 띄운다.
 * 앱이 준비되면 같은 자리에서 바뀐다(`pages/user-profile/useMySnapshot.ts`).
 *
 * ## 지키는 것
 *  - **숫자는 안 보인다.** 숫자가 든 글자는 자리만 남기고 숨긴다 — 어제 매출·건수를 오늘 것처럼 보여 주지 않는다.
 *  - **다른 사람 것은 안 뜬다.** 저장할 때의 로그인(손님 id · 에이전시 토큰)과 글자까지 같아야 띄운다. 로그아웃하면 지운다.
 *  - 폰 폭에서만(1024 미만). PC 는 두 칸이라 종전 로더.
 *  - 서버로 아무것도 보내지 않는다.
 */
export const MY_SNAP_KEY = 'ur_my_snap_v1'
export const MY_SNAP_MAX_AGE_MS = 14 * 86400_000
export const MY_SNAP_MAX_CHARS = 120_000
export const MY_SNAP_MAX_WIDTH = 1024

export interface MySnap {
  /** 누구 화면인가(`mySnapOwner`). */
  w: string
  /** 저장 시각(ms). */
  t: number
  /** 본문 높이(px) — 앱 화면이 이만큼 자랐을 때 바꾼다. */
  h: number
  /** 본문 + 하단 탭. */
  html: string
}

/** 저장·복원이 같은 값을 써야 한다. 에이전시 토큰은 길어서 끝 16자만(서명 끝자리 — 되돌릴 수 없다). 없으면 ''. */
export function mySnapOwner(uid: string, agencyToken: string): string {
  if (!uid && !agencyToken) return ''
  return `${uid}|${agencyToken.slice(-16)}`
}
