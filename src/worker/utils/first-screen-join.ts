/**
 * 🏷️ 서버 첫 화면 + 크롤러 요약(`<noscript>`)을 `#root` 에 함께 넣을 때 **제목(`<h1>`)을 하나로** 맞춘다 (2026-12-12).
 *
 * **왜 있나(라이브 실측 — Yeti UA 로 서버 HTML 의 `<h1>` 을 셌다)**: `/region/*` · `/faq` · `/terms` ·
 * `/refund` · `/stays` · `/urshorts` 가 **h1 둘**이었다. 하나는 첫 화면 빌더가 그린 제목
 * (`region-first-screen` 의 `서울 이용권·동네딜` 등)이고 하나는 `buildStaticSurfaceNoscript` 의 `h1Of(crumb)` 다.
 * 그 noscript 제목은 2026-10-12 에 **첫 화면이 없던 표면**을 위해 넣었는데(crawler-heading 가드), 그 뒤
 * 같은 표면들이 하나씩 서버 첫 화면을 얻으면서 두 제목이 한 문서에 겹쳤다. `crawler-noscript.ts` 머리말의
 * 규율 ②(*"첫 화면이 이미 그린 것은 다시 쓰지 않는다"*)를 조합 자리에서 지키는 것이 이 함수다.
 *
 * **처방**: 첫 화면에 `<h1` 이 있으면 noscript 의 첫 `<h1>…</h1>` 하나만 뺀다. 나머지 본문(문장·목록·링크)은
 * byte 그대로다. 제목만 남아 있던 noscript 는 통째로 비운다(빈 `<noscript></noscript>` 를 남기지 않는다).
 * 첫 화면에 h1 이 없으면(지도·검색·랜딩) 종전과 **byte-동일**이다 — 그때는 noscript 제목이 유일한 제목이다.
 *
 * ⚠️ 사람 화면은 바뀌지 않는다 — JS 가 돌면 `<noscript>` 는 렌더되지 않고, 첫 화면은 React 가 갈아 끼운다.
 * ⚠️ `buildStaticSurfaceNoscript` 자체는 그대로 h1 을 낸다(첫 화면이 없는 표면의 유일한 제목 — crawler-heading 가드).
 */
const FIRST_SCREEN_H1 = /<h1[\s>]/i
const NOSCRIPT_H1 = /<h1>[\s\S]*?<\/h1>/

export function joinFirstScreenNoscript(first: string, ns: string): string {
  const f = first || ''
  const n = ns || ''
  if (!n || !FIRST_SCREEN_H1.test(f)) return f + n
  const rest = n.replace(NOSCRIPT_H1, '')
  return f + (rest === '<noscript></noscript>' ? '' : rest)
}
