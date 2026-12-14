/**
 * 🤝 2026-12-14 공개 API 2단계 — 파트너(키 주인)가 읽는 자기 데이터.
 *
 * ## 무엇을 주고 무엇을 안 주나
 *   - **내가 소개비를 받는 이용권** — 매장이 나와 맺은 활성 소개비 계약(`findActiveDealPctsBySeller` SSOT)이 있고,
 *     결제 경로가 소개비를 실제로 붙이는 조건(매장 `marketing_enabled`·상품 `referral_disabled`·매장 차단 명단)을
 *     통과한 것만. 결제 경로(`group-buy.routes` 의 influencerActive)와 **같은 세 조건**이다 — 화면은 "받는다"인데
 *     정산은 0 인 상태를 만들지 않으려고.
 *   - **내 소개 성과** — 상태별 건수·금액, 이용권별 합계. **주문 번호·구매자·시각 단위 내역은 주지 않는다**
 *     (구매자 개인정보와 매장 매출을 키 하나로 떠 가지 못하게).
 *
 * ## 이 파일이 **하지 않는 것**
 *   - 돈을 쓰지 않는다. 적립·지급·환수는 전부 기존 결제·정산 경로가 한다. 여기는 SELECT 뿐이다.
 *   - 에이전시가 맡은 상품별 계약(`agencyDealPctForSale`)은 목록에 싣지 않는다 — 덜 알려 줄 수는 있어도
 *     없는 소개비를 있다고 말하지는 않는다(과대 표시 0).
 */
import { findActiveDealPctsBySeller } from '../../worker/utils/influencer-deal'
import { DEAL_PCT_MAX } from '../group-buy/api/commission-rates'
import { OPEN_API_BASE, OPEN_MAX_PAGE, queryOpenDealRows, toOpenDeal, type OpenDeal, type SearchParams } from './open-deals'

/** 한 사람이 활성 계약을 맺은 매장 수 상한 — 바인드 한도(100) 안에서 넉넉히. */
export const PARTNER_MAX_SELLERS = 80

export interface PartnerDeal extends OpenDeal {
  /** 이 이용권이 내 링크로 팔리면 받는 소개비 % (매장과 맺은 계약) */
  referral_pct: number
  /** 내 소개 링크 — 손님이 이 링크로 들어와 24시간 안에 사면 소개비가 붙는다 */
  referral_url: string
}

export function referralUrl(dealId: number, userId: number): string {
  return `${OPEN_API_BASE}/pass/${dealId}?ref=${userId}&utm_source=urdeal_api`
}

export async function listPartnerDeals(
  DB: D1Database,
  userId: number,
  p: SearchParams,
): Promise<{ deals: PartnerDeal[]; page: number; limit: number; has_more: boolean; active_contracts: number }> {
  const bySeller = await findActiveDealPctsBySeller(DB, String(userId))
  const sellers = [...bySeller.keys()].filter((n) => Number.isInteger(n) && n > 0).slice(0, PARTNER_MAX_SELLERS)
  if (sellers.length === 0) return { deals: [], page: 1, limit: 0, has_more: false, active_contracts: 0 }
  const scope = {
    where: [
      `p.seller_id IN (${sellers.map(() => '?').join(',')})`, // d1-bind-ok: 활성 소개비 계약 매장, PARTNER_MAX_SELLERS(80)로 자른다
      'COALESCE(p.referral_disabled, 0) = 0',
      'EXISTS (SELECT 1 FROM sellers ms WHERE ms.id = p.seller_id AND COALESCE(ms.marketing_enabled, 1) = 1)',
      'NOT EXISTS (SELECT 1 FROM seller_blocked_influencers b WHERE b.seller_id = p.seller_id AND b.influencer_id = ? AND b.unblocked_at IS NULL)',
    ],
    binds: [...sellers, String(userId)],
  }
  const { rows, page, limit } = await queryOpenDealRows(DB, p, scope)
  const deals: PartnerDeal[] = []
  for (const r of rows.slice(0, limit)) {
    const pct = bySeller.get(Number(r.seller_id))
    if (!pct || !(pct > 0)) continue
    const d = toOpenDeal(r, p.near)
    deals.push({ ...d, referral_pct: Math.min(pct, DEAL_PCT_MAX), referral_url: referralUrl(d.id, userId) })
  }
  return { deals, page, limit, has_more: rows.length > limit && page < OPEN_MAX_PAGE, active_contracts: sellers.length }
}

export const STATUS_LABEL: Record<string, string> = {
  pending: '확정 대기(환불 가능 기간)',
  available: '확정',
  paid: '지급 완료',
  clawed_back: '취소(환불)',
  cancelled: '취소(환불)',
  refunded: '취소(환불)',
}

/** 링크 판매 소개비만 센다 — 매장 영입 보상(store_intro)·중개 몫(broker_share)은 다른 종류다. */
const SOGAEBI_ONLY = "COALESCE(a.source, '') NOT IN ('store_intro', 'broker_share')"

export interface PartnerStats {
  period_days: number
  totals: Array<{ status: string; label: string; count: number; amount: number }>
  by_deal: Array<{ deal_id: number; name: string | null; count: number; amount: number }>
}

export async function partnerStats(DB: D1Database, userId: number, days: number): Promise<PartnerStats> {
  const d = Math.min(365, Math.max(1, Math.floor(days) || 90))
  const since = `-${d} days`
  const [tot, byDeal] = await Promise.all([
    DB.prepare(
      `SELECT a.status AS status, COUNT(*) AS n, COALESCE(SUM(a.commission_amount), 0) AS amt
         FROM influencer_attributions a
        WHERE a.influencer_id = ? AND a.created_at >= datetime('now', ?) AND ${SOGAEBI_ONLY}
        GROUP BY a.status`,
    ).bind(String(userId), since).all<{ status: string; n: number; amt: number }>(),
    DB.prepare(
      `SELECT a.product_id AS pid, p.name AS name, COUNT(*) AS n, COALESCE(SUM(a.commission_amount), 0) AS amt
         FROM influencer_attributions a LEFT JOIN products p ON p.id = a.product_id
        WHERE a.influencer_id = ? AND a.created_at >= datetime('now', ?) AND ${SOGAEBI_ONLY}
          AND a.status NOT IN ('clawed_back', 'cancelled', 'refunded')
        GROUP BY a.product_id ORDER BY amt DESC LIMIT 20`,
    ).bind(String(userId), since).all<{ pid: number; name: string | null; n: number; amt: number }>(),
  ])
  return {
    period_days: d,
    totals: (tot.results ?? []).map((r) => ({
      status: String(r.status),
      label: STATUS_LABEL[String(r.status)] ?? '처리 중',
      count: Number(r.n) || 0,
      amount: Math.round(Number(r.amt) || 0),
    })),
    by_deal: (byDeal.results ?? []).filter((r) => Number(r.pid) > 0).map((r) => ({
      deal_id: Number(r.pid),
      name: r.name ?? null,
      count: Number(r.n) || 0,
      amount: Math.round(Number(r.amt) || 0),
    })),
  }
}
