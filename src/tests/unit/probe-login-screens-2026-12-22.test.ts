/**
 * 🤖 로그인 화면 점검기 자신을 지킨다 (2026-12-22) — 점검기가 조용히 헛돌면 "문제 0" 이 거짓이 된다.
 * 못 보는 것: 라이브에서 실제로 로그인이 되는지(그건 점검기가 끝나는 값 2 로 말한다).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
// @ts-expect-error — 타입 선언 없는 .mjs
import { sellerPages, robotPassword, BAD_TEXT, USER_PAGES, isIntendedBlock } from '../../../scripts/probe-login-screens.mjs'

const script = readFileSync('scripts/probe-login-screens.mjs', 'utf8')

describe('로그인 화면 점검기', () => {
  it('사장님 화면을 라우트 파일에서 50개 넘게 뽑고, 문제가 났던 화면이 들어 있다', () => {
    const pages: string[] = sellerPages(readFileSync('src/routes/seller.routes.tsx', 'utf8'))
    expect(pages.length).toBeGreaterThan(50)
    for (const p of ['/seller/returns', '/seller/product-questions', '/seller/realtime', '/seller/ledger', '/seller/prospects', '/seller/products/3127/edit']) expect(pages).toContain(p)
    expect(pages.some((p) => p.includes(':') || p.includes('*'))).toBe(false)
  })
  it('손님 화면 목록에 겹친 것이 없다', () => {
    expect(new Set(USER_PAGES).size).toBe(USER_PAGES.length)
    expect(USER_PAGES).toContain('/my-orders')
  })
  it('실패 문구는 잡고 평범한 문구는 안 잡는다', () => {
    for (const t of ['목록을 불러오지 못했어요', '₩NaN', '페이지를 찾을 수 없어요']) expect(BAD_TEXT.test(t), t).toBe(true)
    for (const t of ['해당하는 주문이 없어요', '이번 달 판매 ₩0', '다시 시도']) expect(BAD_TEXT.test(t), t).toBe(false)
  })
  it('규칙이 막은 것만 넘기고, 이유 없는 거절은 문제로 센다 · 볼 화면이 0개면 멈춘다', () => {
    expect(isIntendedBlock(403, { blocked: true, code: 'ADS_DB_AGENCY_BLOCKED' })).toBe(true)
    expect(isIntendedBlock(403, { success: false, error: '권한이 없습니다' })).toBe(false)
    expect(isIntendedBlock(403, null)).toBe(false)
    expect(isIntendedBlock(500, { blocked: true, code: 'X' })).toBe(false)
    expect(script).toContain('if (!jobs.length) throw')
  })
  it('비밀번호를 적어 두지 않고 계산하며, 쓰기는 내보내지 않고 TLS 검증을 끄지 않는다', () => {
    expect(robotPassword('a')).not.toBe(robotPassword('b'))
    expect(robotPassword('a')).toBe(robotPassword('a'))
    expect(script).toContain('process.env.URDEAL_ADMIN_PASSWORD')
    expect(script).toContain("['GET', 'HEAD', 'OPTIONS'].includes(r.request().method()) ? r.continue() : r.abort()")
    expect(script).not.toMatch(/ignoreHTTPSErrors|ignore-certificate-errors|NODE_TLS_REJECT/)
  })
  it('이 컴퓨터에만 있는 경로를 import 에 바로 적지 않는다(CI 에서 파일째 못 읽는다)', () => {
    expect(script).not.toMatch(/import\((?!meta)/)
  })
})
