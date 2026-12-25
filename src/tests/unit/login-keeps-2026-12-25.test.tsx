/**
 * 🧳 로그인해도 하던 일과 소개 링크가 남는다 (2026-12-25)
 *
 * 라이브 실측: 14개 값을 넣고 카카오 착지 주소를 열었더니 14개 전부 지워졌다. 그중 소개 링크는 '들어온 시각' 만 지워져
 * 24시간 규칙이 옛 링크로 읽고 버렸다(가입하고 바로 산 손님의 소개비가 안 잡힌다). 여기서는 그 착지 함수를 실제로 돌린다.
 *   ⚠️ 못 보는 것: 카카오 서버 왕복과 카톡 앱 전환. 라이브에서 눌러 본다.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'

const post = vi.fn()
const addPin = vi.fn()
const ok = vi.fn(), bad = vi.fn()
vi.mock('@/lib/api', () => ({ default: { post: (...a: unknown[]) => post(...a), get: vi.fn(() => Promise.resolve({ data: { success: true, data: { isWishlisted: false } } })) } }))
vi.mock('@/features/curator/api/curator-api', () => ({ curatorApi: { addPin: (...a: unknown[]) => addPin(...a) } }))
vi.mock('@/hooks/useToast', () => ({ toast: { success: (m: string) => ok(m), error: (m: string) => bad(m), info: vi.fn() } }))

import { readAffiliateRef, writeAffiliateRef } from '@/utils/affiliate-ref-store'
import { saveDraft, loadDraft } from '@/pages/life/request/draft'
import { AFTER_LOGIN_KEY, loginThen } from '@/utils/after-login'
import { takeAfterLogin, runAfterLogin } from '@/utils/after-login-run'
import { draftKeys } from '@/utils/login-keep'
import { loginIntentReason, loginReason } from '@/shared/login-page'
import { loginFirstScreenBody } from '@/worker/utils/login-first-screen'
import WishlistHeart from '@/components/deal/WishlistHeart'
import WishlistButton from '@/components/WishlistButton'
import { readCode } from '../helpers/source-text'

async function land(userId: string) {
  delete (window as unknown as Record<string, unknown>).__urAuthCallbackProcessed
  const loc = window.location as unknown as { search: string; hash: string; pathname: string }
  loc.pathname = '/pass/3123'; loc.search = `?login=success&userId=${userId}&userName=t`; loc.hash = ''
  const { processAuthCallbackParams } = await import('@/utils/auth-callback-bootstrap')
  processAuthCallbackParams()
}
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); post.mockReset(); addPin.mockReset(); ok.mockReset(); bad.mockReset() })

describe('카카오 로그인 착지', () => {
  it('🔴 소개 링크로 와서 로그인해도 소개자가 그대로 읽힌다', async () => {
    writeAffiliateRef('40')
    await land('59')
    expect(readAffiliateRef()?.ref).toBe('40')
  })
  it('하던 일·유입·테마가 남고, 앞 화면의 개인 값은 지워진다', async () => {
    saveDraft('clean', { area: '20평' })
    loginThen('wish', 3123)
    for (const k of ['ur_theme_mode_v1', 'ur_acq_src_v1', 'ur_anon_id_v1', 'ur_inflow_sent_v1', 'ur_touch_v1', 'ur_fid', 'ur_creator_ic', 'user_phone', 'urq:vouchers', 'seller_token']) localStorage.setItem(k, 'v')
    sessionStorage.setItem('ur_store_ref_v1', '40'); sessionStorage.setItem('ur_life_pro_join', 'cat=clean'); sessionStorage.setItem('directPurchase', 'x')
    await land('59')
    expect(loadDraft('clean')).toEqual({ area: '20평' })
    expect(localStorage.getItem(AFTER_LOGIN_KEY)).toContain('3123')
    for (const k of ['ur_theme_mode_v1', 'ur_acq_src_v1', 'ur_anon_id_v1', 'ur_inflow_sent_v1', 'ur_touch_v1', 'ur_fid', 'ur_creator_ic']) expect(localStorage.getItem(k), k).toBe('v')
    for (const k of ['user_phone', 'urq:vouchers', 'seller_token']) expect(localStorage.getItem(k), k).toBeNull()
    expect(sessionStorage.getItem('ur_store_ref_v1')).toBe('40')
    expect(sessionStorage.getItem('ur_life_pro_join')).toBe('cat=clean')
    expect(sessionStorage.getItem('directPurchase')).toBeNull()
  })
  it('🔒 다른 계정으로 바뀌면 앞사람이 하던 일(요청서 주소)은 지운다', async () => {
    localStorage.setItem('user_id', '7')
    saveDraft('clean', { address: '부산 영도구' }); loginThen('pin', 1); localStorage.setItem('recent_searches_v1', '["병원"]')
    await land('59')
    expect(loadDraft('clean')).toEqual({})
    expect(localStorage.getItem(AFTER_LOGIN_KEY)).toBeNull()
    expect(localStorage.getItem('recent_searches_v1')).toBeNull()
  })
  it('직접 로그아웃하면 쓰다 만 요청서를 지운다. 세션 만료 정리는 안 지운다', () => {
    expect(draftKeys(['ur_life_draft_v1:clean', 'ur_after_login', 'ur_theme_mode_v1'])).toEqual(['ur_life_draft_v1:clean', 'ur_after_login'])
    const f = readCode('src/features/auth/login-flow.service.ts')
    expect(f.slice(f.indexOf('export async function logoutAll'))).toContain('for (const k of draftKeys(Object.keys(localStorage))) localStorage.removeItem(k)')
    expect(readCode('src/utils/auth.ts')).not.toContain('draftKeys')
  })
})

describe('로그인 전에 누른 하트', () => {
  const Where = () => { const l = useLocation(); return <i data-testid="at">{l.pathname + l.search}</i> }
  it('카드 하트·상세 하트 둘 다 하려던 일을 적고 이유가 있는 로그인으로 간다', () => {
    for (const heart of [<WishlistHeart key="a" productId={3123} />, <WishlistButton key="b" productId={3123} userId={null} />]) {
      localStorage.clear()
      const { unmount } = render(<MemoryRouter>{heart}<Where /></MemoryRouter>)
      fireEvent.click(screen.getByRole('button'))
      expect(screen.getByTestId('at').textContent).toMatch(/^\/login\?.*intent=wish/)
      expect(takeAfterLogin()).toEqual({ do: 'wish', id: 3123 })
      expect(bad).not.toHaveBeenCalled()
      unmount()
    }
  })
  it('로그인하면 찜하고 상세 하트가 채워진다. 이미 찜했으면 끄지 않는다', async () => {
    render(<MemoryRouter><WishlistButton productId={3123} userId={59} /></MemoryRouter>)
    loginThen('wish', 3123); post.mockResolvedValue({ data: { success: true } })
    await act(async () => { await runAfterLogin() })
    expect(post).toHaveBeenCalledWith('/api/wishlists', { productId: 3123 })
    expect(ok).toHaveBeenCalledWith('찜했어요')
    expect(screen.getByRole('button').querySelector('.text-red-500[fill="currentColor"]')).not.toBeNull()
    await act(async () => { await runAfterLogin() })
    expect(post, '한 번만 한다').toHaveBeenCalledTimes(1)
    loginThen('wish', 3123); post.mockRejectedValue({ response: { status: 409 } })
    await act(async () => { await runAfterLogin() })
    expect(bad).not.toHaveBeenCalled()
  })
  it('담기도 마저 하고, 30분이 지난 것은 하지 않는다', async () => {
    loginThen('pin', 2919); addPin.mockResolvedValue({ success: true })
    await runAfterLogin()
    expect(addPin).toHaveBeenCalledWith(2919)
    loginThen('wish', 1)
    expect(takeAfterLogin(Date.now() + 31 * 60 * 1000)).toBeNull()
  })
  it('App 이 로그인 뒤 부르고, 로그인 화면(서버·앱)이 같은 이유를 말한다', () => {
    expect(readCode('src/App.tsx')).toMatch(/getItem\('ur_after_login'\) && localStorage\.getItem\('user_id'\)\) void import\('@\/utils\/after-login-run'\)/)
    expect(loginFirstScreenBody('/pass/3123', 'wish')).toContain(loginIntentReason('wish')!)
    expect(loginFirstScreenBody('/pass/3123')).toContain(loginReason('/pass/3123')!)
    expect(readCode('src/pages/LoginPage.tsx')).toContain("loginIntentReason(searchParams.get('intent')) || loginReason(")
    expect(readCode('src/worker/index.ts')).toContain("url.searchParams.get('returnUrl'), url.searchParams.get('intent'))")
  })
})
