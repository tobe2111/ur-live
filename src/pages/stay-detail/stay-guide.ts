/**
 * 🏨 사장님이 적은 이용 안내에서 손님이 **예약 전에** 알아야 할 줄을 찾는다 (2026-12-23 대표 "더 개선해줘").
 * 금액을 셈하지 않는다. 1박마다인지 한 번인지 글에 없으면 알 수 없으므로 적힌 문장 그대로 보여 준다.
 */
const ONSITE = /현장\s*(에서\s*)?(결제|지불|납부|추가)/

/** 현장에서 따로 내는 돈을 말하는 줄(최대 3줄, 글머리표는 뗀다). 없으면 빈 배열. */
export function onsiteFeeLines(...texts: Array<string | null | undefined>): string[] {
  const out: string[] = []
  for (const t of texts) for (const raw of (t || '').split('\n')) {
    const line = raw.replace(/^[\s·•\-*]+/, '').trim()
    if (line && ONSITE.test(line) && !out.includes(line)) out.push(line)
  }
  return out.slice(0, 3)
}

/** 만날 사람이 없는 숙소(비대면·무인·셀프 체크인)인가. '비대면 체크인 불가' 같은 말은 아니다. */
export function isSelfCheckIn(...texts: Array<string | null | undefined>): boolean {
  return texts.some((t) => (t || '').split('\n').some((l) => /(비대면|무인|셀프)\s*(셀프\s*)?(체크인|입실|숙소|운영)/.test(l) && !/(불가|안\s*돼|안\s*됩|없)/.test(l)))
}

/** 반려견 정보 + 손님이 쓴 요청을 사장님에게 가는 한 글로. 반려견을 앞에 둔다(사장님 목록은 앞부분만 보인다). */
export function requestText(pets: number, petNote: string, request: string): string {
  const pet = pets > 0 ? `반려견 ${pets}마리: ${petNote.trim()}` : ''
  return [pet, request.trim()].filter(Boolean).join(' / ')
}
