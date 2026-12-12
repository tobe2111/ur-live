/**
 * 🛍️ 유어샵(`/u/:handle` · `/s/:store` · `/profile/:store`) 메타 설명 — 서버·클라 한 벌 (2026-12-12)
 *
 * **왜 있나(라이브 실측, Yeti UA)**: 유어샵 설명이 **14~33자**였다. 소개(`bio`)가 있으면 그 한 줄
 * (`전국의 맛집을 소개합니다.` 14자), 없으면 `홍대돈까스의 이용권·상품을 유어딜 유어샵에서 만나보세요.` 같은
 * 일반 문장이었다. 그 페이지가 **무엇을 얼마에** 파는지는 시드에 다 있는데 설명엔 한 글자도 없었다.
 *
 * **처방**: 화면이 실제로 그리는 것만 쓴다(지어내지 않는다) — 이름, 소개, 진열된 이용권·교환권·상품의
 * **개수**, 앞쪽 상품 몇 개의 이름과 판매가(할인율은 `priceDisplay` 와 같은 판정). 이용권이 있을 때만
 * 쓰는 법 한 줄을 덧붙인다. 155자 안에서 문장·항목 경계로 자른다(`clipMetaDescription`).
 *
 * ⚠️ 워커와 클라(`CuratorPage` · `SellerPublicPage`)가 **같은 함수**를 부른다 — 두 벌이면 JS 를 돌리는
 *    크롤러(Googlebot)와 안 돌리는 크롤러(Yeti)가 다른 설명을 본다(2026-10-14 에 값을 치른 그 클래스).
 * ⚠️ 지역은 넣지 않는다 — 셀러 시드에 매장 주소가 없고, 유어샵 핀은 여러 지역에 걸친다.
 * ⚠️ 워커가 import 한다 — React·i18n 을 끌어오지 말 것.
 */
import { priceDisplay } from '../price-display'
import { storeNameJoin } from './store-name-dedupe'
import { isVoucherCategory } from '../constants/voucher-categories'
import { formatNumber } from '../../utils/format'
import { clipMetaDescription, padMetaDescription, META_DESC_CLIP } from '../../utils/meta-description-pad'
import { ushopDescFallback } from '../ushop-share-card'

/** 핀(`product_name`)과 셀러 상품(`name`) 둘 다 받는다 — 두 시드 모양의 공통 부분집합. */
export interface UShopDescItem {
  name?: unknown
  product_name?: unknown
  price?: unknown
  original_price?: unknown
  discount_rate?: unknown
  category?: unknown
  deal_only?: unknown
  restaurant_name?: unknown
}

/** 업종 한 단어 — 카테고리 칩 명칭(식사/미용/숙소)과 같은 말(명칭 SSOT 2026-06-29). */
const KIND_WORD: Record<string, string> = { meal_voucher: '식사', beauty_voucher: '미용', stay_voucher: '숙소' }
const TOP_ITEMS = 3
/** 진열이 빈 유어샵에 덧붙이는 서비스 한 줄 — 이 가게가 아니라 유어샵이라는 표면이 무엇인지 말한다. */
const SERVICE_LINE = '유어딜 유어샵에서 동네 가게 이용권을 할인가로 사고 매장에서 QR이나 PIN을 보여 주면 바로 써요.'

/**
 * @param withStore 핀처럼 남의 가게 물건이 섞이면 `true`(가게 이름을 앞에 붙인다).
 *                  셀러 자기 가게면 `false` — 가게 이름이 곧 유어샵 이름이라 되풀이하지 않는다.
 */
export function ushopMetaDescription(
  shopName: unknown,
  bio: unknown,
  items: readonly UShopDescItem[] | null | undefined,
  withStore = false,
): string {
  const name = String(shopName ?? '').trim()
  const intro = String(bio ?? '').replace(/\s+/g, ' ').trim()
  const list = (Array.isArray(items) ? items : []).filter((x): x is UShopDescItem => !!x && !!String(x.name ?? x.product_name ?? '').trim())

  const exchange = list.filter((x) => Number(x.deal_only) === 1)
  const vouchers = list.filter((x) => Number(x.deal_only) !== 1 && isVoucherCategory(String(x.category ?? '')))
  const goods = list.length - exchange.length - vouchers.length
  // 업종 한 단어는 **모든** 이용권이 같은 업종일 때만(하나라도 다르거나 모르면 그냥 `이용권`).
  const kinds = [...new Set(vouchers.map((x) => KIND_WORD[String(x.category ?? '')] ?? ''))]
  const counts = [
    vouchers.length ? `${kinds.length === 1 && kinds[0] ? `${kinds[0]} ` : ''}이용권 ${vouchers.length}개` : '',
    exchange.length ? `교환권 ${exchange.length}개` : '',
    goods > 0 ? `상품 ${goods}개` : '',
  ].filter(Boolean).join(', ')

  const itemText = (x: UShopDescItem): string => {
    const nm = String(x.name ?? x.product_name ?? '').trim()
    const label = withStore ? storeNameJoin(x.restaurant_name, nm) : nm
    const pd = priceDisplay({ price: Number(x.price) || 0, original_price: Number(x.original_price) || 0, discount_rate: Number(x.discount_rate) || 0 })
    if (!(pd.price > 0)) return label
    // 교환권은 딜로 산다(SSOT `product-flow`) — 원 표기를 붙이지 않는다.
    if (Number(x.deal_only) === 1) return `${label} ${formatNumber(pd.price)}딜`
    return `${label} ${formatNumber(pd.price)}원${pd.discount > 0 ? `(${pd.discount}% 할인)` : ''}`
  }
  const top = list.slice(0, TOP_ITEMS).map(itemText).join(', ')

  const head = name ? `${name} 유어샵.` : ''
  if (!list.length) {
    // 진열이 비었으면 말할 사실이 이름·소개뿐이다 — 종전 폴백 문구를 그대로 쓴다(지어내지 않는다).
    const lead = intro || (name ? ushopDescFallback(name) : '')
    const only = clipMetaDescription([head, lead && !/[.!?]$/.test(lead) ? `${lead}.` : lead].filter(Boolean).join(' '))
    return padMetaDescription(only, [SERVICE_LINE], 80, META_DESC_CLIP)
  }
  const base = clipMetaDescription(
    [head, intro && !/[.!?]$/.test(intro) ? `${intro}.` : intro, counts ? `${counts}.` : '', top ? `${top}.` : '']
      .filter(Boolean).join(' '),
  )
  return padMetaDescription(base, [
    vouchers.length ? '유어딜에서 할인가로 사고 매장에서 QR이나 PIN을 보여 주면 바로 써요.' : '',
    '가격과 사용 방법을 한 페이지에서 확인하세요.',
  ], 120, META_DESC_CLIP)
}
