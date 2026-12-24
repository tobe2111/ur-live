/**
 * 📦 2026-12-14 이 매장이 택배 상품(배송 공구)을 가졌는가 — 「택배 상품」 메뉴를 그 매장에만 보여 주려고.
 *
 * 셀러 대시보드는 매장 전용 모드라 상품 메뉴가 닫혀 있다. 브랜드 매장만 문을 연다.
 * - 좌석(seller_id)별로 기억한다 — 가게를 옮기면 직전 가게의 값을 쓰지 않는다.
 * - 30분 안에 다시 묻지 않는다. 사이드바·하단 바·더보기가 동시에 불러도 요청은 하나다(진행 중 약속 공유).
 * - 조회 실패면 직전 값을 그대로 둔다(메뉴가 깜빡이지 않게). 서버 `/api/seller/gb/shipping-summary`.
 */
import { useEffect, useState } from 'react'
import api from '@/lib/api'
import { currentSeatId } from '@/lib/seller-seat'
import { getSellerToken } from '@/lib/seller-auth'
import { isAgencySeatToken } from '@/shared/agency-seat-token'

const KEY = (id: number) => `ur_seller_ships_v1:${id}`
const TTL_MS = 30 * 60 * 1000
const inflight = new Map<number, Promise<boolean | null>>()

function readCached(id: number | null): { ships: boolean; at: number } | null {
  if (!id || typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(KEY(id))
    if (!raw) return null
    const v = JSON.parse(raw) as { ships?: unknown; at?: unknown }
    return { ships: v.ships === true, at: Number(v.at) || 0 }
  } catch { return null }
}

function fetchShips(id: number): Promise<boolean | null> {
  const hit = inflight.get(id)
  if (hit) return hit
  const p = api.get('/api/seller/gb/shipping-summary')
    .then((r) => {
      const ships = Number(r.data?.data?.count) > 0
      try { localStorage.setItem(KEY(id), JSON.stringify({ ships, at: Date.now() })) } catch { /* quota */ }
      return ships
    })
    .catch(() => null)
    .finally(() => { inflight.delete(id) })
  inflight.set(id, p)
  return p
}

export function useSellerShipsFlag(): boolean {
  const seatId = currentSeatId()
  const [ships, setShips] = useState<boolean>(() => readCached(seatId)?.ships === true)
  useEffect(() => {
    if (!seatId || isAgencySeatToken(getSellerToken())) return // 에이전시 좌석엔 서버가 막는 값이다(403) — 묻지 않는다
    const cached = readCached(seatId)
    setShips(cached?.ships === true)
    if (cached && Date.now() - cached.at < TTL_MS) return
    let alive = true
    fetchShips(seatId).then((v) => { if (alive && v !== null) setShips(v) })
    return () => { alive = false }
  }, [seatId])
  return ships
}
