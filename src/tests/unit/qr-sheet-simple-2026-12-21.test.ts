/**
 * 🪙 2026-12-21 대표 "화면 전체 더 쉽게" 3번 — QR 창.
 *   ① 매장 정보(주소·전화·길찾기)와 주의사항은 접어 둔다(내용 그대로, 한 번 누르면 펼침).
 *   ② 이용권 취소 확인 문구가 "교환권"이라 하던 것을 가른다(KT 교환권만 '교환권').
 *   환불·취소 호출·조건(canSelfCancel / canRequestRefund)은 무변경.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const R = (p: string) => readFileSync(resolve(__dirname, '../../', p), 'utf8')

describe('QR 창 단순화 (2026-12-21)', () => {
  const src = R('pages/my-vouchers/QRModal.tsx')
  it('① 매장 정보·주의사항은 moreOpen 일 때만', () => {
    const at = src.indexOf('{moreOpen && (')
    expect(at).toBeGreaterThan(0)
    expect(src.indexOf("t('wallet.qr.storeInfo'")).toBeGreaterThan(at)
    expect(src.indexOf("t('wallet.qr.cautions'")).toBeGreaterThan(at)
    expect(src).toMatch(/useState\(false\)\n/)
  })
  it('② 이용권 취소 확인은 이용권이라 말한다', () => {
    expect(src).toMatch(/const cancelMsg = voucher\.source === 'kt_alpha'[^\n]*\n\s*\? t\('voucher\.cancelConfirm'/)
    const ko = JSON.parse(R('../public/locales/ko/translation.json'))
    expect(ko.voucher.cancelConfirmPass).toContain('이 이용권 구매를 취소')
  })
  it('환불 경로·조건 무변경', () => {
    expect(src).toContain('/api/group-buy/voucher/${voucher.code}/cancel')
    expect(src).toContain("api.post('/api/returns/request'")
    expect(src).toMatch(/const canRequestRefund = !gifted && !isStay && voucher\.status === 'unused' && !canSelfCancel && !!voucher\.order_id/)
  })
})
