/**
 * 만든 후기 정리 (어드민 전용): 상품별 조회, 만든 후기 삭제, 이름 채우기, 숫자 다시 맞추기.
 *
 * 🛑 2026-12-22 (대표 "교환권 가짜 후기부터 모두 고쳐줘"): 후기를 **만들던** 길(가져오기, 자동 생성, 대량 생성,
 *   상품별 생성, 빈 상품 채우기)은 전부 지웠다. 되살리지 말 것. 세는 규칙은 worker/utils/real-social-proof.ts.
 */
import { Hono } from 'hono';
import { safeError } from '@/worker/utils/safe-error'
import { cors } from 'hono/cors';
import type { Env } from '@/worker/types/env';
import { syncRealSocialProof } from '@/worker/utils/real-social-proof';
export const adminReviewGeneratorRoutes = new Hono<{ Bindings: Env }>();

function safeAdminError(err: unknown, _env: Env): string {
  // 🛡️ 2026-05-21: admin endpoint 는 admin auth 통과한 호출만 도달 — production 에서도
  //   에러 message 노출 안전 (어드민 디버깅 우선). stack 은 미노출.
  const msg = err instanceof Error ? err.message : String(err);
  return msg.slice(0, 300);
}

adminReviewGeneratorRoutes.get('/reviews/product/:productId', cors(), async (c) => {
  try {
    const DB = c.env.DB;
    const productId = c.req.param('productId');
    const { results } = await DB.prepare('SELECT * FROM product_reviews WHERE product_id = ? ORDER BY created_at DESC LIMIT 100').bind(productId).all();
    return c.json({ success: true, data: results ?? [] });
  } catch (err) {
    return c.json({ success: false, error: safeAdminError(err, c.env) }, 500);
  }
});

adminReviewGeneratorRoutes.delete('/reviews/generated/:productId', cors(), async (c) => {
  try {
    const DB = c.env.DB;
    const productId = c.req.param('productId');
    const result = await DB.prepare('DELETE FROM product_reviews WHERE product_id = ? AND is_generated = 1').bind(productId).run();
    // 상품의 후기 숫자는 D1 삭제 트리거가 맞춘다(real-social-proof.ts · 매시간 맞춤이 한 번 더 확인).
    return c.json({ success: true, message: `${result.meta.changes}개 생성 리뷰 삭제됨` });
  } catch (err) {
    return c.json({ success: false, error: safeAdminError(err, c.env) }, 500);
  }
});

// 🛡️ 2026-05-19: 교환권 전체 생성 리뷰 일괄 삭제 (롤백용).
adminReviewGeneratorRoutes.delete('/reviews/generated-bulk-vouchers', cors(), async (c) => {
  try {
    const DB = c.env.DB;
    // 🛡️ 2026-05-21: query scope 추가 (생성 endpoint 와 대칭).
    //   vouchers / admin / all (default all — 모든 is_generated=1 삭제).
    const scopeRaw = c.req.query('scope') || 'all';
    const scope = scopeRaw === 'vouchers' || scopeRaw === 'admin' ? scopeRaw : 'all';

    const dealOnlyClause = scope === 'vouchers'
      ? 'AND product_id IN (SELECT id FROM products WHERE deal_only = 1)'
      : scope === 'admin'
      ? 'AND product_id IN (SELECT id FROM products WHERE deal_only = 0 OR deal_only IS NULL)'
      : '';

    const result = await DB.prepare(
      `DELETE FROM product_reviews WHERE is_generated = 1 ${dealOnlyClause}`
    ).run();
    return c.json({ success: true, scope, deleted: result.meta.changes });
  } catch (err) {
    return c.json({ success: false, error: safeAdminError(err, c.env) }, 500);
  }
});

// 🛡️ 2026-05-21: 기존 리뷰의 user_name backfill (사용자 요청 — "이미 생성된 리뷰들 이름도 바꿔줄거야?").
//   대상: product_reviews.user_name IS NULL AND user_id 가 users 테이블 매칭 가능.
//   동작: users.name 을 한국어 마스킹 후 UPDATE.
//     1글자: 그대로 / 2글자: 첫+* / 3+글자: 첫+*+끝.
//   idempotent — user_name 이미 있으면 skip. 반복 호출 안전.
//   매일 18 UTC repair-schema cron 에 통합 (사용자가 수동 호출 안 해도 자동 fix).
adminReviewGeneratorRoutes.post('/reviews/backfill-user-names', cors(), async (c) => {
  try {
    const DB = c.env.DB;
    // user_name 컬럼 ensure (혹시 모를 환경 대비).
    await DB.prepare(`ALTER TABLE product_reviews ADD COLUMN user_name TEXT`).run().catch(() => null);

    // 사전 카운트.
    const beforeNull = await DB.prepare(
      `SELECT COUNT(*) as cnt FROM product_reviews WHERE user_name IS NULL OR user_name = ''`
    ).first<{ cnt: number }>().catch(() => null);

    // 핵심 UPDATE — users 테이블 JOIN 으로 name 가져와서 마스킹.
    //   D1 SQLite UPDATE FROM 미지원 → subquery 패턴.
    const result = await DB.prepare(`
      UPDATE product_reviews
         SET user_name = (
           SELECT CASE
             WHEN name IS NULL OR name = '' THEN NULL
             WHEN LENGTH(name) = 1 THEN name
             WHEN LENGTH(name) = 2 THEN SUBSTR(name, 1, 1) || '*'
             ELSE SUBSTR(name, 1, 1) || '*' || SUBSTR(name, -1, 1)
           END
           FROM users WHERE id = product_reviews.user_id
         )
       WHERE (user_name IS NULL OR user_name = '')
         AND EXISTS (
           SELECT 1 FROM users WHERE id = product_reviews.user_id AND name IS NOT NULL AND name != ''
         )
    `).run();

    const afterNull = await DB.prepare(
      `SELECT COUNT(*) as cnt FROM product_reviews WHERE user_name IS NULL OR user_name = ''`
    ).first<{ cnt: number }>().catch(() => null);

    return c.json({
      success: true,
      data: {
        before_null: beforeNull?.cnt ?? 0,
        after_null: afterNull?.cnt ?? 0,
        updated: result.meta.changes,
        note: '리뷰 user_name 백필 완료. user_name IS NULL 인 row 는 user_id ↔ users.name 매칭 안 됨 (탈퇴/시스템 등) — 기존 SUBSTR fallback 사용.',
      },
    });
  } catch (err) {
    return c.json({
      success: false,
      error: `backfill 실패: ${(err as Error).message.slice(0, 200)}`,
    }, 500);
  }
});

// 상품의 후기 수, 별점, 구매 수를 실제 손님 기록에 다시 맞춘다(매시간 cron 과 같은 함수).
adminReviewGeneratorRoutes.post('/reviews/backfill-aggregate', cors(), async (c) => {
  try {
    const r = await syncRealSocialProof(c.env.DB);
    return c.json({ success: true, data: { updated: r.reviews, sold: r.sold } });
  } catch (e) {
    return safeError(c, e, '요청 처리 중 오류가 발생했습니다', '[admin]');
  }
});

export default adminReviewGeneratorRoutes;
