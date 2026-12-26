import { safeInternalPath } from '@/utils/safe-internal-path'

/**
 * 🔔 알림 줄을 눌렀을 때 갈 곳 — 종 창과 `/notifications` 가 같이 쓴다 (2026-12-26).
 *   내 가게 소식(`seller_id` 가 있다)은 **그 가게 자리에 앉은 뒤** 연다 — 가게가 둘이면 지금 가게의 화면이 열리기 때문이다.
 *   자리를 못 받으면 옮기지 않고 거짓을 돌려준다(부르는 쪽이 말해 준다).
 */
export async function openNotif(n: { link?: string | null; seller_id?: number | null }, go: (path: string) => void): Promise<boolean> {
  if (!n.link) return true
  const to = safeInternalPath(n.link, '/')
  if (n.seller_id && /^\/seller(\/|$)/.test(to)) {
    const { enterStoreSeat } = await import('../utils/enter-store')
    if (!(await enterStoreSeat(n.seller_id))) return false
  }
  go(to)
  return true
}
