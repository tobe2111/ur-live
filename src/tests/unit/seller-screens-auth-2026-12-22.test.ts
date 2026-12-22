/**
 * 🏪 사장님 화면을 라이브에서 로그인한 채 전부 열어 보고 나온 것 (2026-12-22 — 점검용 매장 · 화면 70여 개)
 *
 *   ① 환불 요청 · 상품 문의 · 실시간 현황 · 매장 원장: 주소가 `/api/seller/` 로 시작하지 않아 사장님 토큰 없이 나갔고,
 *      서버는 손님 세션으로 판정해 403 을 줬다. 손님 로그인도 되어 있는 모든 사장님이 "불러오지 못했어요" 를 봤다.
 *   ② 매장 영입: 서버는 손님 신원만 받는데(`requireUser`) 앱이 사장님 토큰을 붙여 늘 403.
 *   ③ 가게 이관 · 공급 소싱 · 상품 등록의 라이브 목록: 서버를 지운 뒤에도 화면이 그 주소를 불렀다(404).
 *
 * 못 보는 것: 주소를 변수로 조립한 호출 · 서버가 그 주소에서 실제로 무엇을 돌려주는지 · 화면 모양.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { isSellerOnlyOutsidePrefix } from '@/lib/api-seller-paths'
import { stripComments } from '../helpers/source-text'

const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n)
  return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(n) ? [p] : []
})

describe('사장님 전용인데 /api/seller/ 밖에 있는 주소', () => {
  it('다섯 기능의 읽기와 쓰기에 사장님 토큰을 붙인다', () => {
    for (const u of [
      '/api/returns/seller', '/api/returns/12/approve', '/api/returns/12/reject', '/api/returns/12/approve-cancel',
      '/api/returns/12/inspect', '/api/returns/12/exchange-ship',
      '/api/products/qna/seller/list', '/api/products/qna/seller/list?status=open', '/api/products/qna/answer/3',
      '/api/seller-marketing/realtime-stats', '/api/seller-experience-campaigns', '/api/ledger/my',
    ]) expect(isSellerOnlyOutsidePrefix(u), u).toBe(true)
  })
  it('손님이 부르는 비슷한 주소에는 붙이지 않는다', () => {
    for (const u of [
      '/api/returns/my', '/api/returns/request', '/api/returns/12/shipping', '/api/returns/admin',
      '/api/products/qna/3123', '/api/products/3123', '/api/seller-public/12', '/api/prospects/mine', '/api/ledger/mystery',
    ]) expect(isSellerOnlyOutsidePrefix(u), u).toBe(false)
  })
  it('인터셉터가 공개 판정보다 먼저 보고, 손으로 실은 헤더(어드민)는 건드리지 않는다', () => {
    const src = stripComments(readFileSync('src/lib/api.ts', 'utf8'))
    const mine = src.indexOf("if (isSellerOnlyOutsidePrefix(url) && !config.headers['Authorization']")
    expect(mine).toBeGreaterThan(0)
    expect(src.indexOf('if (isPublicAPI(url)) return config')).toBeGreaterThan(mine)
  })
  it('매장 영입에는 대시보드 토큰을 붙이지 않는다 — 서버는 손님 신원만 받는다', () => {
    expect(stripComments(readFileSync('src/lib/api.ts', 'utf8'))).not.toContain("url.startsWith('/api/prospects')")
    const server = stripComments(readFileSync('src/features/seller-prospects/api/seller-prospects.routes.ts', 'utf8'))
    expect(server).toMatch(/get\('\/mine', requireUser\(\)/)
  })
})

describe('사장님 화면이 부르는 주소 — 전부 사장님 토큰 규칙 안에 있거나 이유가 적혀 있다', () => {
  /** 규칙 밖이어도 되는 주소. 늘릴 때는 근거를 옆에 적는다. */
  const ALLOWED: Record<string, string> = {
    '/api/prospects': '손님 신원으로 부른다(서버 requireUser)',
    '/api/curator/me/dashboard': '손님 신원 — 내 소개비 카드',
    '/api/affiliate/link/stay/': '손님 신원 — 소개 링크는 사람 기준',
    '/api/kakao/place/': '공개 프록시(횟수 제한)',
    '/api/naver/image/search': '공개 프록시(횟수 제한)',
    '/api/group-buy/commission-rate': '공개 요율',
    '/api/products': '공개 상품 목록',
    '/api/donation-boosters-public/': '공개 조회(이름 그대로) — 라이브 후원, 지금은 중단된 기능',
    '/api/upload/': '손님·사장님 둘 다 받는다(파일 올리기)',
  }
  const files = [...walk('src/pages'), ...walk('src/components/seller')]
    .filter((f) => /\/pages\/(Seller[A-Z]|MyLedger|seller-(?!public|register))/.test(f) || f.includes('/components/seller/'))
    .filter((f) => !/SellerPublicPage/.test(f))
  it('규칙 밖 주소는 손으로 헤더를 싣거나 허용 목록에 있다', () => {
    expect(files.length).toBeGreaterThan(80)
    const bad: string[] = []
    let calls = 0
    for (const f of files) {
      const s = stripComments(readFileSync(f, 'utf8'))
      for (const m of s.matchAll(/(?:api\.(?:get|post|put|patch|delete)(?:<[^(]*>)?\(|useApiQuery[^(]*\(\s*\[[^\]]*\]\s*,)\s*[`'"](\/api\/[^`'"?]*)/g)) {
        calls++
        const u = m[1].replace(/\$\{[^}]*\}/g, '12')
        // 호출 하나의 괄호가 닫힐 때까지 — 그 안에 headers 가 있으면 부르는 쪽이 토큰을 싣는다.
        let d = 1; let i = m.index! + m[0].indexOf('(') + 1
        while (i < s.length && d > 0) { if (s[i] === '(') d++; else if (s[i] === ')') d--; i++ }
        if (/headers/.test(s.slice(m.index!, i))) continue
        if (/^\/api\/(seller|youtube|guides|notifications|dashboard-notifications)(\/|$)/.test(u) || isSellerOnlyOutsidePrefix(u.replace('/12/12', '/12/approve'))) continue
        if (Object.keys(ALLOWED).some((p) => (p.endsWith('/') ? u.startsWith(p) : u === p || u.startsWith(p + '/')) && !u.startsWith('/api/products/'))) continue
        bad.push(`${u} — ${f}`)
      }
    }
    expect(calls).toBeGreaterThan(150)
    expect(bad, `사장님 화면이 토큰이 안 붙는 주소를 부른다. api-seller-paths.ts 에 넣거나 ALLOWED 에 근거와 함께 적을 것:\n${bad.join('\n')}`).toEqual([])
  })
  it('서버를 지운 주소를 부르지 않는다', () => {
    const gone = ['/api/seller/streams', '/api/seller/transfers', '/api/supply/products']
    const bad = walk('src/pages').concat(walk('src/components')).flatMap((f) => {
      const raw = readFileSync(f, 'utf8')
      const hit = gone.filter((u) => raw.includes(u)) // 주석 제거는 걸린 파일만(전부 벗기면 느리다)
      const code = hit.length ? stripComments(raw) : ''
      return hit.filter((u) => code.includes(u)).map((u) => `${u} — ${f}`)
    })
    expect(bad).toEqual([])
  })
})
