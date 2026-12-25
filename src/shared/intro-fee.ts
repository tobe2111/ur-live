/** 한 장 팔릴 때 소개비(원) — 값을 모르거나 0% 면 null(지어내지 않는다). 화면(`CollabView`)과 서버 첫 화면이 같이 쓴다. */
export function introFeeWon(price?: number | null, pct?: number | null): number | null {
  const p = Number(price), r = Number(pct)
  if (!Number.isFinite(p) || !Number.isFinite(r) || p <= 0 || r <= 0) return null
  return Math.floor((p * r) / 100)
}
