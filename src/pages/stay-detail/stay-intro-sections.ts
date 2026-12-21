/**
 * 🏡 2026-12-21 — 숙소 소개 글을 `[위치]` `[객실 구성]` 같은 머리줄로 나눈다(현정 *"위치 / 객실구성 / 편의시설 / 반려견 / 추가옵션
 * 전부 다 각자 탭이 있으면 좋겠습니다 ! 가독성이 좀 떨어지네요"*).
 * 사장님이 쓰는 글이라 형식을 강요하지 않는다 — 머리줄이 **둘 이상**일 때만 탭으로 나누고, 아니면 null(종전처럼 글 한 덩어리).
 * 첫 머리줄 앞의 글은 '소개' 탭이 된다(비었으면 탭을 만들지 않는다).
 */
export interface StayIntroSection { title: string; body: string }

const HEADER = /^\s*\[([^\]\n]{1,20})\]\s*$/

export function splitStayIntro(text: string | null | undefined): StayIntroSection[] | null {
  if (!text) return null
  const out: StayIntroSection[] = []
  let cur: StayIntroSection = { title: '소개', body: '' }
  let headers = 0
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    const m = HEADER.exec(line)
    if (m) {
      if (cur.body.trim()) out.push({ title: cur.title, body: cur.body.trim() })
      cur = { title: m[1].trim(), body: '' }
      headers++
    } else {
      cur.body += `${line}\n`
    }
  }
  if (cur.body.trim()) out.push({ title: cur.title, body: cur.body.trim() })
  return headers >= 2 && out.length >= 2 ? out : null
}
