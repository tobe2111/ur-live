/**
 * 🏪 에이전시가 매장을 맡는 순간 → 운영 방식 = 에이전시 운영(중개 5%) (2026-11-29)
 *
 * 대표 확정 모델: *"10%는 매장이 직접 입점해 이용권을 팔 때. 대행사로 가입하면 5%"*(2026-08-27).
 * 그런데 맡김이 시작되는 길(초대 링크 [맡기기] · 에이전시의 요청 수락)이 **채널을 안 건드렸다.**
 * 사장님이 가입할 때 '직접 운영'을 골랐으면, 그 뒤 에이전시에 맡겨도 계속 10% 가 떼였다.
 * 🩸 실사례: 휴일도 부산점(seller 30) — 11-28 초대 링크로 맡겼는데 `store_channel=direct`. 에이전시가
 *   마진 계산기에서 "유어딜 10% + 에이전시 5%" 를 보고 신고했다(어드민 채널 화면은 이미 경고를 띄우고 있었다).
 *
 * ⚠️ 운영사 에이전시(`PLATFORM_OPERATOR_AGENCY_IDS`)는 예외 — 그쪽이 맡은 매장은 직접 10% 가 맞다(2026-11-16 대표).
 * 실패는 맡기기를 막지 않는다(어드민 채널 화면 경고로 다시 보인다).
 */
import type { D1Database } from '@cloudflare/workers-types'
import { PLATFORM_OPERATOR_AGENCY_IDS } from './ledger-commission-policy'
import { setSellerMeta } from './seller-meta'

/** 이 에이전시가 맡으면 매장 채널을 무엇으로 두는가 — 운영사면 바꾸지 않는다(null). */
export function channelForAgencyLink(agencyId: number): 'brokered' | null {
  return PLATFORM_OPERATOR_AGENCY_IDS.includes(agencyId) ? null : 'brokered'
}

export async function markStoreBrokeredForAgency(DB: D1Database, sellerId: number, agencyId: number): Promise<void> {
  const ch = channelForAgencyLink(agencyId)
  if (!ch) return
  await setSellerMeta(DB, sellerId, { store_channel: ch }).catch(() => { /* 맡기기는 그대로 */ })
}
