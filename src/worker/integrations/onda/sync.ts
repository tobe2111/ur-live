/**
 * 🏨 온다 재고 → 유어딜 달력 정기 맞추기 — 2026-12-12 연동 뼈대. **cron 에 붙이지 않았다.**
 *
 * 웹훅(webhook.ts)이 주 경로, 이건 놓친 웹훅을 메우는 보조 경로(온다 문서: DB 캐시형 판매처는 웹훅 + 주기 조회).
 * 붙일 자리: 기존 cron 묶음에 "스위치 켜짐일 때만" 하루 몇 번. 한 번에 연결 객실의 앞으로 N일(기본 60일).
 */
import type { D1Database } from '@cloudflare/workers-types'
import type { OndaChannelClient } from './client'
import { inventoriesToCalendarRows } from './mapping'
import { loadActiveRoomLinks, upsertCalendarRows } from './store'

function addDays(ymd: string, n: number): string {
  return new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
}

export async function syncLinkedRoomCalendars(
  DB: D1Database,
  client: OndaChannelClient,
  opts: { today: string; days?: number; usePrice: boolean },
): Promise<{ rooms: number; rows: number; failed: number }> {
  const links = await loadActiveRoomLinks(DB)
  const days = Math.min(Math.max(opts.days ?? 60, 1), 180)
  const to = addDays(opts.today, days - 1)
  let rows = 0
  let failed = 0
  // 요금제 여러 개를 한 번에 물을 수 있지만, 하나가 실패해도 나머지는 맞추도록 객실 단위로 돈다.
  for (const link of links) {
    try {
      const inv = await client.getInventories([link.onda_rateplan_id], opts.today, to)
      rows += await upsertCalendarRows(DB, inventoriesToCalendarRows(link, inv, { usePrice: opts.usePrice }))
    } catch {
      failed += 1
    }
  }
  return { rooms: links.length, rows, failed }
}
