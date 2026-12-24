/**
 * 🔎 0건일 때 **막다른 길을 만들지 않는다** (2026-12-24 대표 "모두 고쳐서 배포").
 *   라이브: '강남 네일' 은 강남 4곳 · 네일 3개가 있는데 "없어요" 로 끝났고, '스타벅스' 는 교환권으로 팔면서 "없어요" 였다.
 *   ① 낱말이 둘 이상이면 동네를 빼고 다시 찾는다(붙여 쓴 '강남네일' 도 가른다). ② 교환권에 있으면 그렇다고 알린다.
 *   없는 것을 있는 척하지 않는다: 화면은 "강남에는 아직 없어요" 를 먼저 말하고, 무엇을 대신 보여 주는지 적는다.
 *   0건일 때만 돈다(평소 검색에는 쿼리가 늘지 않는다).
 */
import { isRegionName, tokenizeQuery } from '../repositories/search-query'

export interface RelaxRow { name?: string | null; restaurant_name?: string | null; restaurant_address?: string | null }
export interface RelaxResult { has_exchange?: true; relaxed?: { query: string; dropped: string; items: RelaxRow[] } }
type Search = (q: string, scope: 'voucher' | 'exchange', limit: number) => Promise<RelaxRow[]>

export const RELAX_LIMIT = 12
/** 붙여 쓴 검색어를 가를 끝말. 긴 말부터 본다. */
const TAIL_WORDS = ['속눈썹', '삼겹살', '브런치', '오마카세', '쌀국수', '케이크', '네일아트', '미용실', '네일', '왁싱', '맛집', '카페', '숙소', '펜션', '초밥', '피자', '파스타', '국밥', '헤어', '치킨', '커피']

export function splitCompound(q: string): string[] {
  const tokens = tokenizeQuery(q)
  if (tokens.length !== 1) return tokens
  const tail = [...TAIL_WORDS].sort((a, b) => b.length - a.length).find((w) => tokens[0].endsWith(w) && tokens[0].length >= w.length + 2)
  return tail ? [tokens[0].slice(0, -tail.length), tail] : tokens
}

/** 이 말이 동네인가: 시·도 이름이거나, 찾은 것들의 주소에만 있고 이름에는 없다. */
const isPlace = (word: string, rows: RelaxRow[]) => isRegionName(word) || (rows.length > 0 && rows.every((r) =>
  String(r.restaurant_address || '').includes(word) && !`${r.name || ''} ${r.restaurant_name || ''}`.includes(word)))

export async function relaxSearch(q: string, search: Search): Promise<RelaxResult> {
  const out: RelaxResult = {}
  const words = splitCompound(q)
  const [exchange, ...hits] = await Promise.all([
    search(q, 'exchange', 1),
    ...(words.length > 1 ? words.map((w) => search(w, 'voucher', RELAX_LIMIT)) : []),
  ])
  if (exchange.length) out.has_exchange = true
  if (words.length < 2) return out
  // 붙여 쓴 말은 띄어서 다시 찾으면 그대로 나올 수 있다('서울맛집' → '서울 맛집').
  if (tokenizeQuery(q).length === 1) {
    const both = await search(words.join(' '), 'voucher', RELAX_LIMIT)
    if (both.length) return { ...out, relaxed: { query: words.join(' '), dropped: '', items: both } }
  }
  const found = words.map((w, i) => ({ w, rows: hits[i], place: isPlace(w, hits[i]) })).filter((x) => x.rows.length)
  // 무엇을 찾는지(네일)가 어디(강남)보다 먼저다. 동네만 남으면 그 동네 것을 보여 준다.
  const pick = found.filter((x) => !x.place).pop() ?? found[0]
  if (pick) out.relaxed = { query: pick.w, dropped: words.filter((w) => w !== pick.w).join(' '), items: pick.rows }
  return out
}
