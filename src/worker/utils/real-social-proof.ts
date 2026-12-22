/**
 * ⭐ 손님에게 보이는 후기 수, 별점, 구매 수는 **실제 손님 기록만** 센다 (SSOT).
 *
 * 2026-12-22 대표 *"교환권 가짜 후기부터 모두 고쳐줘"*. 2026-05-24 부터 판매자 없는 상품(교환권)과 시범 상품에
 * 만든 후기(`is_generated=1`, 약 11.9만 건)를 붙이고 구매 수를 '후기 수 × 3' 으로 채워 왔다.
 * 2026-11-26 에 시범 상품만 껐는데 라이브에는 그대로 나왔다. 매 배포마다 도는 DB 정비가 숨긴 후기까지 다시 세고
 * 구매 수를 또 ×3 으로 채웠기 때문이다. ⇒ 세는 조건을 여기 한 곳에 두고 정비, 트리거, 조회가 모두 이걸 쓴다.
 *
 * 만들던 코드(범용 시드, 어드민 생성 화면)는 같은 날 지웠다. 되살리려면 대표의 명시 지시가 필요하다.
 * 만든 후기 행은 지우지 않는다. 읽을 때 뺀다(11.9만 행을 고치면 D1 쓰기 한도를 먹는다).
 * 기록 docs/decisions/archive/2026-11-26-platform-auto-reviews.md · 가드 real-social-proof-2026-12-22.test.ts
 */

/**
 * 실제 손님이 쓴, 보이는 후기인가. `alias` 는 `product_reviews` 의 별칭.
 * `is_visible = 1` 을 함수로 감싸지 않는다. 감싸면 색인 idx_product_reviews_product(product_id, is_visible, created_at)의
 * 정렬 몫을 못 써서, 후기 많은 상품은 열 때마다 그 상품 후기를 전부 읽는다.
 */
export function realReviewSql(alias = ''): string {
  const a = alias ? `${alias}.` : ''
  return `${a}is_visible = 1 AND COALESCE(${a}is_generated,0) = 0`
}

/** 상품 하나의 실제 후기 수와 별점. `idExpr` 는 상품 id 를 가리키는 SQL 식(예: `products.id`, `NEW.product_id`, `?`). */
export const realReviewCountSql = (idExpr: string) =>
  `(SELECT COUNT(*) FROM product_reviews WHERE product_id = ${idExpr} AND ${realReviewSql()})`
export const realReviewAvgSql = (idExpr: string) =>
  `COALESCE((SELECT ROUND(AVG(rating), 1) FROM product_reviews WHERE product_id = ${idExpr} AND ${realReviewSql()}), 0)`

/** 실제로 결제된 수량(취소, 환불, 실패 제외). */
export const realSoldSql = (idExpr: string) =>
  `COALESCE((SELECT SUM(oi.quantity) FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE oi.product_id = ${idExpr} AND UPPER(o.status) IN ('PAID','DONE','PREPARING','SHIPPING','SHIPPED','DELIVERED','COMPLETED','CONFIRMED')), 0)`

/** 후기 숫자가 실제와 다른 상품만 고친다(멱등). 후기가 있거나 숫자가 남아 있는 상품만 본다. */
export const SYNC_REVIEW_NUMBERS_SQL = `
  UPDATE products SET
    review_count = ${realReviewCountSql('products.id')},
    avg_rating = ${realReviewAvgSql('products.id')}
  WHERE id IN (
    SELECT p.id FROM products p
     WHERE (COALESCE(p.review_count,0) > 0 OR COALESCE(p.avg_rating,0) > 0
            OR p.id IN (SELECT r.product_id FROM product_reviews r WHERE COALESCE(r.is_generated,0) = 0))
       AND (COALESCE(p.review_count,0) <> ${realReviewCountSql('p.id')}
            OR COALESCE(p.avg_rating,0) <> ${realReviewAvgSql('p.id')})
     LIMIT 1000
  )`

/**
 * 구매 수. **판매자 없는 상품만**(교환권, 시범). 지어낸 구매 수는 그쪽에만 붙었다.
 * 판매자 상품의 `sold_count` 는 주문이 직접 올리므로 건드리지 않는다.
 */
export const SYNC_SOLD_NUMBERS_SQL = `
  UPDATE products SET sold_count = ${realSoldSql('products.id')}
  WHERE id IN (
    SELECT p.id FROM products p
     WHERE p.seller_id IS NULL AND COALESCE(p.sold_count,0) > 0
       AND COALESCE(p.sold_count,0) <> ${realSoldSql('p.id')}
     LIMIT 1000
  )`

/** 후기가 들어오고, 가려지고, 지워질 때 상품 숫자를 맞추는 D1 트리거. DB 정비(repair-schema)가 지우고 다시 만든다. */
export const REVIEW_TRIGGER_REPAIRS: Array<{ desc: string; sql: string }> = (
  [['insert', 'INSERT', 'NEW'], ['update', 'UPDATE OF rating, is_visible', 'NEW'], ['delete', 'DELETE', 'OLD']] as const
).flatMap(([name, event, row]) => [
  { desc: `drop trigger: product_reviews_aggregate_${name}`, sql: `DROP TRIGGER IF EXISTS trg_product_reviews_aggregate_${name}` },
  { desc: `trigger: product_reviews_aggregate_${name} v3`, sql: `
      CREATE TRIGGER IF NOT EXISTS trg_product_reviews_aggregate_${name}
      AFTER ${event} ON product_reviews
      BEGIN
        UPDATE products SET
          review_count = ${realReviewCountSql(`${row}.product_id`)},
          avg_rating = ${realReviewAvgSql(`${row}.product_id`)},
          updated_at = datetime('now')
        WHERE id = ${row}.product_id;
      END
    ` },
])

/** 매시간 부르는 자리(cron). 바뀐 상품 수를 돌려준다. 맞는 상태면 0. */
export async function syncRealSocialProof(DB: D1Database): Promise<{ reviews: number; sold: number }> {
  const out = { reviews: 0, sold: 0 }
  for (let i = 0; i < 4; i++) {
    const r = await DB.prepare(SYNC_REVIEW_NUMBERS_SQL).run()
    const n = Number(r?.meta?.changes ?? 0)
    out.reviews += n
    if (n < 1000) break
  }
  for (let i = 0; i < 4; i++) {
    const r = await DB.prepare(SYNC_SOLD_NUMBERS_SQL).run()
    const n = Number(r?.meta?.changes ?? 0)
    out.sold += n
    if (n < 1000) break
  }
  return out
}
