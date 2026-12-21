/**
 * ✂️ **이용권 등록 — 쓸데없는 말과 단계를 뺀다** (2026-12-21 대표 *"글씨 크기나 그런게 문제가 아니라 그냥 쓸데없는건 없애고,
 * 필요없는 과정은 빼는데에 있어. 필요 이상의 불필요한 글자라던지."*).
 *
 * 사장님·에이전시가 가장 많이 여는 시트(마이·콘솔 → 이용권 등록)에서 뺀 것:
 *   ① 매장이 이미 정해져 있으면 '매장' 단계를 건너뛴다(등록 완료 · 운영 방식 선택 완료 · 매장 이름 — **셋 다** 확인될 때만)
 *   ② 시트 제목과 같은 머리글, 단계 칩과 겹치는 진행선
 *   ③ 펼쳐도 낡은 '공구가는 단일 가격' 안내 한 장뿐이던 '고급 설정'
 *   ④ 등록된 매장인데도 다시 보이던 이름·주소·전화·PIN 칸과 좌표 줄('다시 검색' 을 누르면 그대로 나온다)
 *   ⑤ 완료 화면의 설명문, 칸마다 붙은 두세 줄짜리 설명(→ 한 줄 또는 없음)
 *
 * ## 이 시험이 **못 하는 것**
 * 시트 안 실제 모양(얼마나 짧아졌는지)은 못 잰다 — 로그인 화면이라 대표·현정 폰 확인이 맡는다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { shouldSkipStoreStep } from '@/pages/SellerMealVoucherNewPage'

const R = (p: string) => readFileSync(p, 'utf8')
const PAGE = 'src/pages/SellerMealVoucherNewPage.tsx'

describe("① 매장이 정해져 있으면 '매장' 단계를 건너뛴다", () => {
  it('셋 다 확인될 때만 건너뛴다 — 하나라도 모르면 종전처럼 매장부터', () => {
    expect(shouldSkipStoreStep(true, true, true)).toBe(true)
    expect(shouldSkipStoreStep(false, true, true), '매장 등록 전인데 건너뛰면 등록 게이트를 못 본다').toBe(false)
    expect(shouldSkipStoreStep(true, false, true), '운영 방식을 안 골랐는데 건너뛰면 고를 기회가 없다').toBe(false)
    expect(shouldSkipStoreStep(true, true, false), '매장 이름이 없는데 건너뛰면 빈 매장으로 등록된다').toBe(false)
    expect(shouldSkipStoreStep(null, true, true), '판정 실패(null)는 건너뛰지 않는다').toBe(false)
    expect(shouldSkipStoreStep(true, null, true)).toBe(false)
  })

  it('두 판정이 다 온 뒤에 한 번만, 아직 매장 단계일 때만 넘긴다(사람이 뒤로 가면 다시 안 넘긴다)', () => {
    const src = R(PAGE)
    expect(src).toMatch(/Promise\.all\(\[ctxReq, feeReq\]\)\.then\(\(\) => \{\s*if \(alive && shouldSkipStoreStep\(ready, channel, named\)\) setStep\(s => \(s === 0 \? 1 : s\)\)/)
  })

  it("건너뛴 뒤에도 매장을 바꿀 길이 있다 — '이용권' 단계 맨 위 [매장 바꾸기]", () => {
    expect(R(PAGE)).toMatch(/step === 1 && form\.restaurant_name &&[\s\S]{0,400}onClick=\{\(\) => setStep\(0\)\}/)
  })
})

describe('② ~ ⑤ 겹치거나 낡은 글자를 뺀다', () => {
  it('시트 안에서는 머리글을 안 그린다 · 진행선이 없다', () => {
    const src = R(PAGE)
    expect(src).toMatch(/\{!embedded && <DashboardPageHeader/)
    expect(src).not.toContain('transition-[width] duration-500')
    expect(src).not.toContain('이용권/공동구매 상품 등록')
  })

  it("'고급 설정' 과 낡은 '공구가는 단일 가격' 안내가 없다", () => {
    const s = R('src/pages/seller-meal-voucher/SaleSettingsStep.tsx')
    expect(s).not.toContain('고급 설정</span>')
    expect(s).not.toContain('singlePriceDesc')
    expect(R(PAGE)).not.toContain('showAdvanced')
  })

  it('등록된 매장이면 매장 칸을 다시 그리지 않는다 — [다시 검색] 이나 매장 없음일 때만', () => {
    const s = R('src/pages/seller-meal-voucher/StoreStep.tsx')
    expect(s).toMatch(/\{\(!hasStoreInfo \|\| showMap\) && \(<>/)
    expect(s).not.toContain('storeAutoFilled')
    expect(s).not.toContain("t('seller.mealVoucher.coordinates')")
    expect(s).not.toContain('pinHint')
  })

  it('완료 화면 설명문이 없다(커미션이라는 옛 말도 같이)', () => {
    expect(R(PAGE)).not.toContain('doneDesc')
  })

  it('한국어 안내가 한 줄로 줄었다', () => {
    const ko = JSON.parse(R('public/locales/ko/translation.json')).seller.mealVoucher
    for (const k of ['usageTermsHint', 'promoHint', 'photoLead', 'registerStoreRequired', 'registerStoreFirst', 'registerStoreHint'])
      expect(ko[k].length, `${k} 가 다시 길어졌다: ${ko[k]}`).toBeLessThanOrEqual(30)
  })
})
