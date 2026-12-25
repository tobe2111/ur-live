/**
 * 🔗 사장님 문자 링크 → 한 번 눌러 그 매장의 그 화면 (2026-10-10 대표 "카카오톡으로 이용권 관리" 1번)
 *
 *  ① 링크 규칙 — 매장 번호·화면 이름뿐(비밀 0) · 모르는 화면은 홈 · 이상한 번호는 매장 미지정
 *  ② 화면 — 좌석에 앉으면 목적 화면으로, 실패하면 막다른 길 대신 마이로
 *  ③ 배선 — 판매·첫 판매·사용 문자와 운영자 알림이 이 링크를 쓴다 · 로그인 필요 라우트 · 크롤 차단
 * ⚠️ 못 보는 것: 실제 카카오 로그인 왕복 · 좌석 발급의 권한 판정(그건 seller-stores 시험이 본다).
 */
import { stripComments } from '../helpers/source-text'
import { OWNER_SHEET_COPY } from '@/components/deal/OwnerManageSheet'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { storeGoUrl, storeGoPath, parseStoreGo, STORE_GO_TARGETS } from '@/shared/store-deep-link'

const enter = vi.fn()
vi.mock('@/utils/enter-store', () => ({ enterStoreSeat: (id: number) => enter(id) }))
vi.mock('@/components/SEO', () => ({ default: () => null }))
vi.mock('@/components/brand/BrandLoader', () => ({ default: () => <div>loading</div> }))

describe('① 링크 규칙', () => {
  it('매장 번호와 화면 이름만 담는다', () => {
    const u = new URL(storeGoUrl(26, 'scan'))
    expect(u.origin + u.pathname).toBe('https://urdeal.kr/store/go')
    expect([...u.searchParams.keys()].sort()).toEqual(['s', 'to'])
    expect(storeGoPath(26, 'orders')).toBe('/store/go?s=26&to=orders')
  })
  it('해석 — 모르는 화면은 홈, 이상한 번호는 null', () => {
    expect(parseStoreGo('?s=26&to=scan')).toEqual({ sellerId: 26, path: STORE_GO_TARGETS.scan })
    expect(parseStoreGo('?s=26&to=https://evil.example')).toEqual({ sellerId: 26, path: '/seller' })
    expect(parseStoreGo('?s=-1&to=docs').sellerId).toBeNull()
    expect(storeGoUrl('x', 'home')).toBe('https://urdeal.kr/store/go?to=home')
  })
  // 2026-10-12 — 사용처리는 대시보드 밖 매장 계산대(`/store/scan`)다. 셀러 화면 또는 그 계산대만 허용.
  it('목적지는 전부 셀러 화면 또는 매장 계산대다(외부·소비자 화면으로 새지 않는다)', () => {
    for (const p of Object.values(STORE_GO_TARGETS)) expect(p).toMatch(/^\/(seller(\/|$)|store\/(scan|seeding)$)/) // 🎁 2026-10-31 /store/seeding — 매장 요청함(계산대처럼 대시보드 밖 매장 화면)
    expect(STORE_GO_TARGETS.scan).toBe('/store/scan')
  })
})

describe('② 화면', () => {
  beforeEach(() => enter.mockReset())
  const mount = async (q: string) => {
    const { default: StoreGoPage } = await import('@/pages/StoreGoPage')
    render(
      <MemoryRouter initialEntries={[`/store/go${q}`]}>
        <Routes>
          <Route path="/store/go" element={<StoreGoPage />} />
          <Route path="/store/scan" element={<div>SCAN</div>} />
          <Route path="/user/profile" element={<div>MY</div>} />
        </Routes>
      </MemoryRouter>,
    )
  }
  it('좌석에 앉으면 목적 화면으로', async () => {
    enter.mockResolvedValue(true)
    await mount('?s=26&to=scan')
    await waitFor(() => expect(screen.getByText('SCAN')).toBeTruthy())
    expect(enter).toHaveBeenCalledWith(26)
  })
  it('실패하면 이유를 단정하지 않고 마이로 가는 길을 준다', async () => {
    enter.mockResolvedValue(false)
    await mount('?s=26&to=scan')
    await waitFor(() => expect(screen.getByText('이 매장을 열 수 없어요')).toBeTruthy())
    expect(screen.queryByText('SCAN')).toBeNull()
  })
  it('매장 번호가 없으면 마이로', async () => {
    await mount('?to=scan')
    await waitFor(() => expect(screen.getByText('MY')).toBeTruthy())
    expect(enter).not.toHaveBeenCalled()
  })
})

describe('③ 배선', () => {
  const read = (p: string) => readFileSync(p, 'utf8')
  // 🔘 2026-10-12: 링크가 본문 주소 → 알림톡 버튼(lib/alimtalk-buttons)으로 옮겨갔다. 버튼 링크는 매장 번호로 만들므로
  //   지키려던 것("그 매장의 그 화면으로 바로")은 이제 **매장 번호를 넘기는가**다 — 빠지면 버튼을 못 만들어 발송이 멈춘다.
  it('판매·첫 판매 알림이 매장 번호를 넘긴다(버튼 링크)', () => {
    const s = read('src/features/group-buy/api/seller-sale-notify.ts')
    expect(s.match(/sellerId: sale\.sellerId,/g)?.length).toBe(2)
  })
  // 🩸 2026-12-25 라이브: "사용 내역" 을 누른 사장님이 기프티콘 발송 이력(늘 0건)을 봤다. 이름이 비슷한 두 화면이다.
  it('판매·사용 내역은 이용권 주문 화면을 연다 — 기프티콘 발송 이력이 아니다', () => {
    expect(parseStoreGo('?s=26&to=orders').path).toBe('/seller/orders')
    expect(OWNER_SHEET_COPY.pass.salesPath(1)).toBe('/seller/orders')
    for (const f of ['src/features/group-buy/api/helpers.ts', 'src/shared/store-deep-link.ts']) expect(stripComments(read(f)), f).not.toContain('/seller/voucher-orders')
  })
  it('셀프 사용 문자가 링크를 쓴다', () => {
    expect(read('src/features/group-buy/api/group-buy-voucher.routes.ts')).toMatch(/ordersUrl: storeGoUrl\(merchantId, 'orders'\)/)
  })
  it('운영자 승인·반려 알림이 셀러 토큰 없이도 열리는 링크를 쓴다', () => {
    expect(read('src/features/admin/api/admin-sellers/notify-store-operators.ts')).toMatch(/storeGoPath\(sellerId, 'vouchers'\)/)
    expect(read('src/features/admin/api/admin-sellers/seller-decision-notify.ts')).toMatch(/storeGoPath\(sellerId, 'docs'\)/)
  })
  it('로그인 필요 라우트 + 크롤 차단', () => {
    expect(read('src/App.tsx')).toMatch(/path="\/store\/go" element=\{<ProtectedRoute requireUser>/)
    expect(read('public/robots.txt')).toMatch(/^Disallow: \/store\/go$/m)
  })
  it('문자 시각은 한국시간이다(워커는 UTC)', () => {
    const h = read('src/features/group-buy/api/helpers.ts')
    expect(h.match(/toLocaleTimeString\('ko-KR', \{[^}]*\}\)/g)?.every(m => m.includes("timeZone: 'Asia/Seoul'"))).toBe(true)
  })
})
