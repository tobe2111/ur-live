/**
 * 📄 상품 일괄 등록 표 읽기 (2026-12-24)
 *
 * 🩸 양식의 머리글은 `상품명*`·`판매가격*` 인데 올리는 쪽은 `상품명`·`가격` 을 찾아서, 양식대로 적으면 **한 줄도** 등록되지 않았다.
 *   같은 상품의 옵션 줄(화이트/블랙)은 상품 두 개가 될 모양이었다. ⇒ 머리글을 한 곳에서 읽고, 같은 이름의 줄은 옵션으로 묶는다.
 */
export type SheetOption = { option_type: string; option_value: string; price_adjustment: number; stock: number }
export type SheetProduct = {
  name: string; description: string; price: number; original_price: number | null; stock: number
  category: string; image_url: string; options: SheetOption[]
}
export type SheetErrorCode = 'noName' | 'noPrice' | 'badStock' | 'badCategory' | 'badImage'
export type SheetError = { line: number; name: string; code: SheetErrorCode }

/** 양식의 예시 줄은 이 말로 시작한다 — 지우지 않고 올려도 상품이 되지 않는다. */
export const EXAMPLE_PREFIX = '(예시)'

const FIELD: Record<string, string> = {
  상품명: 'name', name: 'name',
  상품설명: 'description', 설명: 'description', description: 'description',
  판매가격: 'price', 판매가: 'price', 가격: 'price', price: 'price',
  비교가격: 'original', 정가: 'original', '정가(비교가격)': 'original', original_price: 'original',
  재고수량: 'stock', 재고: 'stock', stock: 'stock',
  카테고리: 'category', 대카테고리: 'category', category: 'category',
  이미지url: 'image', 이미지: 'image', 메인이미지url1: 'image', image_url: 'image',
  옵션타입: 'optType', 옵션값: 'optValue', 옵션추가금액: 'optPrice', 옵션재고: 'optStock',
}
const CATEGORY: Record<string, string> = {
  패션: 'fashion', 뷰티: 'beauty', 식품: 'food', 전자기기: 'electronics', 라이프스타일: 'lifestyle',
  fashion: 'fashion', beauty: 'beauty', food: 'food', electronics: 'electronics', lifestyle: 'lifestyle',
}
const headKey = (h: string) => h.replace(/[\s*\uFEFF]/g, '').toLowerCase()

/** 따옴표 안의 쉼표·줄바꿈까지 지키는 CSV 읽기. */
export function parseTable(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], cell = '', quoted = false
  const s = text.replace(/^\uFEFF/, '')
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (quoted) {
      if (ch !== '"') cell += ch
      else if (s[i + 1] === '"') { cell += '"'; i++ }
      else quoted = false
    } else if (ch === '"') quoted = true
    else if (ch === ',') { row.push(cell.trim()); cell = '' }
    else if (ch === '\n') { row.push(cell.trim()); rows.push(row); row = []; cell = '' }
    else if (ch !== '\r') cell += ch
  }
  if (cell || row.length) { row.push(cell.trim()); rows.push(row) }
  return rows
}

/** "39,000원" 도 39000 으로. 숫자가 아니면 NaN. */
const num = (v: string) => (v ? Number(v.replace(/[,\s원₩개]/g, '')) : NaN)

export function readProductSheet(text: string): { products: SheetProduct[]; errors: SheetError[] } {
  const [head = [], ...body] = parseTable(text)
  const cols = head.map((h) => FIELD[headKey(h)])
  const products: SheetProduct[] = []
  const errors: SheetError[] = []
  const byName = new Map<string, SheetProduct>()
  body.forEach((cells, i) => {
    const r: Record<string, string> = {}
    cols.forEach((k, c) => { if (k) r[k] = cells[c] || '' })
    const name = r.name || ''
    if (cells.every((c) => !c) || name.startsWith(EXAMPLE_PREFIX) || cells[0]?.startsWith('#')) return
    const fail = (code: SheetErrorCode) => { errors.push({ line: i + 2, name, code }) }
    if (!name) return fail('noName')
    const option = r.optType && r.optValue
      ? { option_type: r.optType, option_value: r.optValue, price_adjustment: num(r.optPrice) || 0, stock: num(r.optStock) || 0 } : null
    const same = byName.get(name)
    if (same && option) { same.options.push(option); return }
    const price = num(r.price)
    if (!(price > 0)) return fail('noPrice')
    const stock = num(r.stock)
    if (!Number.isInteger(stock) || stock < 0) return fail('badStock')
    const category = r.category ? CATEGORY[r.category.toLowerCase()] : 'lifestyle'
    if (!category) return fail('badCategory')
    if (r.image && !/^https:\/\//i.test(r.image)) return fail('badImage')
    const original = num(r.original)
    const p: SheetProduct = {
      name, description: r.description || '', price, original_price: original > price ? original : null, stock,
      category, image_url: r.image || '', options: option ? [option] : [],
    }
    products.push(p)
    byName.set(name, p)
  })
  return { products, errors }
}
