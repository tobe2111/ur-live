/**
 * 🧭 계산용 소개비 칸이 "진짜 거는 곳" 을 알려준다 + 에이전시 판의 이름 (2026-12-14 대표 *"응 둘 다 고쳐줘"*)
 *   에이전시가 이용권 고치기의 소개비 칸("계산용이라 저장되지 않아요")만 보고 소개비 거는 기능이 없다고 읽었다.
 *   실제 거는 곳(에이전시 판 → 판매 내역 시트 맨 아래 '인플루언서 소개비')은 이름이 '판매 내역 · 통계' 라 안 보였다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dealWhereNote } from '@/pages/seller-meal-voucher/NetProceedsCard'

const read = (p: string) => readFileSync(p, 'utf8')

describe('소개비 거는 곳 안내', () => {
  it('에이전시 콘솔 안에서는 에이전시 판의 자리를 가리킨다', () => {
    expect(dealWhereNote('/agency')).toContain("'판매 내역 · 소개비'")
    expect(dealWhereNote('/agency/stores')).toContain('인플루언서 소개비')
  })
  it('사장님 대시보드·마이에서는 사장님 메뉴를 가리킨다', () => {
    expect(dealWhereNote('/seller/products/12/edit')).toContain("'인플 협업'")
    expect(dealWhereNote('/user/profile')).not.toContain('에이전시')
  })
  it('계산기 카드가 그 안내를 실제로 그린다', () => {
    expect(read('src/pages/seller-meal-voucher/NetProceedsCard.tsx')).toMatch(/data-testid="margin-deal-where">\s*\{dealWhereNote\(\)\}/)
  })
  it('에이전시 판의 줄 이름과 시트 제목이 소개비를 말한다', () => {
    expect(read('src/pages/agency-console/AgencyStorePlate.tsx')).toContain('>판매 내역 · 소개비</span>')
    expect(read('src/pages/agency-console/AgencySalesSheet.tsx')).toContain('판매 내역 · 소개비`')
    expect(read('src/pages/agency-console/AgencySalesSheet.tsx')).toMatch(/<AgencyDealsSection sellerId=\{sellerId\} \/>/)
  })
  it('사장님 메뉴 이름이 바뀌면 이 안내도 같이 바꿔야 한다', () => {
    const ko = JSON.parse(read('public/locales/ko/translation.json'))
    expect(ko.seller.nav.influencerDeals).toBe('인플 협업')
  })
})
