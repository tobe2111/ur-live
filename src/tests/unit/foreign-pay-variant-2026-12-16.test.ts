/**
 * 🌏 외국인 손님에게 해외 결제창 (2026-12-16 대표 지시) — 결제위젯 variant 고르기.
 *
 * 지키는 것(실제 함수):
 *   ① 스위치가 꺼졌으면(토스 승인 전) 누구에게나 지금 국내 variant 그대로
 *   ② 스위치가 켜졌어도 해외 variant 이름이 비었으면 꺼진 것으로 본다
 *   ③ 켜졌을 때 한국 IP·한국어 브라우저 손님은 국내 variant 그대로
 *   ④ 켜졌을 때 해외 접속(나라 코드 ≠ KR) 이거나 외국어 브라우저면 해외 variant + 영문 약관
 *   ⑤ 영문 약관 variant 가 없으면 국내 약관 variant 를 그대로 쓴다
 *   ⑥ 나라 모름(XX·T1·빈 값)·언어 모름(빈 값·*)은 국내로 본다 — 확실할 때만 해외
 *   ⑦ client-key 응답이 이 함수를 쓰고, 금액·통화 코드는 건드리지 않는다(소스 확인)
 *
 * ⚠️ 못 보는 것: 토스 어드민의 실제 variant(승인 전이라 아직 없음) · 해외카드 실결제 · PayPal(USD, 범위 밖).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  pickTossVariants, isForeignAcceptLanguage, isForeignBuyer, isForeignPayEnabled,
} from '@/worker/utils/foreign-pay-variant'

const base = { TOSS_VARIANT_PAYMENT: 'DOMESTIC', TOSS_VARIANT_AGREEMENT: 'AGREEMENT' }
const on = { ...base, TOSS_FOREIGN_PAY_ENABLED: 'true', TOSS_VARIANT_PAYMENT_FOREIGN: 'FOREIGN', TOSS_VARIANT_AGREEMENT_FOREIGN: 'AGREEMENT-EN' }

describe('외국인 해외 결제창 variant', () => {
  it('① 스위치 꺼짐 → 외국인도 국내 variant', () => {
    expect(pickTossVariants(base, 'US', 'en-US')).toEqual({ payment: 'DOMESTIC', agreement: 'AGREEMENT', foreign: false })
    expect(pickTossVariants({ ...on, TOSS_FOREIGN_PAY_ENABLED: 'false' }, 'US', 'en-US').foreign).toBe(false)
  })

  it('② 켜졌어도 해외 variant 이름이 비면 꺼짐', () => {
    expect(isForeignPayEnabled({ ...on, TOSS_VARIANT_PAYMENT_FOREIGN: '  ' })).toBe(false)
    expect(pickTossVariants({ ...on, TOSS_VARIANT_PAYMENT_FOREIGN: '' }, 'JP', 'ja').payment).toBe('DOMESTIC')
  })

  it('③ 한국 IP · 한국어 브라우저 → 국내', () => {
    expect(pickTossVariants(on, 'KR', 'ko-KR,ko;q=0.9,en;q=0.8')).toEqual({ payment: 'DOMESTIC', agreement: 'AGREEMENT', foreign: false })
  })

  it('④ 해외 접속 또는 외국어 브라우저 → 해외 variant + 영문 약관', () => {
    expect(pickTossVariants(on, 'US', 'ko-KR')).toEqual({ payment: 'FOREIGN', agreement: 'AGREEMENT-EN', foreign: true })
    expect(pickTossVariants(on, 'KR', 'en-US,en;q=0.9')).toEqual({ payment: 'FOREIGN', agreement: 'AGREEMENT-EN', foreign: true })
    expect(pickTossVariants({ ...on, TOSS_FOREIGN_PAY_ENABLED: ' TRUE ' }, 'CN', 'zh-CN').foreign).toBe(true)
  })

  it('⑤ 영문 약관이 없으면 국내 약관 그대로', () => {
    const { TOSS_VARIANT_AGREEMENT_FOREIGN: _drop, ...noEn } = on
    expect(pickTossVariants(noEn, 'US', 'en').agreement).toBe('AGREEMENT')
  })

  it('⑥ 모르면 국내로 본다', () => {
    expect(isForeignAcceptLanguage('')).toBe(false)
    expect(isForeignAcceptLanguage(null)).toBe(false)
    expect(isForeignAcceptLanguage('*')).toBe(false)
    expect(isForeignAcceptLanguage('KO')).toBe(false)
    expect(isForeignBuyer('XX', '')).toBe(false)
    expect(isForeignBuyer('T1', undefined)).toBe(false)
    expect(isForeignBuyer('', 'ko')).toBe(false)
    expect(pickTossVariants(on, '', '').foreign).toBe(false)
  })

  it('⑦ client-key 응답이 pickTossVariants 를 쓰고 KRW·승인 코드는 그대로', () => {
    const src = readFileSync(resolve(__dirname, '../../worker/routes/payment.routes.ts'), 'utf8')
    const block = src.slice(src.indexOf("paymentsRouter.get('/client-key'"))
    expect(block).toContain('pickTossVariants(')
    expect(block).toContain('foreign_variant: picked.foreign')
    expect(block).toContain("Cache-Control', 'no-store")
    expect(block).not.toMatch(/currency|USD|amount/)
  })
})
