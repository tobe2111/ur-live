/** 🔎 '내 가게 찾기' 한 칸에 적은 것이 사업자번호인가 코드인가 — 순수 함수(시험이 직접 돌린다). */
import { formatBizNo } from '@/utils/format-kr'

/** 숫자 10자리면 그 번호, 아니면 null(= 코드로 본다). */
export function bizNoOf(v: string): string | null {
  const n = v.replace(/[\s-]/g, '')
  return /^\d{10}$/.test(n) ? n : null
}

/** 숫자만 적는 동안은 사업자번호 모양(000-00-00000), 글자가 섞이면 코드(대문자)로 그대로 둔다. */
export function formatFindKey(v: string): string {
  return /^[\d\s-]*$/.test(v) ? formatBizNo(v) : v.toUpperCase()
}
