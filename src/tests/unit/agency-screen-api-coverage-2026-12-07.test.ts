/**
 * 🤝 에이전시가 여는 화면이 부르는 셀러 API 는 **전부** 서버 허용목록에서 판정이 나 있어야 한다 (2026-12-07)
 *
 * 🩸 왜 생겼나: 에이전시(wangja_ppoya)가 휴일도 부산점 이용권 수정 화면에서 사용 불가 날짜(12/25 · 1/1)를 넣었는데
 *   "저장하지 못했어요" 만 떴다. 에이전시 좌석은 기본 차단이고(`agency-product-scope.ts`) `unusable-dates` 가 허용목록에
 *   없었다. 같은 화면의 다른 칸(상품 수정 `PUT /products/:id`)은 열려 있어 저장되니 **아무도 몰랐다** — 라이브 활동 기록에
 *   `PUT /products/3123` 은 여러 번 있는데 `unusable-dates` 는 0번이었다.
 *   허용목록(서버)과 화면(클라)은 서로 다른 파일이라, 화면에 칸을 하나 더할 때 서버 목록을 잊으면 같은 일이 또 난다.
 *
 * ⇒ 이 시험은 에이전시 화면(`AGENCY_SCREENS`)의 라우트 → 페이지 → 그 페이지가 가져오는 셀러 화면 파일을 따라가며
 *   `/api/seller/...` 주소를 전부 뽑고, 각각이 **열려 있거나**(`agencyScopeDecision`) **일부러 막은 목록**(아래, 이유 필수)에
 *   있는지 본다. 새 호출을 더하면 둘 중 하나를 고르기 전까지 빨갛다.
 *
 * ⚠️ 이 시험이 못 막는 것:
 *   - 주소를 문자열 조립 밖(변수 한 개에 통째로 담아 다른 파일에서 넘김 등)으로 만든 호출 — 리터럴만 훑는다.
 *   - 메서드는 보지 않는다(어느 메서드든 하나라도 열려 있으면 "열림"). 메서드별 판정은 `agency-multi-store-scope` 시험이 본다.
 *   - "일부러 막음" 에 넣은 칸이 화면에 **보이는지**는 못 본다 — 그래서 그 목록의 이유에 화면 처리를 같이 적는다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync, statSync } from 'node:fs'
import path from 'node:path'
import { agencyScopeDecision } from '@/worker/utils/agency-product-scope'
import { isStoreSeatGuardSkipped } from '@/worker/utils/store-seat-guard'
import { readCode } from '../helpers/source-text'

const ROOT = path.resolve('src')

/** 에이전시 좌석에게 일부러 닫아 둔 셀러 API — 이유와 화면 처리를 함께 적는다. 숫자 자리는 `12`. */
const BLOCKED_ON_PURPOSE: Record<string, string> = {
  '/api/seller/seeding/offers/12': '무상 체험 = 매장이 비용을 대는 결정. 등록 화면이 에이전시 좌석에겐 칸을 안 그린다.',
  '/api/seller/fee-context/channel': '입점 채널 = 매장 수수료 결정(사장님 몫). 에이전시가 맡은 매장은 이미 채널이 있다.',
  '/api/seller/products/12/copy-to/12': '다른 매장으로 옮기기 — 맡은 매장 밖으로 나간다.',
  '/api/seller/dashboard/stats': '매장 전체 매출 — 에이전시 몫은 콘솔의 판매 시트가 따로 센다.',
  '/api/seller/deal-balance': '매장 딜 잔액 — 사장님 돈.',
  '/api/seller/orders': '매장 전체 주문(손님 연락처 포함) — 사장님 화면.',
  '/api/seller/streams': '라이브 커머스 영구 중단 — 수정 화면의 조회가 실패해도 빈 목록이다.',
  '/api/seller/urshorts': '숏츠는 매장 단위 — 수정 화면이 에이전시 좌석에겐 칸을 안 그린다.',
  '/api/seller/urshorts/12': '위와 같다.',
  '/api/seller/gb/12': '택배 상품 기간 한정 특가 = 가격 결정(사장님 몫). 수정 화면이 에이전시 좌석에겐 칸을 안 그린다(2026-12-13).',
  '/api/seller/gb/12/influencers': '인플루언서 전용 특가 = 가격·소개 딜 결정(사장님 몫). 위와 같다.',
  '/api/seller/gb/12/influencers/12': '위와 같다.',
  '/api/seller/gb/12/search-visibility': '상품별 외부 검색 노출 = 사장님 결정. 패널이 에이전시 좌석에겐 안 그린다(2026-12-14).',
}

