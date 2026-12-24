/**
 * 💸 에이전시 설명 한 장 "돈은 이렇게 나뉘어요" — 2026-12-13 대표 *"응 그 설명 한 장 만들어서 넣어줘"*
 *
 * 왜: 에이전시를 하려는 업체 대표가 같은 질문(총 부담 % · 직접 홍보하면 둘 다 받나 · 소개비를 상품마다 거나)을
 * 되풀이했다. 화면이 %만 보이고 언제 붙는지 · 금액 예시 · 지금 되는 것과 준비 중인 것을 안 보였기 때문이다.
 *
 * 지키는 것:
 *   ① 예시 금액은 계산 SSOT 하나(`agencyMoneyExample`) — 1만 원 · 수수료 5% · 상한 15% → 링크 8,000원 / 없이 9,000원(유어딜 5% 일 때)
 *   ② 설명 글이 코드 규칙과 같은 말을 한다 — 합 ≤ 상한(`fitsBudget`) · 소개비 계약에 상품 칸이 없다
 *   ③ 유어딜 % 와 스위치 둘은 서버(`GET /money-facts`, 공개)에서 받는다 — 화면에 % 를 적지 않는다
 *   ④ "정산해 드려요" 는 지급 스위치가 켜졌을 때만, 꺼져 있으면 "준비 중"
 *   ⑤ 놓인 곳: 가입 화면 옆 칸 · 마이 에이전시 구역의 줄(시트)
 *
 * ⚠️ 못 보는 것: 실제 화면 모양 · 다크 대비(그려서 봐야 한다) · 라이브 스위치 값.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, waitFor, cleanup, fireEvent } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { stripComments } from '../helpers/source-text'
import { agencyMoneyExample, agencyMoneySplit, AGENCY_MONEY_EXAMPLE } from '@/shared/agency-money-explainer'
import { fitsBudget } from '@/features/agency-console/api/agency-influencer-deals'
import { AgencyMoneyExplainer } from '@/pages/agency-console/AgencyMoneyExplainer'

const code = (p: string) => stripComments(readFileSync(p, 'utf-8'))

describe('① 예시 금액', () => {
  it('유어딜 5% · 수수료 5% · 상한 15% → 링크로 8,000원 / 링크 없이 9,000원', () => {
    const ex = agencyMoneyExample(5)
    expect(ex.dealPct).toBe(10)
    expect(ex.withLink).toEqual({ price: 10000, urdeal: 500, agency: 500, influencer: 1000, store: 8000 })
    expect(ex.withoutLink).toEqual({ price: 10000, urdeal: 500, agency: 500, influencer: 0, store: 9000 })
  })
  it('소개비는 상한에서 수수료를 뺀 만큼까지만', () => {
    expect(agencyMoneySplit(10000, 5, 5, 20, 15).influencer).toBe(1000)
    expect(agencyMoneySplit(10000, 5, 5, 3, 15).influencer).toBe(300)
  })
  it('네 몫의 합은 판매액과 같다', () => {
    for (const u of [0, 5, 10]) {
      const { withLink: a } = agencyMoneyExample(u)
      expect(a.urdeal + a.agency + a.influencer + a.store).toBe(a.price)
    }
  })
})

describe('② 설명 글 = 코드 규칙', () => {
  it('예시의 소개비는 상한 안이라 바로 발효되고, 그보다 크면 사장님 승인', () => {
    const { feePct, budgetPct } = AGENCY_MONEY_EXAMPLE
    expect(fitsBudget(feePct, budgetPct, budgetPct - feePct)).toBe(true)
    expect(fitsBudget(feePct, budgetPct, budgetPct - feePct + 0.5)).toBe(false)
  })
  it('"상품마다 다르게 정할 수는 없어요" — 소개비 계약 표에 상품 칸이 없다', () => {
    const ddl = code('src/features/agency-console/api/agency-influencer-deals.ts').match(/CREATE TABLE IF NOT EXISTS agency_influencer_deals \(([\s\S]*?)\)`/)
    expect(ddl).not.toBeNull()
    expect(ddl![1]).not.toMatch(/product_id/)
    expect(code('src/pages/agency-console/AgencyMoneyExplainer.tsx')).toMatch(/상품마다 다르게 정할 수는 없어요/)
  })
  it('"에이전시 자기 링크엔 소개비 없음" 코드가 되살아나지 않았다(설명이 둘 다 받는다고 말한다)', () => {
    expect(code('src/features/agency-console/api/agency-influencer-deals.ts')).not.toMatch(/isOwnAgencyReferral/)
  })
})

describe('③ 숫자는 서버에서', () => {
  it('/money-facts 는 공개 · 요율은 loadFeeRates · 스위치 둘을 읽는다', () => {
    const r = code('src/features/agency-console/api/agency-money-facts.ts')
    expect(r).toMatch(/app\.get\('\/money-facts', async/)
    expect(r).not.toMatch(/requireAgencyStaff/)
    expect(r).toMatch(/loadFeeRates\(DB\)/)
    expect(r).toMatch(/isAgencyDealsEnabled\(DB\)/)
    expect(r).toMatch(/isAgencySharePayoutEnabled\(DB\)/)
    expect(r).toMatch(/urdealFeePct: rates\.platformPct/)
    expect(code('src/features/agency-console/api/agency-stores.routes.ts')).toMatch(/registerAgencyMoneyFactsRoute\(agencyStoresRoutes\)/)
  })
  it('화면은 유어딜 % 를 적지 않고 받은 값을 쓴다', () => {
    const s = code('src/pages/agency-console/AgencyMoneyExplainer.tsx')
    expect(s).toMatch(/agencyRequest<Facts>\('\/money-facts', \{ auth: false \}\)/)
    expect(s).toMatch(/유어딜 수수료 \$\{facts\.urdealFeePct\}%/)
    expect(s).not.toMatch(/유어딜 수수료 \d+%/)
  })
})

describe('④ 그려 보기 — 스위치에 따라 문장이 바뀐다', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals() })
  const stub = (body: Record<string, unknown>, ok = true) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status: ok ? 200 : 500, headers: { 'Content-Type': 'application/json' } })))

  it('둘 다 꺼짐 → 예시 금액 + "준비 중", "정산해 드려요" 없음', async () => {
    stub({ success: true, urdealFeePct: 5, dealsEnabled: false, payoutEnabled: false })
    const { getByTestId, getByText, queryByText } = render(<AgencyMoneyExplainer />)
    await waitFor(() => getByTestId('agency-money-status'))
    const ex = getByTestId('agency-money-example').textContent || ''
    expect(ex).toContain('8,000원')
    expect(ex).toContain('유어딜 수수료 5%')
    // 🎬 2026-12-23 표 → 막대: 두 경우를 눌러서 바꿔 본다. 소개비 0원 · 사장님 9,000원.
    fireEvent.click(getByText('링크 없이'))
    expect(getByTestId('agency-money-example').textContent).toContain('9,000원')
    expect(getByTestId('agency-money-status').textContent).toContain('사장님과 직접 주고받아')
    expect(queryByText(/정산해 드려요/)).toBeNull()
  })
  it('둘 다 켜짐 → 안 되는 것이 없으니 진행 상황 칸이 아예 없다(2026-12-23 심플)', async () => {
    stub({ success: true, urdealFeePct: 5, dealsEnabled: true, payoutEnabled: true })
    const { getByTestId, queryByTestId } = render(<AgencyMoneyExplainer />)
    await waitFor(() => getByTestId('agency-money-example'))
    expect(queryByTestId('agency-money-status')).toBeNull()
    expect(getByTestId('agency-money-explainer').textContent).not.toContain('준비 중')
  })
  it('규칙은 접혀 있다 — 펼치기 전엔 막대만 읽는다', () => {
    stub({ success: false, error: 'x' }, false)
    const { getByTestId } = render(<AgencyMoneyExplainer />)
    const d = getByTestId('agency-money-rules') as HTMLDetailsElement
    expect(d.tagName).toBe('DETAILS'); expect(d.open).toBe(false)
  })
  it('못 받으면 예시 금액과 진행 상황을 숨기고 규칙 글만', async () => {
    stub({ success: false, error: 'x' }, false)
    const { queryByTestId, getByTestId } = render(<AgencyMoneyExplainer />)
    await new Promise((r) => setTimeout(r, 20))
    expect(getByTestId('agency-money-explainer').textContent).toContain('상한을 넘으면 사장님 승인이 필요해요')
    expect(queryByTestId('agency-money-example')).toBeNull()
    expect(queryByTestId('agency-money-status')).toBeNull()
  })
})

describe('⑤ 놓인 곳', () => {
  it('가입 화면 옆 칸', () => {
    expect(code('src/pages/agency-console/AgencySignupPage.tsx')).toMatch(/aside=\{<AgencyMoneyExplainer \/>\}/)
  })
  it('마이 에이전시 구역 — 줄 하나와 시트', () => {
    const s = code('src/pages/agency-console/AgencySection.tsx')
    // 🧾 2026-12-21 '수익' 한 줄 — 지급이 꺼져 있으면 설명 한 장, 켜져 있으면 정산 시트 아래에 같은 설명.
    expect(s).toMatch(/label="수익"[\s\S]{0,300}onClick=\{\(\) => setSheet\(payouts\?\.enabled \? 'payout' : 'money'\)\}/)
    expect(code('src/pages/agency-console/AgencyScreens.tsx')).toMatch(/screen === 'money'\) return \([\s\S]{0,200}<AgencyMoneyExplainer \/>/)
    expect(s).toMatch(/footer=\{<div[^\n]*<AgencyMoneyExplainer folded \/><\/div>\}/)
  })
})
