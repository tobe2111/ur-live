/**
 * 🧮 에이전시 영입 링크 — "사장님이 판매액에서 내는 돈" 한눈에 (2026-12-13 대표 *"헷갈려하는 문제도 해결해줘"*)
 *
 * 사고: 에이전시(Bella) 가 영입 링크 화면을 보고 물었다 — *"총 마케팅 비용 상한이 뭔가요?"* ·
 *   *"우리 수수료(에이전시) / 상한(인플루언서) 이면 회사는 별도로 가져가나요? 여기엔 표시가 안 되죠?"*.
 *   화면은 두 칸(우리 수수료 · 총 마케팅 비용 상한)만 그렸고 ① 유어딜 수수료가 아예 없었고
 *   ② 상한이 우리 수수료까지 **합친** 값이라는 것이 라벨에서 안 읽혔다(대표도 "상한 = 인플루언서 몫" 으로 설명했다).
 *
 * 이 시험이 지키는 것: 세 줄 + 합계 계산(순수 함수) · 서버가 그 매장의 유어딜 수수료를 준다 · 화면이 그것을 그린다 ·
 *   카드 문구가 "합쳐" 라고 말한다.
 * 못 지키는 것: 실제 화면에서 읽히는가(눈으로 본다) · 매장 쪽 초대 화면의 유어딜 수수료 표기(이번 범위 밖).
 */
import { describe, it, expect } from 'vitest'
import { readCode } from '../helpers/source-text'
import { agencyCostBreakdown, agencyCostLine } from '@/shared/agency-store-invite'

describe('agencyCostBreakdown — 세 줄과 합계', () => {
  it('유어딜 5 · 우리 5 · 상한 15 → 인플루언서 최대 10, 합계 최대 20', () => {
    expect(agencyCostBreakdown(5, 5, 15)).toEqual({ urdeal: 5, fee: 5, influencerMax: 10, hasBudget: true, totalMax: 20 })
  })
  it('상한 미정이면 인플루언서 0 · hasBudget false · 합계는 유어딜 + 우리', () => {
    expect(agencyCostBreakdown(5, 5, 0)).toEqual({ urdeal: 5, fee: 5, influencerMax: 0, hasBudget: false, totalMax: 10 })
  })
  it('상한 = 우리 수수료면 인플루언서 0 이지만 상한은 정해진 것', () => {
    expect(agencyCostBreakdown(5, 5, 5)).toMatchObject({ influencerMax: 0, hasBudget: true, totalMax: 10 })
  })
  it('0.5 단위 입력에 부동소수 잔여물이 없다', () => {
    expect(agencyCostBreakdown(5, 2.5, 7.7).influencerMax).toBe(5.2)
    expect(agencyCostBreakdown(5, 2.5, 7.7).totalMax).toBe(12.7)
  })
  it('비정상 값은 0', () => {
    expect(agencyCostBreakdown(NaN, -3, Number.POSITIVE_INFINITY)).toEqual({ urdeal: 0, fee: 0, influencerMax: 0, hasBudget: false, totalMax: 0 })
  })
})

describe('카드 문구 — 상한이 합계라는 것을 말한다', () => {
  it('수수료와 상한이 함께면 "합쳐"', () => {
    expect(agencyCostLine(5, 15)).toBe('에이전시 수수료 판매액의 5% · 인플루언서 소개비 최대 10%. ')
    expect(agencyCostLine(5, 15)).not.toMatch(/소개비 포함 총 마케팅 비용/)
  })
  it('수수료 없이 상한만이면 그 전부가 소개비', () => {
    expect(agencyCostLine(0, 10)).toBe('인플루언서 소개비 최대 10%. ')
  })
})

describe('배선 — 서버가 유어딜 수수료를 주고 화면이 그린다', () => {
  const route = readCode('src/features/agency-console/api/agency-stores.routes.ts')
  const card = readCode('src/pages/agency-console/AgencyInviteTerms.tsx') // 2026-12-25 조건 칸이 표가 됐다
  it('GET /store-invite 가 urdealFeePct 를 어드민 요율로 계산해 준다(하드코딩 아님)', () => {
    expect(route).toMatch(/const rates = await loadFeeRates\(c\.env\.DB\)/)
    expect(route).toMatch(/channelForAgencyLink\(me\.agencyId\) === 'brokered' \? rates\.platformPct : rates\.platformPctDirect/)
    expect(route).toMatch(/urdealFeePct,/)
  })
  it('카드가 내역을 그리고, 유어딜 수수료 줄이 있다', () => {
    expect(card).toMatch(/agencyCostBreakdown\(urdealPct \?\? 0, fee, inviteBudget\(fee, intro\)\)/)
    expect(card).toMatch(/유어딜 수수료/)
    expect(card, '못 받은 요율을 0% 로 적지 않는다').toMatch(/urdealPct == null \? '별도'/)
    expect(card).toMatch(/data-testid="agency-invite-cost-breakdown"/)
  })
  it('적는 칸은 소개비 몫이고, 합계는 화면이 더해 준다(합친 값을 사람이 계산하지 않는다)', () => {
    expect(card).toMatch(/label="인플루언서 소개비"/)
    expect(card).not.toMatch(/합쳐 최대/)
  })
})
