/**
 * 🔑 국세청 서비스키 이중 인코딩 방지 + 운영 자가 점검 (2026-12-13 — 새벽 자동 노출 점검에서 발견)
 *
 * 지키는 것:
 *   ① 인코딩판(`%2B`…)이든 디코딩판(`+/=`)이든 국세청으로 나가는 serviceKey 는 **한 번만** 인코딩된 같은 값이다.
 *   ② 진위확인·상태조회 둘 다 그 정규화를 거친다(원래 `encodeURIComponent(key)` 그대로라 인코딩판이면 인증 실패).
 *   ③ 자가 점검은 토큰 없으면 403, 응답 어디에도 키 값이 없다, DB 에 쓰지 않는다.
 * ⚠️ 못 보는 것: 운영에 실제로 어느 판이 들어 있는지 · 국세청 실응답 — 그건 `nts-selftest.yml` 실행 결과로 본다.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { ntsServiceKeyParam, ntsValidateBusiness, ntsCheckStatus } from '@/worker/utils/nts-business-verify'
import { ntsSelftestRoutes, NTS_SELFTEST_BNO } from '@/worker/routes/nts-selftest.routes'
import { stripComments } from '../helpers/source-text'

const DECODED = 'abc+def/ghi=='
const ENCODED = 'abc%2Bdef%2Fghi%3D%3D'

afterEach(() => { vi.unstubAllGlobals() })

describe('① 서비스키 정규화', () => {
  it('인코딩판과 디코딩판이 같은 값이 된다 — 두 번 인코딩하지 않는다', () => {
    expect(ntsServiceKeyParam(DECODED)).toBe(ENCODED)
    expect(ntsServiceKeyParam(ENCODED)).toBe(ENCODED)
    expect(ntsServiceKeyParam(ENCODED)).not.toContain('%25')
    expect(ntsServiceKeyParam('')).toBe('')
    expect(ntsServiceKeyParam('  plainKEY123  ')).toBe('plainKEY123')
  })
})

describe('② 실제 호출 URL', () => {
  it('진위확인·상태조회 모두 정규화된 키로 부른다', async () => {
    const urls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (u: string) => {
      urls.push(String(u))
      return new Response(JSON.stringify({ status_code: 'OK', data: [{ b_no: '1248100998', valid: '02', b_stt: '계속사업자', status: { b_stt: '계속사업자' } }] }), { status: 200 })
    }))
    await ntsValidateBusiness(ENCODED, { businessNumber: '1248100998', representative: '점검용', startDate: '19000101' })
    await ntsCheckStatus(ENCODED, ['1248100998'])
    expect(urls).toHaveLength(2)
    for (const u of urls) {
      expect(u).toContain(`serviceKey=${ENCODED}`)
      expect(u, '%25 가 보이면 이중 인코딩').not.toContain('%25')
    }
    const src = stripComments(readFileSync('src/worker/utils/nts-business-verify.ts', 'utf-8'))
    expect(src, '날 키 인코딩으로 되돌리면 인코딩판 키가 다시 거절된다').not.toMatch(/serviceKey=\$\{encodeURIComponent\(apiKey\)\}/)
  })
})

describe('③ 운영 자가 점검', () => {
  const TOKEN = 'tok-0123456789abcdef'
  const writes: string[] = []
  const DB = {
    prepare(sql: string) {
      if (/^\s*(UPDATE|INSERT|DELETE|REPLACE)/i.test(sql)) writes.push(sql)
      const st = {
        bind: () => st,
        all: async () => ({ results: [{ v: '1', n: 3 }, { v: '', n: 7 }] }),
        first: async () => ({ n: 2 }),
        run: async () => { writes.push(sql); return {} },
      }
      return st
    },
  } as unknown as D1Database

  it('토큰이 없거나 틀리면 403', async () => {
    const env = { DB, REPAIR_SCHEMA_TOKEN: TOKEN, PUBLIC_DATA_SERVICE_KEY: DECODED }
    expect((await ntsSelftestRoutes.request('/api/_internal/nts-selftest', {}, env)).status).toBe(403)
    expect((await ntsSelftestRoutes.request('/api/_internal/nts-selftest', { headers: { 'X-Repair-Token': 'wrong-token-xxxxxxx' } }, env)).status).toBe(403)
    expect((await ntsSelftestRoutes.request('/api/_internal/nts-selftest', { headers: { 'X-Repair-Token': TOKEN } }, { DB })).status).toBe(403)
  })

  it('키 두 자리를 따로 재고, 응답에 키 값이 없고, DB 에 쓰지 않는다', async () => {
    const seen: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (u: string) => {
      seen.push(String(u))
      if (String(u).includes('/status')) return new Response(JSON.stringify({ data: [{ b_no: NTS_SELFTEST_BNO, b_stt: '계속사업자' }] }), { status: 200 })
      return new Response(JSON.stringify({ data: [{ valid: '02', valid_msg: '확인할 수 없습니다.' }] }), { status: 200 })
    }))
    const env = { DB, REPAIR_SCHEMA_TOKEN: TOKEN, PUBLIC_DATA_SERVICE_KEY: ENCODED }
    const res = await ntsSelftestRoutes.request('/api/_internal/nts-selftest', { headers: { 'X-Repair-Token': TOKEN } }, env)
    expect(res.status).toBe(200)
    const text = await res.text()
    for (const secret of [ENCODED, DECODED, 'abc', TOKEN]) expect(text).not.toContain(secret)
    const body = JSON.parse(text) as { used_by_auto_visible: string; keys: Array<Record<string, unknown>>; history: Record<string, unknown> }
    expect(body.used_by_auto_visible).toBe('PUBLIC_DATA_SERVICE_KEY')
    expect(body.keys[0]).toMatchObject({ name: 'PUBLIC_DATA_SERVICE_KEY', present: true, looks_encoded: true, status_ok: true, status_b_stt: '계속사업자', validate_ok: true, validate_valid: '02' })
    expect(body.keys[1]).toEqual({ name: 'NTS_API_KEY', present: false })
    expect(body.history).toEqual({ nts_checked: { 1: 3, empty: 7 }, auto_visible_marked: 2 })
    expect(seen.every((u) => u.includes(`serviceKey=${ENCODED}`))).toBe(true)
    expect(writes).toEqual([])
  })

  it('국세청이 거절하면 그대로 보여 준다(조용히 성공처럼 보이지 않게)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"code":-4,"msg":"등록되지 않은 인증키 입니다."}', { status: 401 })))
    const env = { DB, REPAIR_SCHEMA_TOKEN: TOKEN, NTS_API_KEY: DECODED }
    const body = await (await ntsSelftestRoutes.request('/api/_internal/nts-selftest', { headers: { 'X-Repair-Token': TOKEN } }, env)).json() as { used_by_auto_visible: string; keys: Array<Record<string, unknown>> }
    expect(body.used_by_auto_visible).toBe('NTS_API_KEY')
    expect(body.keys[1]).toMatchObject({ present: true, status_ok: false, validate_ok: false, validate_message: 'NTS API HTTP 401' })
  })
})
