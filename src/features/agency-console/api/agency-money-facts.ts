/**
 * 💸 `GET /api/agency-console/money-facts` — 에이전시 설명 한 장이 쓰는 "지금 살아 있는 값" (2026-12-13)
 *
 * 가입 화면(로그인 전)에서도 읽으므로 **공개**다. 돌려주는 것은 이미 대외 자료에 나가는 값뿐이다:
 *   - urdealFeePct: 에이전시가 맡은 매장(중개 채널)의 유어딜 수수료 % — 어드민 `fee_platform_pct_3p`(`loadFeeRates`)
 *   - dealsEnabled: 에이전시가 소개비를 거는 기능이 켜졌나 — `agency_influencer_deals_enabled`
 *   - payoutEnabled: 에이전시 수수료를 유어딜이 걷어서 지급하나 — `agency_share_payout_enabled`
 *
 * 왜 화면에 상수로 안 적나: 스위치를 켠 날 설명이 "준비 중" 으로 남으면 같은 혼란이 거꾸로 생긴다.
 * 읽기만 한다. 실패하면 화면은 숫자 예시와 진행 상황을 숨긴다(지어낸 값을 보이지 않는다).
 */
import type { Hono } from 'hono'
import { safeError } from '@/worker/utils/safe-error'
import { loadFeeRates } from '@/worker/utils/fee-resolver'
import { isAgencySharePayoutEnabled } from '@/worker/utils/agency-share-payout'
import { isAgencyDealsEnabled } from './agency-influencer-deals'
import type { AgencyStaffContext } from './agency-session'

type Bindings = { DB: D1Database; JWT_SECRET: string; FRONTEND_URL?: string }
type Vars = { agencyStaff: AgencyStaffContext }
type App = Hono<{ Bindings: Bindings; Variables: Vars }>

export type AgencyMoneyFacts = { urdealFeePct: number; dealsEnabled: boolean; payoutEnabled: boolean }

export function registerAgencyMoneyFactsRoute(app: App) {
  app.get('/money-facts', async (c) => {
    try {
      const DB = c.env.DB
      const [rates, dealsEnabled, payoutEnabled] = await Promise.all([
        loadFeeRates(DB), isAgencyDealsEnabled(DB), isAgencySharePayoutEnabled(DB),
      ])
      const body: AgencyMoneyFacts = { urdealFeePct: rates.platformPct, dealsEnabled, payoutEnabled }
      c.header('Cache-Control', 'public, max-age=60')
      return c.json({ success: true, ...body })
    } catch (err) {
      return safeError(c, err, '안내를 불러오지 못했어요', '[agency-console:money-facts]')
    }
  })
}
