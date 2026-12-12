/**
 * 🏨 온다 → 유어딜 웹훅 받는 자리 — 2026-12-12 연동 뼈대.
 *
 * 온다는 숙소·객실·요금제 내용이 바뀌거나(contents_updated), 판매 상태가 바뀌거나(status_updated),
 * 재고·요금이 바뀌면(inventory_updated) 우리 주소로 PUT 을 보낸다. 주소와 인증키는 우리가 정해 온다에 알려 준다.
 *
 * 🛑 아직 라우터에 붙이지 않았다. 붙일 자리(설계 문서 §4):
 *     PUT /api/integrations/onda/webhook  — 인증 실패 401, 형식 오류 400, 처리 후 200.
 *     기능 스위치(platform_settings.onda_channel_enabled) 가 꺼져 있으면 200 만 주고 아무것도 안 한다
 *     (온다가 재시도 폭주하지 않게).
 *
 * 구조: 파싱·판정은 순수 함수(planOndaWebhook) → 실제 DB 반영은 store.ts 가 한다. 테스트는 순수 쪽만 본다.
 */
import type { OndaRoomLink, OndaWebhookEvent } from './types'
import { inventoriesToCalendarRows, type CalendarSyncRow } from './mapping'

/** 헤더로 받은 키와 우리가 정한 키를 시간차 없이 비교(타이밍 공격 방지). 둘 중 하나라도 비면 거부. */
export function verifyOndaWebhookKey(received: string | null | undefined, expected: string | null | undefined): boolean {
  const a = String(received ?? '')
  const b = String(expected ?? '')
  if (!a || !b) return false
  let diff = a.length ^ b.length
  const len = Math.max(a.length, b.length)
  for (let i = 0; i < len; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0)
  return diff === 0
}

const isId = (v: unknown) => (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(v))

/** 형식 검사 — 모르는 이벤트·빠진 필드는 null(무시). 온다 문서의 세 이벤트만 받는다. */
export function parseOndaWebhook(body: unknown): OndaWebhookEvent | null {
  if (!body || typeof body !== 'object') return null
  const b = body as Record<string, unknown>
  const type = b.event_type
  if (type === 'inventory_updated') {
    const list = b.event_details
    if (!Array.isArray(list) || list.length === 0 || list.length > 2000) return null
    for (const d of list) {
      if (!d || typeof d !== 'object') return null
      const x = d as Record<string, unknown>
      if (!isId(x.property_id) || !isId(x.roomtype_id) || !isId(x.rateplan_id)) return null
      if (typeof x.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(x.date)) return null
      if (!Number.isFinite(Number(x.vacancy))) return null
    }
    return b as unknown as OndaWebhookEvent
  }
  if (type === 'contents_updated' || type === 'status_updated') {
    const d = b.event_detail as Record<string, unknown> | undefined
    if (!d || typeof d !== 'object') return null
    if (!['property', 'roomtype', 'rateplan'].includes(String(d.target))) return null
    if (!isId(d.property_id)) return null
    if (type === 'status_updated' && !['enabled', 'disabled', 'deleted'].includes(String(d.status))) return null
    return b as unknown as OndaWebhookEvent
  }
  return null
}

export type OndaWebhookAction =
  | { kind: 'calendar_upsert'; row: CalendarSyncRow }
  | { kind: 'link_active'; room_id: number; active: boolean; reason: string }
  | { kind: 'refresh_content'; property_id: string; roomtype_id?: string; rateplan_id?: string }

/**
 * 이벤트 → 할 일 목록. 우리와 연결된 요금제/객실/숙소에 해당하는 것만 만든다(나머지는 조용히 무시).
 * - inventory_updated → 연결된 객실 달력 갱신
 * - status_updated disabled/deleted → 그 객실 연결 끄기(팔지 않음). enabled → 다시 켜기
 * - contents_updated → 내용 다시 받아오기(사진·설명) — 실제 가져오기는 나중 단계
 */
export function planOndaWebhook(
  event: OndaWebhookEvent,
  links: OndaRoomLink[],
  opts: { usePrice: boolean },
): OndaWebhookAction[] {
  const actions: OndaWebhookAction[] = []
  if (event.event_type === 'inventory_updated') {
    for (const link of links) {
      if (!link.is_active) continue
      const mine = event.event_details.filter((d) => String(d.rateplan_id) === String(link.onda_rateplan_id))
      if (mine.length === 0) continue
      const rows = inventoriesToCalendarRows(link, mine.map((d) => ({ ...d, rateplan_id: String(d.rateplan_id) })), opts)
      for (const row of rows) actions.push({ kind: 'calendar_upsert', row })
    }
    return actions
  }
  const d = event.event_detail
  const matches = (l: OndaRoomLink) =>
    String(l.onda_property_id) === String(d.property_id) &&
    (d.target === 'property' ||
      (d.target === 'roomtype' && String(l.onda_roomtype_id) === String(d.roomtype_id)) ||
      (d.target === 'rateplan' && String(l.onda_rateplan_id) === String(d.rateplan_id)))
  const hit = links.filter(matches)
  if (event.event_type === 'status_updated') {
    const active = event.event_detail.status === 'enabled'
    for (const l of hit) actions.push({ kind: 'link_active', room_id: l.room_id, active, reason: `onda:${d.target}:${event.event_detail.status}` })
    return actions
  }
  if (hit.length > 0) {
    actions.push({
      kind: 'refresh_content',
      property_id: String(d.property_id),
      roomtype_id: d.roomtype_id === undefined ? undefined : String(d.roomtype_id),
      rateplan_id: d.rateplan_id === undefined ? undefined : String(d.rateplan_id),
    })
  }
  return actions
}
