/**
 * 🔔 소개비 협업 — 단계가 바뀌면 **상대에게** 알린다 (2026-12-22).
 *
 * 왜: 제안·수락·거절·글 제출·승인·반려가 전부 표만 바꾸고 끝났다. 상대는 정산 화면을 우연히 열어야만
 * 알 수 있었고, '소개비 요청' 버튼으로 매장이 제안을 보내도 소개자는 답이 온 줄 몰랐다.
 *
 * 같은 사람에게 같은 내용은 하루 한 번만 간다(제안을 고쳐 눌러도 알림이 쌓이지 않는다).
 * 알림 실패가 협업 처리를 되돌리면 안 되므로 절대 던지지 않는다.
 */
import type { D1Database } from '@cloudflare/workers-types'
import { notifySeller, notifyUser } from '@/lib/notifications'
import { swallow } from '../../../../worker/utils/swallow'
import { DEAL_TPL, later, msgDealOffer, msgDealRequest, msgDealStarted, sendDealAlimtalkToStore, sendDealAlimtalkToUser } from './deal-alimtalk'

export type DealEvent =
  | 'seller_proposed' | 'proof_approved' | 'proof_rejected' | 'seller_accepted' | 'seller_rejected' // → 소개자
  | 'influencer_proposed' | 'proof_submitted' | 'influencer_accepted' | 'influencer_rejected' | 'code_joined' | 'code_pending' // → 매장

const USER_LINK = '/influencer/settlement'
const SELLER_LINK = '/seller/influencer-deals'

type DealRow = {
  seller_id: number; influencer_id: string; commission_pct: number; requires_content_proof: number | null
  store: string | null; person: string | null; handle: string | null; phone?: string | null
}
type Ctx = { env: { DB: D1Database }; executionCtx: { waitUntil(p: Promise<unknown>): void } }

const personLabel = (d: DealRow) => (d.handle ? `@${d.handle}` : (d.person || `회원 #${d.influencer_id}`))

export function dealMessage(event: DealEvent, d: DealRow): { to: 'user' | 'seller'; title: string; message: string } {
  const store = d.store || '매장'
  const who = personLabel(d)
  const pct = `${Number(d.commission_pct)}%`
  switch (event) {
    case 'seller_proposed': return { to: 'user', title: `${store} 소개비 ${pct} 제안`,
      message: d.requires_content_proof ? '소개 글 링크를 보내면 매장이 확인하고 시작해요.' : '수락하면 그때부터 내 링크로 팔린 이용권에 소개비가 붙어요.' }
    case 'proof_approved': return { to: 'user', title: `${store} 협업 시작`, message: `소개 글이 승인됐어요. 지금부터 소개비 ${pct}가 붙어요.` }
    case 'proof_rejected': return { to: 'user', title: `${store}에서 소개 글을 돌려보냈어요`, message: '글을 고친 뒤 링크를 다시 보내 주세요.' }
    case 'seller_accepted': return { to: 'user', title: `${store} 협업 시작`, message: `매장이 수락했어요. 지금부터 소개비 ${pct}가 붙어요.` }
    case 'seller_rejected': return { to: 'user', title: `${store}에서 협업을 거절했어요`, message: '다른 매장에 소개비를 요청할 수 있어요.' }
    case 'influencer_proposed': return { to: 'seller', title: `소개비 ${pct} 제안 · ${who}`, message: `${who}님이 협업을 제안했어요. 수락하거나 거절해 주세요.` }
    case 'proof_submitted': return { to: 'seller', title: `소개 글 확인 · ${who}`, message: `${who}님이 소개 글 링크를 보냈어요. 승인하면 소개비 ${pct}로 시작해요.` }
    case 'influencer_accepted': return { to: 'seller', title: `협업 시작 · ${who}`, message: `${who}님이 소개비 ${pct} 제안을 수락했어요.` }
    case 'code_joined': return { to: 'seller', title: `협업 시작 · ${who}`, message: `${who}님이 협업 코드로 시작했어요. 소개비는 ${pct}예요.` }
    case 'code_pending': return { to: 'seller', title: `소개비 ${pct} 신청 · ${who}`, message: `${who}님이 협업 코드로 신청했어요. 수락하거나 거절해 주세요.` }
    case 'influencer_rejected': return { to: 'seller', title: `제안 거절 · ${who}`, message: `${who}님이 소개비 ${pct} 제안을 거절했어요.` }
  }
}

/** 카톡으로도 보낼 소식인가 — 답해야 하거나(신청·제안) 돈이 붙기 시작하는(승인) 것만. 나머지는 앱 알림뿐. */
async function sendDealAlimtalk(env: Ctx['env'], event: DealEvent, d: DealRow): Promise<void> {
  const store = d.store || '매장'
  const pct = Number(d.commission_pct)
  if (event === 'influencer_proposed' || event === 'code_pending') {
    await sendDealAlimtalkToStore(env, d.seller_id, d.influencer_id, DEAL_TPL.request, msgDealRequest({ store, who: personLabel(d), pct }))
  } else if (event === 'seller_proposed') {
    await sendDealAlimtalkToUser(env, d.phone, d.seller_id, DEAL_TPL.offer, msgDealOffer({ store, pct }))
  } else if (event === 'seller_accepted' || event === 'proof_approved') {
    await sendDealAlimtalkToUser(env, d.phone, d.seller_id, DEAL_TPL.started, msgDealStarted({ store, pct }))
  }
}

/** `key` 는 협업 번호, 또는 번호를 모르는 제안 저장 직후의 (매장, 소개자) 짝. */
export async function notifyDeal(c: Ctx, event: DealEvent, key: number | { sellerId: number; influencerId: string }): Promise<void> {
  try {
    const DB = c.env.DB
    const [where, args] = typeof key === 'number' ? ['d.id = ?', [key]] : ['d.seller_id = ? AND d.influencer_id = ?', [key.sellerId, key.influencerId]]
    const d = await DB.prepare(
      `SELECT d.seller_id, d.influencer_id, d.commission_pct, d.requires_content_proof,
              COALESCE(NULLIF(s.business_name, ''), s.name) AS store, u.name AS person, u.handle AS handle, u.phone AS phone
         FROM seller_influencer_deals d
         LEFT JOIN sellers s ON s.id = d.seller_id
         LEFT JOIN users u ON CAST(u.id AS TEXT) = d.influencer_id
        WHERE ${where} LIMIT 1`,
    ).bind(...args).first<DealRow>()
    if (!d) return
    const m = dealMessage(event, d)
    const type = `deal_${event}`
    const dup = m.to === 'user'
      ? await DB.prepare(`SELECT 1 AS x FROM user_notifications WHERE user_id = ? AND type = ? AND title = ? AND created_at >= datetime('now', '-1 day') LIMIT 1`)
        .bind(d.influencer_id, type, m.title).first()
      : await DB.prepare(`SELECT 1 AS x FROM dashboard_notifications WHERE recipient_type = 'seller' AND recipient_id = ? AND type = ? AND title = ? AND created_at >= datetime('now', '-1 day') LIMIT 1`)
        .bind(String(d.seller_id), type, m.title).first()
    if (dup) return
    if (m.to === 'user') await notifyUser(DB, d.influencer_id, type, m.title, m.message, USER_LINK)
    else await notifySeller(DB, d.seller_id, type, m.title, m.message, SELLER_LINK)
    await later(c, sendDealAlimtalk(c.env, event, d))
  } catch (e) { swallow('marketing:deal-notify')(e) }
}
