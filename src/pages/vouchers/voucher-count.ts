/**
 * 🔢 교환권 제목 옆 개수 (2026-12-23 대표 승인).
 * 종전엔 받아 온 줄 수에 `+` 를 붙여 "커피/음료 교환권 20+" 라고 적었는데 바로 왼쪽 메뉴는 같은 분류를 775 라고 적고 있었다.
 * 이제 메뉴와 **같은 자료**(`/api/vouchers/categories`)의 개수를 쓴다. 다 받았으면 받은 수, 아직 모르면 빈칸(지어내지 않는다).
 */
interface Section { category: string; count: number; brands: { brand_name: string; cnt: number }[] }

export function voucherShownTotal(o: { sections: Section[]; category: string; brand: string; loaded: number; hasMore: boolean }): string {
  if (!o.hasMore) return o.loaded.toLocaleString('ko-KR')
  const scope = o.category ? o.sections.filter(s => s.category === o.category) : o.sections
  const total = o.brand
    ? scope.reduce((n, s) => n + (Number(s.brands.find(b => b.brand_name === o.brand)?.cnt) || 0), 0)
    : scope.reduce((n, s) => n + (Number(s.count) || 0), 0)
  return total >= o.loaded && total > 0 ? total.toLocaleString('ko-KR') : ''
}
