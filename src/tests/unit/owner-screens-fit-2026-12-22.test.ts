/**
 * 📱 사장님 화면 네 곳 (2026-12-22) — 점검 계정으로 그려 보고 찾은 것.
 * 못 보는 것: 실제 픽셀. 버튼이 화면 안에 있는지는 그려서 확인한다(여기는 그 배선만 지킨다).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const read = (p: string) => readFileSync(p, 'utf8')

describe('사장님 화면이 폰에 맞는다', () => {
  it('넓은 사진 칸은 버튼을 아래로 둔다(옆에 두면 화면 밖이다)', () => {
    expect(read('src/pages/seller-store-info/ImageField.tsx')).toContain("aspect === 'wide' ? 'flex flex-col items-start gap-2'")
  })
  it('체험단·후기 인증 시트가 제 이름을 갖는다', () => {
    const s = read('src/pages/user-profile/seller-section/ToolPageSheet.tsx')
    expect(s).toContain("{ path: '/seller/experience-campaigns', label: '체험단' }")
    expect(s).toContain("{ path: '/seller/review-verifications', label: '후기 인증' }")
  })
  it('단골이 없으면 한 번만 말한다', () => {
    const s = read('src/pages/SellerFollowersPage.tsx')
    expect(s).toContain('{data.total === 0 ? (')
    expect(s.match(/아직 단골이 없어요/g)?.length).toBeLessThanOrEqual(2)
    expect(s).toContain('analyticsQ.refetch()')
  })
  it('숙소 사진이 안 열리면 깨진 그림 대신 건물 그림', () => {
    expect(read('src/pages/SellerStaysPage.tsx')).toMatch(/s\.image_url && \([\s\S]{0,260}onError=/)
  })
})
