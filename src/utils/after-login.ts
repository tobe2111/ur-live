/**
 * 💗 로그인 전에 누른 찜·담기를 **로그인하자마자 마저 한다** (2026-12-25)
 *
 * 실측(퍼널 12-19): 손님 둘이 `/region/부산`·`/pass/3123` 에서 하트를 두 번씩 누르고 떠났다. 누르면 이유 없이 로그인 화면이
 * 나오고, 로그인하고 돌아와도 하트가 비어 있었다. 담기는 기억해 두는 코드가 있었지만 로그인 착지가 그 값을 지웠다.
 */
import { loginPathFromHere } from './login-return'

export const AFTER_LOGIN_KEY = 'ur_after_login'
/** 마저 하는 쪽은 `after-login-run.ts`: 로그인하고 돌아온 사람만 받는다(이 파일은 모든 화면의 공통 묶음에 실린다). */

/** 하트가 채워졌다(상세 상단 하트는 자기 상태를 따로 들고 있어 이 신호로 칠한다). */
export const WISHED_EVENT = 'ur-wished'
export type AfterLogin = { do: 'wish' | 'pin'; id: number }

/** 하려던 일을 적어 두고, 이유를 말해 주는 로그인 주소를 돌려준다. */
export function loginThen(what: AfterLogin['do'], id: number): string {
  try { localStorage.setItem(AFTER_LOGIN_KEY, JSON.stringify({ do: what, id, at: Date.now() })) } catch { /* 저장 못 해도 로그인은 된다 */ }
  const path = loginPathFromHere()
  return `${path}${path.includes('?') ? '&' : '?'}intent=${what}`
}
