/**
 * 🔎 검색 화면의 **추천 검색어** (2026-12-22 대표 *"응 모두 한 번에 고쳐서 배포해줘"*).
 *
 * 종전엔 `popular_searches` 를 많이 찾은 순으로 냈는데, 라이브에 쌓인 말이 `이용권 · 프리미엄 · 서울 · 세트` 였다
 *   (검색 1~12회). 처음 온 손님이 눌러 볼 만한 말이 아니다. 그래서 우리가 고른 말을 낸다.
 *
 * 두 가지를 지킨다:
 *   · **누르면 결과가 나오는 말만** 낸다. 낼 때마다 손님과 같은 검색을 돌려 보고 0건이면 뺀다.
 *   · 이름을 사실대로 쓴다. 고른 말이므로 화면 라벨은 '추천 검색어' 다('인기' 라고 쓰면 거짓이다).
 */
import type { D1Database } from '@cloudflare/workers-types'
import { ProductRepository } from '../repositories/ProductRepository'
import type { SearchScope } from '../../../shared/search-page'

export const SEARCH_PICKS: readonly string[] = ['애견동반', '삼겹살', '숙소', '돈가스', '네일', '파스타', '마사지', '카페', '부산', '제주']

/** 교환권만 찾는 화면(`/search?scope=exchange`)의 말 (2026-12-26). 종전엔 위 목록을 같이 써서 '애견동반'·'숙소' 를 누르면 0건이었다. */
export const EXCHANGE_PICKS: readonly string[] = ['스타벅스', '메가커피', '투썸', '치킨', '피자', '버거', '케이크', '아이스크림', '편의점', '상품권']

export async function loadSearchPicks(db: D1Database, scope: SearchScope = 'voucher'): Promise<Array<{ keyword: string }>> {
  const exchange = scope === 'exchange'
  const picks = exchange ? EXCHANGE_PICKS : SEARCH_PICKS
  const hits = await Promise.all(picks.map(async (keyword) => {
    const repo = new ProductRepository(db)
    const rows = await repo.searchByText(keyword, exchange ? { dealOnly: true } : { voucherOnly: true }, 0, 1).catch(() => [])
    return rows.length > 0
  }))
  return picks.filter((_, i) => hits[i]).map((keyword) => ({ keyword }))
}
