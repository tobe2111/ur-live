/**
 * 🛡️ 2026-05-01: TD-018 분할 — UserProfilePage 공유 타입.
 */

export interface MyCounts {
  wish: number | null
  coupon: number | null
  /** 이용권(매장 QR/PIN) 보유 장수 — 교환권은 gifticon 으로 따로 센다(2026-08-31 지갑 분리). */
  voucher: number | null
  /** 쓸 수 있는 이용권 가운데 곧 끝나는 것(지갑의 빨간 기준과 같다)의 남은 일수. 없으면 null. */
  voucherSoon: number | null
  gifticon: number | null
  /** 교환권을 한 번이라도 가져 본 사람인가 — 아니면 마이에 '내 교환권' 줄을 안 세운다(2026-12-26). */
  gifticonAny?: boolean
}
