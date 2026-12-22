// ⭐ 매시간 후기·별점·구매 수를 **실제 손님 기록**에 맞춘다 (2026-12-22 대표 "교환권 가짜 후기부터 모두 고쳐줘").
//   2026-05-24 ~ 2026-12-22 에는 이 자리가 만든 후기를 붙였다. 이름은 하트비트가 이어지게 그대로 둔다.
import type { Env } from '../types/env'
import { hideDemoSocialProof } from '../utils/demo-review-generator'
import { syncRealSocialProof } from '../utils/real-social-proof'
import { logError, logInfo } from '../utils/logger'

export async function handleAutoSeedReviews(env: Env): Promise<void> {
  // 🛑 2026-11-26 (대표 "응 모두 하자"): 시범 매장의 만든 후기를 숨긴다. 이미 숨겼으면 0행.
  try {
    const h = await hideDemoSocialProof(env)
    if (h.products > 0 || h.reviews > 0) logInfo(`[cron] demo social proof hidden: products=${h.products} reviews=${h.reviews}`)
  } catch (e) {
    logError('[cron] demo social proof hide FAILED', { error: String(e) })
  }
  try {
    const r = await syncRealSocialProof(env.DB)
    if (r.reviews > 0 || r.sold > 0) logInfo(`[cron] real social proof synced: reviews=${r.reviews} sold=${r.sold}`)
  } catch (e) {
    logError('[cron] real social proof sync FAILED', { error: String(e) })
  }
}