function agencyScreens(): RegExp[] {
  const src = readFileSync('src/pages/agency-console/agency-stores-model.ts', 'utf8')
  const m = /const AGENCY_SCREENS = \[([^\]]+)\]/.exec(src)
  if (!m) throw new Error('AGENCY_SCREENS 를 못 찾았다 — 이 시험의 앵커를 다시 겨눌 것')
  return [...m[1].matchAll(/\/(\^[^/]*(?:\\\/[^/]*)*\$)\//g)].map((x) => new RegExp(x[1]))
}

/** 라우트 표에서 그 주소가 그리는 페이지 파일. */
function pageFilesFor(screens: RegExp[]): string[] {
  const routes = readFileSync('src/routes/seller.routes.tsx', 'utf8')
  const out: string[] = []
  for (const m of routes.matchAll(/<Route path="([^"]+)" element=\{([\s\S]*?)\} \/>/g)) {
    const sample = m[1].replace(/:[a-zA-Z]+/g, '12')
    if (!screens.some((re) => re.test(sample))) continue
    const comp = /<(Seller[A-Za-z]+Page)\b/.exec(m[2])?.[1]
    if (!comp) throw new Error(`${m[1]} 의 페이지 컴포넌트를 못 찾았다`)
    const imp = new RegExp(`const ${comp} = lazy\\(\\(\\) => import\\('@/([^']+)'\\)`).exec(routes)
    if (!imp) throw new Error(`${comp} 의 import 를 못 찾았다`)
    out.push(resolve(path.join(ROOT, imp[1]))!)
  }
  return out
}

function resolve(base: string): string | null {
  for (const ext of ['', '.tsx', '.ts', '/index.tsx', '/index.ts']) {
    const f = base + ext
    if (existsSync(f) && statSync(f).isFile()) return f
  }
  return null
}

/** 셀러 화면 파일만 따라간다(공용 UI·라이브러리는 셀러 API 를 부르지 않는다 — 부르면 그 파일을 여기 더할 것). */
const FOLLOW = /\/src\/(pages\/(Seller|seller-)|components\/seller\/)/

