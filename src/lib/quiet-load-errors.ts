/**
 * 🔕 화면이 스스로 "불러오지 못했어요 · 다시 시도" 를 보여 주는 조회 (2026-12-23).
 *   여기에 위쪽 "서버 오류가 발생했어요" 알림까지 뜨면 제목을 가리고 같은 말을 두 번 한다.
 *   읽기(GET)만이다. 저장·결제·취소가 실패하면 알림은 그대로 뜬다. 주소는 정확히 같을 때만 본다.
 */
const INLINE = new Set([
  '/api/cart', '/api/orders', '/api/vouchers/my', '/api/coupons/my', '/api/returns/my', '/api/reviews/my', '/api/wishlists',
  '/api/social/notifications', '/api/shipping-addresses', '/api/seller-public/my/follows', '/api/group-buy/stays/my-bookings',
  '/api/points/balance', '/api/points/history',
  // 화면이 비어도 되는 곁가지. 손님이 시킨 일이 아니라 알려도 할 수 있는 것이 없다.
  '/api/reviews/reward-config', '/api/consumer-settings', '/api/auth/session/health', '/api/auth/me',
  '/api/account/notification-prefs', '/api/seller/my-stores/summary', '/api/seller/my-seller-status', '/api/agency-console/kakao/session',
])

export function isInlineLoad(method: string | undefined, url: string | undefined): boolean {
  if ((method || 'get').toLowerCase() !== 'get') return false
  return INLINE.has((url || '').split('?')[0].replace(/^https?:\/\/[^/]+/, ''))
}
