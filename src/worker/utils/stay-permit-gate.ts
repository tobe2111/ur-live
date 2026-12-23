/** 🏨 숙소 영업신고 확인 문 — 결제로 가는 길이 모두 여기를 지난다. 규칙 SSOT `shared/stay-permit.ts`. */
import { stayPermitOkSql } from '../../shared/stay-permit'
import { ensureSupplyMetaTable } from './product-supply-meta'

/**
 * 이 상품을 팔면 안 되는가. 숙소가 아니면 늘 false.
 * 조회가 실패하면 던진다(호출부가 오류로 답한다) — 못 읽은 것을 "확인됨" 으로 치지 않는다.
 */
export async function isStayPermitBlocked(DB: D1Database, productId: number): Promise<boolean> {
  await ensureSupplyMetaTable(DB)
  const row = await DB.prepare(`SELECT CASE WHEN ${stayPermitOkSql('p')} THEN 1 ELSE 0 END AS ok FROM products p WHERE p.id = ?`)
    .bind(productId).first<{ ok: number }>()
  return row?.ok === 0
}
