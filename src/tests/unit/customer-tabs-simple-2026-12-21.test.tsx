/**
 * 🧭 2026-12-21 대표 "화면 전체 더 쉽게" 1번 — 손님 아래 탭.
 *   ① 산 것을 보는 탭은 '내 이용권'(파는 목록 '교환권' 과 이름이 거의 같아 헷갈렸다).
 *   ② 교환권 머리: 딜이 없는 사람(비로그인 · 잔액 0)에게 "딜을 모아서 살 수 있어요" — React·서버 첫 화면 같은 글자.
 *   ③ 빈 내 유어샵: 판매자 준비 진행 카드(유어샵 완성까지 n단계) 없이, 안내 한 장 + '이용권 담기' 버튼 하나.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { VOUCHERS_TOP_GUEST_TEXT } from '@/shared/vouchers-top-row'

const R = (p: string) => readFileSync(resolve(__dirname, '../../', p), 'utf8')

describe('손님 아래 탭 단순화 (2026-12-21)', () => {
  it('① 산 이용권 탭 이름은 "내 이용권" — 세 곳(하단 탭·태블릿 옆 메뉴·PC 레일)이 같은 글자', () => {
    const ko = JSON.parse(R('../public/locales/ko/translation.json'))
    expect(ko.nav.myGbVouchers).toBe('내 이용권')
    expect(R('components/main/BottomNav.tsx')).toContain("'nav.myGbVouchers', { defaultValue: '내 이용권' }")
    expect(R('components/DesktopLiveSidebar.tsx')).toContain("labelDefault: '내 이용권'")
    expect(R('components/ConsumerFrameRails.tsx')).toContain("'nav.myGbVouchers', { defaultValue: '내 이용권' }")
  })

  it('② 교환권 머리 안내 — 한 상수를 React 와 서버 첫 화면이 같이 쓴다', () => {
    expect(VOUCHERS_TOP_GUEST_TEXT).toBe('딜을 모아서 살 수 있어요')
    const row = R('pages/vouchers/VouchersTopRow.tsx')
    expect(row).toContain('VOUCHERS_TOP_GUEST_TEXT')
    expect(row).toMatch(/loggedIn && balance !== 0 \?/)
    expect(R('worker/utils/vouchers-first-screen.ts')).toContain('${VOUCHERS_TOP_GUEST_TEXT}')
  })

  it('③ 빈 내 유어샵 — 진행 카드 없음, 쇼핑이 숨겨진 동안 버튼은 이용권 담기', () => {
    const src = R('pages/curator-page/EmptyUrShop.tsx')
    expect(src).not.toContain('curator.stepsLeft')
    expect(src).toContain("'/u/me/add?tab=voucher'")
    expect(src).toMatch(/SHOPPING_TAB_HIDDEN \|\| emptyType === 'voucher'/)
    expect(src).toContain('이용권을 공유하면 소개비를 받아요')
  })
})