function sellerApiCalls(seeds: string[]): Map<string, string> {
  const seen = new Set<string>()
  const queue = [...seeds]
  const urls = new Map<string, string>()
  while (queue.length) {
    const f = queue.pop()!
    if (seen.has(f)) continue
    seen.add(f)
    const src = readFileSync(f, 'utf8')
    for (const m of src.matchAll(/(?:from\s+|import\()\s*['"]([^'"]+)['"]/g)) {
      const spec = m[1]
      const base = spec.startsWith('@/') ? path.join(ROOT, spec.slice(2)) : spec.startsWith('.') ? path.resolve(path.dirname(f), spec) : null
      const r = base && resolve(base)
      if (r && FOLLOW.test(r)) queue.push(r)
    }
    for (const m of src.matchAll(/[`'"](\/api\/seller\/[^`'"\s?]*)/g)) {
      const u = m[1].replace(/\$\{[^}]+\}/g, '12').replace(/\/$/, '')
      if (!urls.has(u)) urls.set(u, path.relative(ROOT, f))
    }
  }
  return urls
}

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
/** 좌석 검사 밖(사람 기준 경로 — 내 매장 목록·매장 등록 등)은 라우트가 스스로 범위를 정한다 → 열림으로 센다. */
const opened = (u: string) => isStoreSeatGuardSkipped(u) || METHODS.some((m) => agencyScopeDecision(m, u).allow)

describe('에이전시 화면이 부르는 셀러 API — 전부 판정돼 있다', () => {
  const screens = agencyScreens()
  const seeds = pageFilesFor(screens)
  const calls = sellerApiCalls(seeds)

  it('세 화면(이용권 목록 · 등록 · 수정)의 페이지를 다 찾았다 — 앵커가 헛돌지 않는다', () => {
    expect(screens.length).toBe(3)
    expect(seeds.map((f) => path.basename(f)).sort()).toEqual(['SellerGroupBuyPage.tsx', 'SellerMealVoucherNewPage.tsx', 'SellerProductEditPage.tsx'])
    expect(calls.size).toBeGreaterThan(20)
  })

  it('🔴 열려 있지도, 일부러 막은 목록에도 없는 호출이 0 이다', () => {
    const loose = [...calls].filter(([u]) => !opened(u) && !(u in BLOCKED_ON_PURPOSE)).map(([u, f]) => `${u}  ← ${f}`)
    expect(loose, '에이전시 좌석이 누르면 403 이 나는 칸이다 — agency-product-scope 허용목록에 열거나, 이 시험의 BLOCKED_ON_PURPOSE 에 이유와 함께 적을 것').toEqual([])
  })

  it('🩸 오늘 신고된 두 칸 — 사용 불가 날짜 · 전화 예약 스위치는 열려 있다', () => {
    expect(calls.has('/api/seller/products/12/unusable-dates')).toBe(true)
    expect(agencyScopeDecision('PUT', '/api/seller/products/12/unusable-dates')).toEqual({ allow: true, productId: 12 })
    expect(agencyScopeDecision('GET', '/api/seller/products/12/unusable-dates')).toEqual({ allow: true, productId: 12 })
    expect(agencyScopeDecision('PUT', '/api/seller/products/12/call-booking')).toEqual({ allow: true, productId: 12 })
  })

  it('일부러 막은 목록이 낡지 않는다 — 화면에서 사라졌거나 이미 열린 주소는 지운다', () => {
    for (const u of Object.keys(BLOCKED_ON_PURPOSE)) {
      expect(calls.has(u), `${u} 는 이제 화면이 안 부른다 — 목록에서 지울 것`).toBe(true)
      expect(opened(u), `${u} 는 이미 열려 있다 — 목록에서 지울 것`).toBe(false)
    }
  })

  it('막은 칸은 에이전시 좌석 화면에 안 그린다(무상 체험 · 숏츠)', () => {
    expect(readFileSync('src/pages/SellerMealVoucherNewPage.tsx', 'utf8')).toContain('!isAgencySeatToken(token) && <SeedingOfferFields')
    expect(readFileSync('src/pages/seller-product-edit/ProductShortsField.tsx', 'utf8')).toContain("if (isAgencySeatToken(localStorage.getItem('seller_token'))) return null")
  })
})

describe('🏪 폰 에이전시 탭 — 고른 맡은 매장 판이 먼저 (2026-12-07 직원 피드백 "바로 휴일도로 안 넘어가서 불편")', () => {
  const PANEL = readFileSync('src/pages/agency-console/AgencyStoresPanel.tsx', 'utf8')
  const SECTION = readFileSync('src/pages/agency-console/AgencySection.tsx', 'utf8')
  const HEAD = readCode('src/pages/user-profile/AgencyHead.tsx')

  it('내 가게 판(mineSlot)은 고른 매장 판 섹션 **뒤**, 같은 order-1 이라 DOM 순서대로 그 아래에 선다', () => {
    const plate = PANEL.indexOf('<section aria-label={picked ?')
    const mine = PANEL.indexOf('data-testid="agency-mine-slot"')
    expect(plate).toBeGreaterThan(0)
    expect(mine).toBeGreaterThan(PANEL.indexOf('</section>', plate))
    expect(PANEL).toContain('{mineSlot && <div className="order-1 min-w-0" data-testid="agency-mine-slot">')
  })

  it('에이전시 응답 전·실패에도 내 가게 판은 사라지지 않는다', () => {
    expect(SECTION).toContain('{!me && mineSlot}')
  })

  it('에이전시 이름 아래에 내 가게 수를 "매장 N곳" 으로 쓰지 않는다(맡은 매장 수와 다른 말을 했다)', () => {
    expect(HEAD).not.toMatch(/`매장 \$\{storeCount\}곳`/)
  })
})
