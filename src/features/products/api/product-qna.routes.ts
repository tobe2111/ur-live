/**
 * 💬 2026-12-14 상품 문의(Q&A) — 쇼핑 기본 기능 갭 #3.
 *   상품 상세에서 손님이 묻고, 그 상품의 판매자가 답한다. 종전엔 주문 *뒤* '문의'(매장 연락)만 있어
 *   **사기 전에 물어볼 곳이 없었다.**
 *
 *   GET  /api/products/qna/:productId          공개 목록(비밀글은 쓴 사람·판매자만 내용이 보인다)
 *   POST /api/products/qna/:productId          손님: 문의 남기기 { question, is_secret? }
 *   GET  /api/products/qna/seller/list         판매자: 내 상품 문의(?status=open|answered)
 *   PUT  /api/products/qna/answer/:qid         판매자·어드민: 답변(고쳐 쓰기 가능)
 *
 * 🔒 응답은 사람마다 다르다(비밀글) — 전부 `Cache-Control: private, no-store`. `/api/products/:id`
 *   의 publicCache 는 두 마디 경로에만 걸려 이 경로엔 안 닿지만, 기대지 않고 직접 막는다.
 * 🧱 새 표라 라이브 컬럼 사진에 없다 — 정의는 아래 ensure 하나다.
 */
import { Hono } from 'hono'
import type { Context } from 'hono'
import type { Env } from '../../../worker/types/env'
import { optionalAuth, requireAuth, requireUser, getCurrentUser } from '../../../worker/middleware/auth'
import { rateLimit } from '../../../worker/middleware/rate-limit'
import { safeError } from '../../../worker/utils/safe-error'
import { swallow } from '../../../worker/utils/swallow'
import { createDashboardNotification } from '../../notifications/api/dashboard-notifications.routes'
import { maskAskerName, QNA_MAX_LEN } from '../../../shared/product-qna'
import { intParam } from '../../../shared/pagination'

export const productQnaRoutes = new Hono<{ Bindings: Env }>()
productQnaRoutes.use('*', async (c, next) => { await next(); c.header('Cache-Control', 'private, no-store') })

const _done = new WeakSet<D1Database>()
export async function ensureProductQnaTable(DB: D1Database): Promise<void> {
  if (_done.has(DB)) return
  _done.add(DB)
  try {
    await DB.prepare(`
      CREATE TABLE IF NOT EXISTS product_questions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER NOT NULL,
        seller_id INTEGER,
        user_id TEXT NOT NULL,
        question TEXT NOT NULL,
        is_secret INTEGER NOT NULL DEFAULT 0,
        answer TEXT,
        answered_at DATETIME,
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','answered','hidden')),
        created_at DATETIME DEFAULT (datetime('now'))
      )
    `).run()
  } catch { /* already exists */ }
  try { await DB.prepare('CREATE INDEX IF NOT EXISTS idx_product_questions_product ON product_questions(product_id, created_at)').run() } catch { /* */ }
  try { await DB.prepare('CREATE INDEX IF NOT EXISTS idx_product_questions_seller ON product_questions(seller_id, status)').run() } catch { /* */ }
}

const idParam = (v: string | undefined) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null }

interface QRow { id: number; product_id: number; seller_id: number | null; user_id: string; question: string; is_secret: number; answer: string | null; answered_at: string | null; status: string; created_at: string; user_name: string | null }

// ── 공개 목록 ─────────────────────────────────────────────────────────────
productQnaRoutes.get('/:productId', optionalAuth(), async (c) => {
  try {
    const productId = idParam(c.req.param('productId'))
    if (!productId) return c.json({ success: false, error: '잘못된 상품입니다' }, 400)
    const { DB } = c.env
    await ensureProductQnaTable(DB)
    const viewer = getCurrentUser(c)
    const limit = Math.min(50, Math.max(1, intParam(c.req.query('limit'), 20)))
    const rows = await DB.prepare(`
      SELECT q.id, q.product_id, q.seller_id, q.user_id, q.question, q.is_secret, q.answer, q.answered_at, q.status, q.created_at, u.name AS user_name
      FROM product_questions q LEFT JOIN users u ON u.id = CAST(q.user_id AS INTEGER)
      WHERE q.product_id = ? AND q.status != 'hidden'
      ORDER BY q.created_at DESC, q.id DESC LIMIT ?
    `).bind(productId, limit).all<QRow>()
    const total = await DB.prepare(`SELECT COUNT(*) AS n FROM product_questions WHERE product_id = ? AND status != 'hidden'`).bind(productId).first<{ n: number }>()
    const data = (rows.results || []).map((q) => {
      const mine = viewer?.type === 'user' && String(viewer.id) === String(q.user_id)
      const isSeller = viewer?.type === 'admin' || (viewer?.type === 'seller' && Number(viewer.id) === Number(q.seller_id))
      const canSee = !q.is_secret || mine || isSeller
      return {
        id: q.id,
        is_secret: !!q.is_secret,
        mine,
        asker: maskAskerName(q.user_name),
        question: canSee ? q.question : null,
        answer: canSee ? q.answer : null,
        answered: !!q.answer,
        answered_at: q.answered_at,
        created_at: q.created_at,
      }
    })
    return c.json({ success: true, data, total: Number(total?.n) || 0 })
  } catch (err) {
    return safeError(c, err, '문의를 불러오지 못했습니다', '[product-qna:list]')
  }
})

