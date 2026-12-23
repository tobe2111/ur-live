/**
 * 📝 블로그가 지금 되는 것만 말한다 (2026-12-23 대표 "응 모두 고쳐서 배포해줘").
 *   끝난 딜 충전 · 안 주는 초대 보너스 · 꺼진 후원 · 옛 수수료를 글이 안내하고 있었다.
 * 못 보는 것: 관리자가 직접 고친 글(재시드가 안 건드린다).
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, cleanup, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { execFileSync } from 'node:child_process'
const get = vi.hoisted(() => vi.fn())
vi.mock('@/lib/api', () => ({ default: { get } }))
vi.mock('@/components/SEO', () => ({ default: () => null }))
import ExperienceCampaignsPage from '@/pages/ExperienceCampaignsPage'
import { blogSeedPosts } from '@/features/blog/api/blog-seed'
import { PROMO_BRIEF } from '@/features/blog/api/blog-ai'
import { PARTNER_FACTS } from '@/shared/partners-facts'
import { blogCta } from '@/shared/blog-page'
import { buildBlogDetailFirstScreen } from '@/worker/utils/blog-detail-first-screen'
import { buildBlogListFirstScreen } from '@/worker/utils/blog-list-first-screen'

afterEach(() => { cleanup(); get.mockReset() })
const posts = blogSeedPosts()
const one = (slug: string) => posts.find((p) => p.slug === slug)!

describe('글 내용', () => {
  it('끝난 충전을 권하지 않고, 안 주는 초대 보너스와 꺼진 후원을 말하지 않는다', () => {
    expect(posts.length).toBeGreaterThan(15)
    for (const p of posts) {
      const t = `${p.title}\n${p.summary}\n${p.content}\n${p.tags}`
      expect(t, p.slug).not.toMatch(/후원|초대 ?보너스|친구를? 초대|미리 충전|충전해\s?두|—/)
    }
    expect(one('deal-points-guide').content).toContain('구매 후기'); expect(one('deal-points-guide').content).toContain('충전 기능은 종료')
    expect(PROMO_BRIEF).toContain('구매 후기를 쓰면 적립')
  })
  it('정산 글의 숫자가 입점 안내와 같고, 계산이 맞고, 매장 대금에 원천징수를 말하지 않는다', () => {
    const c = one('business-user-settlement').content
    expect(PARTNER_FACTS.feeDirect).toBe('10%')
    expect(c).toContain('| 수수료(10%) | -10,000원 |'); expect(c).toContain('| 받는 금액 | 90,000원 |'); expect(c).toContain('매장의 판매 대금에서는 원천징수를 하지 않습니다')
    expect(one('become-business-user').content).toContain('수수료 10%')
  })
  it('가드가 끝난 기능과 옛 수수료를 막는다', () => {
    expect(execFileSync('node', ['scripts/check-blog-seed-currency.mjs', '-s']).toString()).toContain('OK')
  })
})

describe('버튼', () => {
  it('손님 글은 할인 이용권, 가게 글만 가게 등록. 서버 첫 화면도 같다', () => {
    expect(blogCta(['교환권']).href).toBe('/map'); expect(blogCta(['사업자유저']).href).toBe('/store/new')
    const srv = (slug: string) => buildBlogDetailFirstScreen(JSON.stringify({ data: one(slug) }))
    expect(srv('voucher-guide')).toContain('>할인 이용권 보기</a>'); expect(srv('business-user-settlement')).toContain('href="/store/new"')
    expect(buildBlogListFirstScreen(JSON.stringify({ success: true, data: posts }))).toContain('href="/map"')
  })
  it('빈 체험단 화면에 다음 갈 곳이 있다', async () => {
    get.mockResolvedValue({ data: { success: true, data: [], campaigns: [] } })
    const r = render(<MemoryRouter><ExperienceCampaignsPage /></MemoryRouter>); await act(async () => {})
    expect(r.getByText('할인 이용권 보기').getAttribute('href')).toBe('/map')
  })
})
