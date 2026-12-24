/**
 * 🏷️ 인허가 자료의 업종·상호를 손님 말로 (2026-12-24 라이브 점검).
 *   화면에 "일반조리판매 · 화장ㆍ분장 미용업 · 기타 휴게음식점" 이 그대로 나왔다. 허가 서류의 말이라 무슨 가게인지 읽히지 않는다.
 *   새 가게 · 상권 리포트 · 홈 띠가 같은 함수를 쓴다. 모르는 업종은 지어내지 않고 큰 갈래(식당·카페·미용)로만 말한다.
 */
const BY_CATEGORY: Record<string, string> = { 일반음식점: '식당', 휴게음식점: '카페·간식', 미용업: '미용' }
const KINDS: Array<[RegExp, string]> = [
  [/종합미용업|일반미용업/, '미용실'], [/네일미용업/, '네일'], [/피부미용업/, '피부관리'], [/화장.*미용업/, '메이크업'],
  [/커피숍|다방|전통찻집|떡카페/, '카페'], [/아이스크림/, '아이스크림'], [/패스트푸드/, '패스트푸드'], [/푸드트럭/, '푸드트럭'], [/키즈카페/, '키즈카페'],
  [/^한식/, '한식'], [/^일식/, '일식'], [/^중국식/, '중식'], [/^경양식/, '양식'], [/^분식|^김밥/, '분식'], [/^횟집/, '횟집'], [/^뷔페/, '뷔페'],
  [/^식육/, '고기구이'], [/^외국음식/, '외국 음식'], [/^호프|^통닭/, '호프·치킨'], [/^정종|^감성주점/, '주점'], [/^라이브카페/, '라이브카페'],
]
export function openingKind(uptae: string | null | undefined, category: string | null | undefined): string {
  const out: string[] = []
  for (const part of String(uptae || '').split(',').map((s) => s.trim())) {
    const hit = KINDS.find(([re]) => re.test(part))?.[1]
    if (hit && !out.includes(hit)) out.push(hit)
  }
  return out.slice(0, 2).join('·') || BY_CATEGORY[category || ''] || String(category || '')
}

/** 상호 뒤에 붙은 허가 조건 표시만 뗀다. 지점·영문 이름 괄호는 상호의 일부라 그대로 둔다. */
export const openingName = (name: string | null | undefined): string =>
  String(name || '').replace(/\s*\((?:한시적?|조건부|임시|일부)\)/g, '').trim() || String(name || '')
