/** 🔐 로그인하러 다녀오는 동안 고른 객실을 주소에 싣는다: `239.1,240.2`(객실.수량). 돌아왔을 때 팔 수 있는 만큼만 되살린다. */
export function stayPickParam(cart: Record<number, number>): string {
  return Object.entries(cart).filter(([, q]) => q > 0).map(([id, q]) => `${id}.${q}`).join(',')
}

export function readStayPick(raw: string, rooms: Array<{ room_id: number; available: boolean; available_count: number }>): Record<number, number> {
  const out: Record<number, number> = {}
  for (const part of raw.split(',')) {
    const [id, q] = part.split('.').map(Number)
    const r = rooms.find((x) => x.room_id === id && x.available)
    const n = r && Number.isFinite(q) ? Math.min(Math.floor(q), r.available_count, 10) : 0
    if (n > 0) out[id] = n
  }
  return out
}
