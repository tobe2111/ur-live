/**
 * 📏 `meta description` 길이 보강 SSOT (2026-11-30)
 *
 * ## 왜
 * Bing 웹마스터 도구가 *"페이지의 메타 설명이 너무 짧다"* 고 지적했다(권장 150~160자).
 * 라이브 실측(bingbot UA, 2026-11-30): `/blog/exchange-voucher-guide` 74자 · `/pass/3120` 92자 ·
 * `/map` 76자 · `/pass/3008` 80자 · `/pass/2919` 57자. 블로그 시드 21편의 요약도 69~109자였다.
 * 검색엔진은 짧은 설명을 본문에서 아무 문장이나 뽑아 대신 쓰므로, 스니펫을 우리가 고를 수 없게 된다.
 *
 * ## 규율
 * - **지어내지 않는다** — 덧붙이는 문장은 호출부가 넘긴 것(그 페이지가 실제로 보여 주는 사실)뿐이다.
 * - **짧을 때만** 덧붙인다(`min` 미만). 이미 충분한 설명은 byte-불변이다.
 * - **넘치게 붙이지 않는다** — 한 문장을 더해 `max` 를 넘으면 그 문장은 건너뛰고 다음 것을 본다.
 *   문장을 중간에서 자르지 않는다(잘린 문장이 짧은 설명보다 나쁘다).
 * - 순수 함수다(워커·클라 공용 — 서버 메타와 react-helmet 이 같은 글자를 낸다).
 * - ⚠️ `utils/` 에 둔다(→ `app-utils` 청크, 모든 첫 화면이 이미 받는다). `shared/` 에 두면 묶음기가
 *   이용권 상세 봉투(`lz-gbDetail`)에 넣어 블로그 상세가 그 봉투 26KB 를 같이 받았다(2026-11-30 화면 무게 예산 실측).
 */

export const META_DESC_MIN = 150
export const META_DESC_MAX = 160
/** ✂️ 자를 때의 상한 — 구글이 스니펫을 ~155자에서 자른다(2026-12-12). */
export const META_DESC_CLIP = 155

/**
 * ✂️ 2026-12-12 — 긴 설명을 **경계에서** 자른다. 종전 호출부는 `slice(0, 200)` 이라 라이브 `/pass/3123` 이
 * `… 1월 1일은 사용 불` 로 끝났다(단어 한가운데). 우선순위: 문장 끝(`.!?`) → 항목 구분(` - `·` · `·` • `·` / `·`, `)
 * → 띄어쓰기. 앞의 둘은 상한의 절반보다 뒤에 있을 때만 쓴다(너무 많이 버리지 않게). 끝에 남는 구분 기호는 뗀다.
 * 상한 안이면 byte-불변(공백 접기만).
 */
export function clipMetaDescription(raw: string, max = META_DESC_CLIP): string {
  const t = String(raw ?? '').replace(/\s+/g, ' ').trim()
  if (t.length <= max) return t
  const floor = Math.floor(max / 2)
  const tidy = (s: string) => s.replace(/[\s,·•\-/|:;(\[{]+$/u, '').trim()
  let sentence = -1
  for (let i = floor; i < max; i++) if (/[.!?]/.test(t[i]) && (t[i + 1] === ' ' || i + 1 === t.length)) sentence = i + 1
  if (sentence > 0) return t.slice(0, sentence)
  let clause = -1
  for (const sep of [' - ', ' · ', ' • ', ' / ', ' | ', ', ']) {
    const at = t.lastIndexOf(sep, max - (sep === ', ' ? 1 : 0))
    if (at >= floor && at + (sep === ', ' ? 1 : 0) <= max) clause = Math.max(clause, sep === ', ' ? at + 1 : at)
  }
  if (clause > 0) return tidy(t.slice(0, clause))
  const sp = t.lastIndexOf(' ', max)
  // 띄어쓰기가 앞쪽 절반에만 있으면(띄어쓰기 없는 긴 소개) 그 자리에서 자르면 내용이 통째로 사라진다 — 그때만 글자 수로.
  return tidy(sp >= floor ? t.slice(0, sp) : t.slice(0, max))
}

/** `base` 가 `min` 자 미만이면 `extras` 를 순서대로, `max` 를 넘지 않는 것만 덧붙인다. */
export function padMetaDescription(base: string, extras: readonly string[], min = META_DESC_MIN, max = META_DESC_MAX): string {
  let out = String(base ?? '').replace(/\s+/g, ' ').trim()
  for (const raw of extras) {
    if (out.length >= min) break
    const s = String(raw ?? '').replace(/\s+/g, ' ').trim()
    if (!s || out.includes(s)) continue
    const next = out ? `${out} ${s}` : s
    if (next.length <= max) out = next
  }
  return out
}

/**
 * 마크다운 본문 → 설명에 덧붙일 수 있는 **완결된 문장** 목록.
 * 제목·표·목록·이미지·코드·인용은 버리고 일반 문단의 문장만 남긴다(10~120자).
 */
export function markdownSentences(md: unknown, limit = 8): string[] {
  const text = String(md ?? '')
  if (!text) return []
  const out: string[] = []
  const lines = text.replace(/```[\s\S]*?```/g, '\n').split(/\n+/)
  for (const line0 of lines) {
    const line = line0.trim()
    if (!line || /^(#|>|\||[-*+] |\d+[.)] |!\[|<)/.test(line)) continue
    const plain = line
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\*\*|__|`/g, '')
      .replace(/\s+/g, ' ')
      .trim()
    for (const s of plain.split(/(?<=[.!?])\s+/)) {
      const t = s.trim()
      if (t.length >= 10 && t.length <= 120 && /[.!?]$/.test(t)) out.push(t)
      if (out.length >= limit) return out
    }
  }
  return out
}