// ── 손님: 문의 남기기 ─────────────────────────────────────────────────────
productQnaRoutes.post('/:productId', rateLimit({ action: 'product_qna_ask', max: 10, windowSec: 3600 }), requireUser(), async (c) => {
  try {
    const user = getCurrentUser(c)
    if (!user) return c.json({ success: false, error: '로그인이 필요합니다' }, 401)
    const productId = idParam(c.req.param('productId'))
    if (!productId) return c.json({ success: false, error: '잘못된 상품입니다' }, 400)
    const body = await c.req.json<{ question?: string; is_secret?: boolean }>().catch(() => ({} as { question?: string; is_secret?: boolean }))
    const question = String(body.question || '').trim()
    if (question.length < 2) return c.json({ success: false, error: '문의 내용을 적어 주세요' }, 400)
    if (question.length > QNA_MAX_LEN) return c.json({ success: false, error: `문의는 ${QNA_MAX_LEN}자까지 쓸 수 있어요` }, 400)
    const { DB } = c.env
    await ensureProductQnaTable(DB)
    const product = await DB.prepare('SELECT id, name, seller_id FROM products WHERE id = ?').bind(productId).first<{ id: number; name: string | null; seller_id: number | null }>()
    if (!product) return c.json({ success: false, error: '상품을 찾을 수 없습니다' }, 404)
    const ins = await DB.prepare('INSERT INTO product_questions (product_id, seller_id, user_id, question, is_secret) VALUES (?, ?, ?, ?, ?)')
      .bind(productId, product.seller_id, String(user.id), question, body.is_secret ? 1 : 0).run()
    if (product.seller_id) {
      createDashboardNotification(DB, 'seller', String(product.seller_id), 'product_question', '새 상품 문의', `${product.name || '상품'} — ${question.slice(0, 40)}`, '/seller/product-questions').catch(swallow('product-qna:notify'))
    }
    return c.json({ success: true, message: '문의를 남겼어요. 판매자가 답하면 알려드릴게요.', data: { id: Number(ins.meta?.last_row_id) } })
  } catch (err) {
    return safeError(c, err, '문의를 남기지 못했습니다', '[product-qna:ask]')
  }
})

// ── 판매자: 내 상품 문의 ─────────────────────────────────────────────────
productQnaRoutes.get('/seller/list', requireAuth(), async (c) => {
  try {
    const user = getCurrentUser(c)
    if (!user || user.type !== 'seller') return c.json({ success: false, error: 'forbidden' }, 403)
    const { DB } = c.env
    await ensureProductQnaTable(DB)
    const status = c.req.query('status')
    const filter = status === 'open' || status === 'answered' ? ' AND q.status = ?' : " AND q.status != 'hidden'"
    const binds: unknown[] = [Number(user.id)]
    if (status === 'open' || status === 'answered') binds.push(status)
    const rows = await DB.prepare(`
      SELECT q.id, q.product_id, q.question, q.is_secret, q.answer, q.answered_at, q.status, q.created_at, p.name AS product_name
      FROM product_questions q LEFT JOIN products p ON p.id = q.product_id
      WHERE q.seller_id = ?${filter}
      ORDER BY (q.status = 'open') DESC, q.created_at DESC LIMIT 200
    `).bind(...binds).all()
    return c.json({ success: true, data: rows.results || [] })
  } catch (err) {
    return safeError(c, err, '문의 목록을 불러오지 못했습니다', '[product-qna:seller-list]')
  }
})

// ── 판매자·어드민: 답변 ───────────────────────────────────────────────────
async function answer(c: Context<{ Bindings: Env }>) {
  const user = getCurrentUser(c)
  if (!user || (user.type !== 'seller' && user.type !== 'admin')) return c.json({ success: false, error: 'forbidden' }, 403)
  const qid = idParam(c.req.param('qid'))
  if (!qid) return c.json({ success: false, error: '잘못된 문의입니다' }, 400)
  const body = await c.req.json<{ answer?: string }>().catch(() => ({} as { answer?: string }))
  const text = String(body.answer || '').trim()
  if (!text) return c.json({ success: false, error: '답변을 적어 주세요' }, 400)
  if (text.length > QNA_MAX_LEN) return c.json({ success: false, error: `답변은 ${QNA_MAX_LEN}자까지 쓸 수 있어요` }, 400)
  const { DB } = c.env
  await ensureProductQnaTable(DB)
  const q = await DB.prepare('SELECT id, seller_id, user_id, product_id, answer FROM product_questions WHERE id = ?').bind(qid)
    .first<{ id: number; seller_id: number | null; user_id: string; product_id: number; answer: string | null }>()
  if (!q) return c.json({ success: false, error: '문의를 찾을 수 없습니다' }, 404)
  if (user.type !== 'admin' && Number(q.seller_id) !== Number(user.id)) return c.json({ success: false, error: 'forbidden' }, 403)
  await DB.prepare(`UPDATE product_questions SET answer = ?, answered_at = datetime('now'), status = 'answered' WHERE id = ?`).bind(text, qid).run()
  if (!q.answer) { // 첫 답변일 때만 알린다 — 고쳐 쓸 때마다 알림이 가지 않게
    try {
      const { notifyUser } = await import('../../../lib/notifications')
      await notifyUser(DB, String(q.user_id), 'product_question_answered', '상품 문의에 답변이 달렸어요', text.slice(0, 60), `/products/${q.product_id}#qna`)
    } catch { /* fire and forget */ }
  }
  return c.json({ success: true, message: '답변을 등록했어요' })
}
productQnaRoutes.put('/answer/:qid', rateLimit({ action: 'product_qna_answer', max: 60, windowSec: 60 }), requireAuth(), async (c) => {
  try { return await answer(c) } catch (err) { return safeError(c, err, '답변을 등록하지 못했습니다', '[product-qna:answer]') }
})
