/**
 * 💬 2026-12-14 상품 문의 — 화면·서버 공용 규칙(순수).
 */
export const QNA_MAX_LEN = 1000

/** 문의한 사람 이름은 가운데를 가린다 — "정지원" → "정*원", "김철" → "김*", 없으면 "구매자". */
export function maskAskerName(name: string | null | undefined): string {
  const n = String(name || '').trim()
  if (!n) return '구매자'
  const chars = Array.from(n)
  if (chars.length === 1) return `${chars[0]}*`
  if (chars.length === 2) return `${chars[0]}*`
  return `${chars[0]}${'*'.repeat(chars.length - 2)}${chars[chars.length - 1]}`
}
