/**
 * 💳 결제 버튼 한 벌 (2026-12-23 대표 "결제하기 버튼 개선해줘. 지금 별로다").
 * 못 보는 것: 실제로 예쁜지. 그건 그려서 본다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { payCtaLabel } from '@/shared/pay-cta'

const R = (f: string) => readFileSync(f, 'utf8')
const PAY = ['src/pages/group-buy/DealBottomBar.tsx', 'src/pages/checkout/StayCheckout.tsx', 'src/pages/TossWidgetPayPage.tsx', 'src/components/payments/TossPaymentWidget.tsx', 'src/pages/VoucherDetailPage.tsx']

describe('결제 버튼 한 벌', () => {
  it('돈이 나가는 마지막 버튼은 모두 같은 모양과 문구를 쓴다', () => {
    for (const f of PAY) { expect(R(f), f).toMatch(/className=\{`(w-full|flex-1) \$\{(PAY_CTA_CLS|dealEnough \? PAY_CTA)/); expect(R(f), f).toContain('payCtaLabel(') }
  })
  it('금액을 말하고, 모르는 금액은 0원이라고 하지 않는다', () => {
    expect([payCtaLabel(31000), payCtaLabel('1500'), payCtaLabel(0), payCtaLabel(NaN), payCtaLabel(undefined)]).toEqual(['31,000원 결제하기', '1,500원 결제하기', '결제하기', '결제하기', '결제하기'])
  })
  it('PC 이용권 상자도 결제하기. 번역 파일이 옛말로 덮지 않는다', () => {
    expect(R('src/pages/group-buy/DealPurchaseBox.tsx')).toContain("ctaLabel = '결제하기'")
    expect(JSON.parse(R('public/locales/ko/translation.json')).passBuy.buyWithAmount).toBe('{{amount}}원 결제하기')
  })
  it('교환권: 카드와 딜이 나란히 서고, 지금 낼 수 있는 쪽 하나만 파랗다', () => {
    const s = R('src/pages/VoucherDetailPage.tsx')
    expect(s).toContain('dealEnough ? PAY_CTA_CLS : PAY_CTA_ALT_CLS')
    expect(s).toContain('dealEnough ? PAY_CTA_ALT_CLS : PAY_CTA_CLS')
  })
})

describe('상권 리포트: 조회 실패는 0곳이 아니다', () => {
  it('세 조회 중 하나라도 실패하면 503 으로 말한다', () => {
    const s = R('src/features/marketing/api/area-report-public.routes.ts')
    expect(s).toContain('if (!regionRows) return failed()'); expect(s).toContain('if (!byCategory || !recent) return failed()')
    expect(s).toMatch(/503, \{ 'Cache-Control': 'no-store'/)
  })
})
