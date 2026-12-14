/**
 * 🪪 에이전시 사업자/개인 구분을 어드민이 바꾼다 — 2026-12-14 (대표 *"뽀야가 근데 사업자가 아닌데"*)
 *
 * 승인 뒤엔 구분을 바꿀 길이 없어서, 개인인 에이전시가 '사업자' 로 남으면 지급 때 3.3% 원천징수가 빠진다.
 * 이 시험이 못 막는 것: 실제 D1 갱신(배선과 입력 검사만 본다).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { planAgencyPayout } from '@/worker/utils/agency-share-payout'

const src = readFileSync('src/features/agency-console/api/agency-admin.routes.ts', 'utf8')
const block = src.slice(src.indexOf("'/agency-accounts/:id/kind'"))

describe('에이전시 사업자/개인 변경', () => {
  it('정산 권한(super·finance)만, 두 값만 받는다', () => {
    expect(block).toMatch(/^'\/agency-accounts\/:id\/kind', requireAdminRole\('super', 'finance'\)/)
    expect(block).toMatch(/body\.kind === 'individual' \|\| body\.kind === 'business' \? body\.kind : null/)
  })
  it('전후 값을 감사 로그에 남긴다', () => {
    expect(block).toMatch(/action: 'change_agency_kind'/)
    expect(block).toMatch(/before: \{ kind: before\.kind \}, after: \{ kind \}/)
  })
  it('지급은 신청 때 구분을 읽는다 — 개인이면 3.3% 원천징수, 사업자면 없음', () => {
    const ind = planAgencyPayout('individual', 100_000)
    const biz = planAgencyPayout('business', 100_000)
    expect(ind.withholding).toBeGreaterThan(0)
    expect(biz.withholding).toBe(0)
  })
})
