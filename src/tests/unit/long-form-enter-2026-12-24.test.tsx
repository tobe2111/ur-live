// @vitest-environment jsdom
/**
 * ⌨️ 긴 등록 화면에서 키보드 '이동·완료'가 등록 버튼이 되지 않는다 (2026-12-24 라이브: 수량 칸에서 누르면 이용권이 바로 등록)
 * 못 막는 것: 새로 생기는 긴 폼 — 아래 목록에 더해야 한다.
 */
import { describe, it, expect } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import { noEnterSubmit } from '@/lib/no-enter-submit'
import { readCode } from '../helpers/source-text'

const LONG_FORMS = [
  'src/pages/SellerMealVoucherNewPage.tsx', 'src/pages/SellerProductEditPage.tsx', 'src/pages/SellerProductNewPage.tsx',
  'src/pages/seller-business-info/BusinessInfoForm.tsx', 'src/pages/seller-business-info/BankInfoSection.tsx',
  'src/pages/agency-console/AgencyInfoPanel.tsx', 'src/pages/GiftClaimPage.tsx',
]

describe('긴 폼의 Enter', () => {
  it('입력칸에서는 막고, 여러 줄 칸과 버튼에서는 그대로 둔다', () => {
    const { container } = render(<form onKeyDown={noEnterSubmit}><input type="number" /><textarea /><button type="submit">등록</button><input type="submit" /></form>)
    // fireEvent 는 기본 동작이 막히면 false 를 돌려준다
    const enter = (sel: string) => fireEvent.keyDown(container.querySelector(sel)!, { key: 'Enter' })
    expect(enter('input[type=number]')).toBe(false)
    expect(enter('textarea')).toBe(true)
    expect(enter('button')).toBe(true)
    expect(enter('input[type=submit]')).toBe(true)
    expect(fireEvent.keyDown(container.querySelector('input[type=number]')!, { key: '1' })).toBe(true)
  })

  it.each(LONG_FORMS)('🔴 %s 의 폼에 걸려 있다', (f) => {
    expect(readCode(f)).toMatch(/<form [^>]*onKeyDown=\{noEnterSubmit\}/)
  })
})
