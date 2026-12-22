/**
 * 📨 소개비 협업 알림톡 3종 (2026-12-22 대표 "응" — 협업 소식을 카카오 알림톡으로도).
 *
 * 답해야 하는 소식과 돈이 붙기 시작하는 소식만 카톡으로 보낸다. 거절·소개 글 단계는 앱 알림뿐이다(건당 비용 · 알림 피로).
 * 카카오 승인 뒤 어드민 `alimtalk_approved_templates` 에 이름을 적는 순간부터 나간다(배포 불필요). 그 전엔 앱 알림만 간다.
 * ⚠️ 본문은 등록본과 글자 하나까지 같아야 한다 — 정본 짝: docs/alimtalk-register-list.md §소개비 협업(31~33).
 */
import type { D1Database } from '@cloudflare/workers-types'
import { sendSystemAlimtalk } from '../../../../lib/system-alimtalk'
import { resolveSellerNotifyTarget, toMobile } from '../../../../worker/utils/seller-notify-phone'
import { swallow } from '../../../../worker/utils/swallow'

export const DEAL_TPL = { request: 'deal_request_store', offer: 'deal_offer_user', started: 'deal_started_user' } as const

/** `pct` 가 없으면 소개자가 요청만 보낸 것 — 몇 %인지는 사장님이 정한다. */
export const msgDealRequest = (v: { store: string; who: string; pct: number | null }) =>
  `[유어딜] 소개비 협업 신청 안내\n\n사장님 매장에 등록하신 이용권을 소개하고 싶다는 협업 신청이 도착했습니다.\n\n· 매장명: ${v.store}\n· 신청자: ${v.who}\n· 소개비: ${v.pct == null ? '사장님이 정해 주세요' : `${v.pct}%`}\n\n사장님이 답하시기 전에는 소개비가 붙지 않습니다.\n아래 [신청 확인하기]에서 답해 주세요.`

export const msgDealOffer = (v: { store: string; pct: number }) =>
  `[유어딜] 소개비 협업 제안 안내\n\n고객님의 유어샵으로 매장의 소개비 협업 제안이 도착했습니다.\n\n· 매장명: ${v.store}\n· 제안 소개비: ${v.pct}%\n\n고객님이 답하시기 전에는 협업이 시작되지 않습니다.\n아래 [제안 확인하기]에서 조건을 보고 답해 주세요.`

export const msgDealStarted = (v: { store: string; pct: number }) =>
  `[유어딜] 소개비 협업 시작 안내\n\n고객님께서 유어딜에서 진행하신 소개비 협업을 매장이 승인했습니다.\n\n· 매장명: ${v.store}\n· 소개비: ${v.pct}%\n\n지금부터 고객님의 링크로 팔린 이용권에 소개비가 적용됩니다.\n아래 [내 협업 보기]에서 확인할 수 있습니다.`

/** 사장님께(담당자 휴대폰). 같은 소개자 신청은 한 시간에 한 통 — 다른 소개자 신청은 막지 않는다. */
export async function sendDealAlimtalkToStore(env: { DB: D1Database }, sellerId: number, person: string, tpl: string, text: string): Promise<void> {
  try {
    const phone = (await resolveSellerNotifyTarget(env.DB, sellerId))?.phone
    if (phone) await sendSystemAlimtalk(env, phone, tpl, text, { sellerId, dedupKey: `deal:${sellerId}:${person}` })
  } catch (e) { swallow('marketing:deal-alimtalk')(e) }
}

export async function sendDealAlimtalkToUser(env: { DB: D1Database }, userPhone: unknown, sellerId: number, tpl: string, text: string): Promise<void> {
  try {
    const phone = toMobile(userPhone)
    if (phone) await sendSystemAlimtalk(env, phone, tpl, text, { dedupKey: `deal:${sellerId}` })
  } catch (e) { swallow('marketing:deal-alimtalk')(e) }
}

/** 응답을 붙잡지 않고 뒤에서 보낸다(발송처가 느려도 화면은 바로 끝난다). 실행 맥락이 없으면 기다린다. */
export async function later(c: { executionCtx: { waitUntil(p: Promise<unknown>): void } }, p: Promise<unknown>): Promise<void> {
  try { c.executionCtx.waitUntil(p) } catch { await p }
}
