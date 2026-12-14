/**
 * 🧩 2026-12-14 2축 옵션(색상 × 사이즈) — 쇼핑 기본 기능 갭 #6.
 *
 * ## 표를 바꾸지 않는 이유
 * `product_options` 한 행 = 고를 수 있는 것 하나(재고·가격 가감이 그 행에 붙는다). 장바구니·주문·
 * 재고 차감·환불 복원이 전부 `option_id` 하나로 돈다. 그래서 2축은 **조합마다 한 행**으로 저장한다:
 *   option_type = "색상 / 사이즈"  ·  option_value = "블랙 / M"
 * 주문·재고 경로는 한 줄도 안 바뀌고, 화면만 이 모양을 알아보고 두 줄로 나눠 보여 준다.
 * 모양이 아닌 옛 옵션(한 축)은 지금처럼 한 줄 목록으로 나온다.
 */

export const OPTION_AXIS_SEP = ' / '

export interface OptionLike {
  id?: number | string
  option_type?: string | null
  option_value?: string | null
  price_adjustment?: number | null
  stock?: number | null
}

export interface OptionMatrix<T extends OptionLike> {
  axes: [string, string]
  first: string[]
  second: string[]
  find: (a: string, b: string) => T | undefined
}

const split = (s: string | null | undefined) => String(s ?? '').split(OPTION_AXIS_SEP).map((x) => x.trim())

/** 모든 옵션이 같은 "축1 / 축2" 이름이고 값도 둘로 나뉘면 2축으로 본다. 아니면 null(한 줄 목록). */
export function parseOptionMatrix<T extends OptionLike>(options: readonly T[]): OptionMatrix<T> | null {
  if (!options || options.length < 2) return null
  const type0 = String(options[0].option_type ?? '')
  const axes = split(type0)
  if (axes.length !== 2 || !axes[0] || !axes[1]) return null
  const first: string[] = []
  const second: string[] = []
  const map = new Map<string, T>()
  for (const o of options) {
    if (String(o.option_type ?? '') !== type0) return null
    const v = split(o.option_value)
    if (v.length !== 2 || !v[0] || !v[1]) return null
    if (!first.includes(v[0])) first.push(v[0])
    if (!second.includes(v[1])) second.push(v[1])
    map.set(`${v[0]}\u0000${v[1]}`, o)
  }
  return { axes: [axes[0], axes[1]], first, second, find: (a, b) => map.get(`${a}\u0000${b}`) }
}

/** 판매자 입력 "블랙, 화이트" → ["블랙","화이트"] (빈칸·중복 제거, 구분자 문자는 못 쓴다) */
export function parseAxisValues(input: string): string[] {
  const out: string[] = []
  for (const raw of String(input ?? '').split(/[,\n]/)) {
    const v = raw.replace(/\//g, '').trim().slice(0, 40)
    if (v && !out.includes(v)) out.push(v)
  }
  return out
}

/** 두 축의 모든 조합을 옵션 행으로 만든다(최대 100조합 — 화면·재고 관리가 감당할 수 있는 선). */
export const MAX_OPTION_COMBINATIONS = 100
export function buildOptionCombinations(
  axis1: string, values1: string[], axis2: string, values2: string[],
  base: { stock: number; price_adjustment?: number },
): Array<{ option_type: string; option_value: string; price_adjustment: number; stock: number }> {
  const a1 = axis1.replace(/\//g, '').trim()
  const a2 = axis2.replace(/\//g, '').trim()
  if (!a1 || !a2 || values1.length === 0 || values2.length === 0) return []
  const rows: Array<{ option_type: string; option_value: string; price_adjustment: number; stock: number }> = []
  for (const v1 of values1) for (const v2 of values2) {
    if (rows.length >= MAX_OPTION_COMBINATIONS) return rows
    rows.push({ option_type: `${a1}${OPTION_AXIS_SEP}${a2}`, option_value: `${v1}${OPTION_AXIS_SEP}${v2}`, price_adjustment: Math.round(base.price_adjustment ?? 0), stock: Math.max(0, Math.floor(base.stock)) })
  }
  return rows
}
