/**
 * 💸 마이의 '소개비' 줄 (2026-12-26 대표 *"여섯 곳 전부 고치기"*).
 *
 * 소개로 돈을 버는 사람이 마이에서 자기 소개비로 갈 길이 없었다(유어샵 → 관리 → 정산 세 번). 매장과 협업한 적이 있거나
 * 소개비가 쌓인 사람에게만 줄을 세운다. 마이가 이미 기다리는 응답(`/my-stores/summary`)에 얹어 요청은 늘지 않는다.
 *
 * - `amount` = 소개비 화면 맨 위 숫자와 같은 칸(`influencer_balances.available_amount`).
 * - `proposals` = 매장이 보낸, 내가 아직 답하지 않은 제안 수.
 * 해당 없음·조회 실패는 null — 화면이 줄을 안 그린다(0원이라고 말하지 않는다).
 */
export interface MyIntro { amount: number; proposals: number }

export async function loadMyIntro(DB: D1Database, userId: number | string | null | undefined): Promise<MyIntro | null> {
  if (!userId) return null
  const uid = String(userId) // 세 표 모두 influencer_id 가 TEXT 다
  try {
    const r = await DB.prepare(
      `SELECT (SELECT available_amount FROM influencer_balances WHERE influencer_id = ?1) AS amount,
              (SELECT COUNT(*) FROM seller_influencer_deals WHERE influencer_id = ?1 AND status = 'active') AS active,
              (SELECT COUNT(*) FROM seller_influencer_deals WHERE influencer_id = ?1 AND status = 'proposed' AND proposed_by = 'seller') AS proposals,
              EXISTS (SELECT 1 FROM influencer_attributions WHERE influencer_id = ?1) AS earned`,
    ).bind(uid).first<{ amount: number | null; active: number; proposals: number; earned: number }>()
    const amount = Math.max(0, Number(r?.amount) || 0)
    const proposals = Number(r?.proposals) || 0
    if (!r || !(amount > 0 || proposals > 0 || Number(r.active) > 0 || Number(r.earned) > 0)) return null
    return { amount, proposals }
  } catch { return null }
}
