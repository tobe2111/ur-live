/**
 * 🗑️ 2026-12-16 — 구글플레이 데이터 보안 '계정 삭제 URL'(https://urdeal.kr/account-deletion) 계약.
 *   ① 로그인 없이 열린다(ProtectedRoute 로 감싸지 않음) ② 앱 이름 ③ 삭제 단계 ④ 보관 데이터·기간.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(__dirname, '../../..')
const page = readFileSync(resolve(root, 'src/pages/AccountDeletionInfoPage.tsx'), 'utf8')
const app = readFileSync(resolve(root, 'src/App.tsx'), 'utf8')

describe('계정 삭제 공개 안내 페이지', () => {
  it('/account-deletion 라우트가 로그인 보호 없이 등록된다', () => {
    expect(app).toContain('<Route path="/account-deletion" element={<AccountDeletionInfoPage />} />')
  })
  it('앱 이름과 삭제 단계를 보여 준다', () => {
    expect(page).toContain('유어딜 계정 삭제 안내')
    expect(page).toContain('회원 탈퇴')
    expect(page).toContain('ACCOUNT_DELETION_CONTACT')
  })
  it('보관되는 데이터와 기간을 밝힌다', () => {
    expect(page).toContain('5년')
    expect(page).toContain('3년')
    expect(page).toContain('6개월')
  })
})
