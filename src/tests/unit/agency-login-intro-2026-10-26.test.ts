/**
 * 🏢 에이전시 로그인 소개 판 (2026-10-26 대표 *"페이지를 좀 꾸며야 하지 않을까?"*)
 *
 * 지키는 것:
 *  ① 로그인 화면이 소개 판을 싣는다.
 *  ③ 카카오 입구는 노란 카카오 버튼이다(2026-10-26 대표 *"노란색 버튼으로 … 지금 너무 안보인다"*) —
 *     글자 링크로 돌아가면 카카오로 만든 에이전시가 들어올 길을 못 찾는다.
 *  ② 소개 판이 **없는 돈 흐름**을 약속하지 않는다 — 에이전시 몫은 사장님이 정하고 매장이 직접 보낸다
 *     (`agency-share.ts`). "유어딜이 보내 드린다/송금" 류 문장은 지금 거짓이다.
 *  ④ (2026-12-23) 첫 항목이 **받는 돈**이다 — 예시 금액은 설명 한 장과 같은 계산에서 나온다.
 * ⚠️ 못 보는 것: 생김새 · 다른 표현으로 같은 거짓을 쓰는 경우.
 */
import { describe, it, expect } from 'vitest'
import { AGENCY_MONEY_EXAMPLE, agencyMoneySplit } from '@/shared/agency-money-explainer'
import { readCode } from '../helpers/source-text'

describe('에이전시 로그인 소개 판', () => {
  it('① 로그인 화면이 소개 판을 싣는다', () => {
    expect(readCode('src/pages/agency-console/AgencyLoginPage.tsx')).toMatch(/aside=\{<AgencyIntro \/>\}/)
  })
  it('② 유어딜이 에이전시 몫을 보낸다고 말하지 않는다', () => {
    const intro = readCode('src/pages/agency-console/AgencyIntro.tsx')
    expect(intro).not.toMatch(/송금|보내 드려|유어딜이 (직접 )?보내|정산해 드려/)
    expect(intro.length).toBeGreaterThan(800)
  })
  it('④ 첫 항목이 에이전시가 받는 돈을 말하고, 금액은 공용 계산에서 온다', () => {
    const points = readCode('src/pages/agency-console/AgencyIntro.tsx').split('const POINTS = [')[1]
    expect(points.match(/title: '([^']+)'/)![1]).toBe('팔릴 때마다 수수료')
    expect(points).toContain('formatWonKr(EXAMPLE_FEE)')
    expect(agencyMoneySplit(30_000, 0, AGENCY_MONEY_EXAMPLE.feePct, 0, AGENCY_MONEY_EXAMPLE.budgetPct).agency).toBe(1500)
  })
  it('③ 카카오 입구는 노란 카카오 버튼 — 손님 로그인 후 마이로', () => {
    const page = readCode('src/pages/agency-console/AgencyLoginPage.tsx')
    const m = page.match(/<Link to="\/login\?returnUrl=%2Fuser%2Fprofile"[\s\S]*?<\/Link>/)
    expect(m, '카카오 로그인 링크가 없다').toBeTruthy()
    expect(m![0]).toMatch(/bg-\[#FEE500\]/)
    expect(m![0]).toMatch(/h-\[52px\]/)
    expect(m![0]).toMatch(/카카오로 로그인/)
  })
})
