/**
 * 🧭 사장님·에이전시 화면을 헷갈리지 않게 (2026-12-22 대표 *"에이전시, 사장들이 헷갈리는 부분들이 많다고 하는데. 복잡한 것도 많아서"*)
 *
 * 실제 화면을 열어 보고 찾은 것: 이름이 거의 같은 메뉴 넷(가게 정보·사업자 정보·운영자 관리·가게 관리) · 매장을 늘리는 길 둘 ·
 * 늘 서 있는 '없음' 줄 · 개발 기록이 섞인 35항목 가이드 · 옛 주소로 나가는 영입 링크.
 *
 * ⚠️ 못 막는 것: 새로 생기는 어려운 말. 화면은 미리보기로 그려서 본다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { stripComments } from '../helpers/source-text'
import { OWNER_HELP } from '@/pages/seller-guide/owner-help'

const code = (p: string) => stripComments(readFileSync(p, 'utf8'))
const ko = JSON.parse(readFileSync('public/locales/ko/translation.json', 'utf8'))

describe('① 사장님 사용 방법은 짧고 쉬운 말', () => {
  it('열 개를 넘지 않고, 주소·개발 용어가 없다', () => {
    expect(OWNER_HELP.length).toBeGreaterThanOrEqual(6)
    expect(OWNER_HELP.length).toBeLessThanOrEqual(10)
    for (const h of OWNER_HELP) {
      const text = [h.q, ...h.a].join(' ')
      expect(text, h.key).not.toMatch(/\/seller\/|\/store\/|API|DB|promo|voucher|커미션|위임|—/)
      expect(h.a.join('').length, h.key).toBeLessThan(180)
    }
  })
  it('화면이 이 목록을 그린다(운영 가이드 원문을 다시 붙이지 않는다)', () => {
    const page = code('src/pages/SellerGuidePage.tsx')
    expect(page).toContain('OWNER_HELP.map')
    expect(page).not.toContain('GuideViewer')
  })
})

describe('② 메뉴 이름이 하는 일을 말한다', () => {
  it('맡기기·닫기·소개비', () => {
    expect(ko.seller.nav.operators).toBe('직원·에이전시 맡기기')
    expect(ko.seller.nav.stores).toBe('가게 추가·닫기')
    expect(ko.seller.nav.promoSpend).toBe('소개비 내역')
  })
})

describe('③ 에이전시 — 매장 늘리는 길은 하나, 없는 일은 안 보인다', () => {
  const panel = code('src/pages/agency-console/AgencyStoresPanel.tsx')
  it('할 일은 있을 때만', () => {
    expect(panel).toMatch(/\{pending\.length > 0 && <ListRow/)
    expect(panel).toMatch(/\{hasNotifs && <ListRow/)
  })
  it('시트에서 등록하면 매장 목록이 다시 읽는다', () => {
    expect(code('src/pages/agency-console/AgencyInviteSheet.tsx')).toContain('new Event(AGENCY_STORES_CHANGED)')
    expect(code('src/pages/agency-console/agency-stores-model.ts')).toContain('window.addEventListener(AGENCY_STORES_CHANGED, on)')
  })
  it('화면의 % 와 링크의 % 가 같을 때만 보내기가 눌린다(옛 조건으로 나가지 않게)', () => {
    const c = code('src/pages/agency-console/AgencyInviteLinkCard.tsx')
    expect(c).toContain('const ready = made[key] ?? (canManage ? undefined : sent[0])')
    expect(c).toMatch(/disabled=\{!ready\} onClick=\{\(\) => \{ if \(ready\) void sendKakao\(ready\) \}\}/)
  })
  it('사장님이 받는 링크는 urdeal.kr 이다', () => {
    expect(code('src/features/agency-console/api/agency-auth.routes.ts')).toMatch(/live\\\.ur-team\\\.com\$\/i\.test\(base\)\) return 'https:\/\/urdeal\.kr'/)
  })
})

describe('④ 가게가 있는 사람에게 "사장님이세요?" 를 묻지 않는다', () => {
  it('마이가 매장 유무를 넘기고, 카드가 그것을 본다', () => {
    expect(code('src/pages/UserProfilePage.tsx')).toContain('<RoleCtaGrid hasStore={sellerSeats.stores.length > 0} />')
    expect(code('src/pages/user-profile/RoleCtaGrid.tsx')).toMatch(/seller_token'\) \|\| hasStore/)
  })
})
