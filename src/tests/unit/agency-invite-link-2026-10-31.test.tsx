/**
 * 🔗 **매장 영입 링크** — 2026-10-31 대표
 *   *"매장 영입 링크 만들기 이렇게 버튼 필요하지 않을까? 카카오톡으로 보면 예쁘게 보이게끔 하거나. 매장이 있어도 계속 초대가 필요해"*
 *   *"그 링크로 들어와서 가입하면 바로 에이전시와 매장이 연동되게 하면 되잖아."*
 *
 * 지키는 것:
 *   ① 영입 버튼은 맡은 매장 수와 무관하게 판 **위**에 늘 선다(관리자만) — 종전엔 매장이 생기면 줄 맨 끝으로 숨었다
 *   ② 관리자 판정을 응답 전에 캐시된 역할로 그린다 — 버튼이 늦게 끼어들어 아래를 밀지 않게
 *   ③ 영입 시트는 살아 있는 링크가 없으면 열자마자 만들고, [카카오톡으로 보내기] 가 에이전시 이름이 든 카드를 보낸다
 *   ④ 주소를 붙여 넣는 길(카톡 스크래퍼)도 홈 카드가 아니라 초대 카드 + **noindex** 를 받는다
 *   ⑤ 매장이 없는 사장님은 링크에서 바로 등록 화면으로 가고, 등록이 끝나는 순간 그 링크로 맡겨진다
 *
 * ⚠️ 이 시험이 못 보는 것: 카카오가 실제로 그리는 카드(렌더 주체가 카카오다) · 폰 브라우저가 공유창을 막는지 ·
 *   라이브 워커의 HTMLRewriter 배선(유닛 밖 — 배포 후 `curl -A kakaotalk-scrap` 로 판정).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react'
import { stripComments } from '../helpers/source-text'
import {
  AGENCY_INVITE_QUERY, agencyInviteCardCopy, agencyInviteSurfaceSeo, isAgencyInviteToken,
} from '@/shared/agency-store-invite'
import { resolveConsumerSurfaceSeo } from '@/shared/seo/consumer-surfaces'
import '@/worker/utils/surface-list-jsonld' // 워커가 동적 표면을 등록하는 자리 — 등록 배선까지 본다

const TOKEN = 'a'.repeat(64)
const code = (p: string) => stripComments(readFileSync(p, 'utf-8'))

const agencyRequest = vi.fn()
const sendKakaoShare = vi.fn()
const shareViaKakao = vi.fn()
vi.mock('@/pages/agency-console/agency-api', () => ({
  agencyRequest: (...a: unknown[]) => agencyRequest(...a),
  readAgencyProfile: () => ({ staff: { role: 'admin' }, agency: { name: '동네매장' } }),
}))
vi.mock('@/lib/kakao-share', async (orig) => {
  const real = await orig<typeof import('@/lib/kakao-share')>()
  return { ...real, sendKakaoShare: (p: unknown) => sendKakaoShare(p), shareViaKakao: (p: unknown) => shareViaKakao(p) }
})
vi.mock('@/lib/kakao-sdk', () => ({ ensureKakaoSdk: () => Promise.resolve() }))

describe('④ 카톡 스크래퍼 길 — 초대 카드 + noindex (종전: 유어딜 홈 카드 · index, follow)', () => {
  it('토큰 모양의 초대 주소에만 답한다', () => {
    expect(agencyInviteSurfaceSeo(`/store/agency/${TOKEN}`)).toMatchObject({ noindex: true })
    expect(agencyInviteSurfaceSeo('/store/agency/abc')).toBeNull()
    expect(agencyInviteSurfaceSeo('/store/new')).toBeNull()
    expect(isAgencyInviteToken(TOKEN)).toBe(true)
    expect(isAgencyInviteToken(`${TOKEN}x`)).toBe(false)
  })
  it('워커 리졸버가 그 주소에 초대 카드와 noindex 를 낸다(등록 배선)', () => {
    const r = resolveConsumerSurfaceSeo(`/store/agency/${TOKEN}`, '', 'https://urdeal.kr')
    expect(r, '등록이 빠지면 null — 홈 카드로 돌아간다').not.toBeNull()
    expect(r!.noindex).toBe(true)
    expect(r!.title).toContain('매장 운영을 맡겠다고 해요')
    expect(r!.canonical).toBe(`https://urdeal.kr/store/agency/${TOKEN}`)
  })
  it('다른 표면에는 noindex 가 새지 않는다', () => {
    expect(resolveConsumerSurfaceSeo('/faq', '', 'https://urdeal.kr')?.noindex).toBeFalsy()
  })
  it('카드 글은 이름이 있으면 넣고, 없으면 이름 없이 같은 말을 한다', () => {
    expect(agencyInviteCardCopy('동네매장').title).toBe('동네매장 에이전시가 매장 운영을 맡겠다고 해요')
    expect(agencyInviteCardCopy(null).title).toBe('에이전시가 매장 운영을 맡겠다고 해요')
    expect(agencyInviteCardCopy(undefined).title).not.toMatch(/undefined|null/)
  })
})

describe('③ 영입 시트 — 열자마자 링크 · 카카오톡 카드', () => {
  beforeEach(() => { agencyRequest.mockReset(); sendKakaoShare.mockReset(); shareViaKakao.mockReset() })
  afterEach(() => cleanup())

  const link = (id: number, sharePct: number, budgetPct: number, over = {}) => ({ id, url: `https://urdeal.kr/store/agency/${TOKEN.slice(1)}${id}`, useCount: 0, sharePct, budgetPct, sentAt: '2026-12-20 01:00:00', ...over })
  /** 서버 흉내 — 같은 조건이면 있던 링크, 아니면 새 링크. */
  function server(invites: ReturnType<typeof link>[], last = { sharePct: 0, budgetPct: 0 }) {
    let id = 100
    agencyRequest.mockImplementation((path: string, opts?: { method?: string; body?: { pct: number; budget_pct: number } }) => {
      if (opts?.method !== 'POST') return Promise.resolve({ ok: true, status: 200, data: { invites, urdealFeePct: 5, ...last } })
      if (path === '/store-invite') return Promise.resolve({ ok: true, status: 200, data: { invite: link(id++, opts.body!.pct, opts.body!.budget_pct) } })
      return Promise.resolve({ ok: true, status: 200, data: {} })
    })
  }
  const made = () => agencyRequest.mock.calls.filter((c) => c[0] === '/store-invite' && c[1]?.method === 'POST').map((c) => c[1].body)
  const draw = async (props = {}) => {
    const { AgencyInviteLinkCard } = await import('@/pages/agency-console/AgencyInviteLinkCard')
    return render(<AgencyInviteLinkCard {...props} />)
  }
  const kakao = async () => { await waitFor(() => expect((screen.getByTestId('agency-invite-kakao') as HTMLButtonElement).disabled).toBe(false)); fireEvent.click(screen.getByTestId('agency-invite-kakao')) }
  const sentUrl = (n: number) => (sendKakaoShare.mock.calls[n][0] as { content: { link: { webUrl: string } } }).content.link.webUrl

  it('보낼 링크가 없으면 열자마자 만든다(사람이 누를 버튼은 보내기 하나)', async () => {
    server([]); await draw()
    await waitFor(() => expect(made()).toEqual([{ pct: 0, budget_pct: 0 }]))
  })

  it('마지막에 보낸 조건의 링크가 살아 있으면 새로 만들지 않는다', async () => {
    server([link(1, 5, 15, { useCount: 3 })], { sharePct: 5, budgetPct: 15 }); await draw()
    await screen.findByText(/맡긴 매장 3곳/)
    await new Promise((r) => setTimeout(r, 450))
    expect(made()).toEqual([])
  })

  it('🤝 % 를 바꾸면 그 % 의 새 링크가 나가고, 먼저 보낸 링크는 건드리지 않는다', async () => {
    server([link(1, 5, 15)], { sharePct: 5, budgetPct: 15 }); sendKakaoShare.mockReturnValue(true)
    await draw(); await screen.findByTestId('agency-invite-terms')
    await kakao()
    fireEvent.click(screen.getByLabelText('우리 수수료 1% 올리기')); fireEvent.click(screen.getByLabelText('우리 수수료 1% 올리기'))
    expect((screen.getByTestId('agency-invite-kakao') as HTMLButtonElement).disabled, '바꾼 순간 옛 % 링크가 나갈 수 있다').toBe(true)
    await kakao()
    expect(made(), '숫자를 누를 때마다 링크가 쌓인다').toEqual([{ pct: 7, budget_pct: 17 }]) // 소개비 10 은 그대로
    expect(sentUrl(0)).toMatch(/1$/); expect(sentUrl(1)).toMatch(/100$/)
    expect((sendKakaoShare.mock.calls[1][0] as { content: { description: string } }).content.description).toContain('수수료 판매액의 7% · 인플루언서 소개비 최대 10%')
    expect(agencyRequest.mock.calls.some((c) => String(c[0]).includes('revoke'))).toBe(false)
  })

  it('합이 90% 를 넘지 않게 멈춘다 · 소개비를 비우면 상한도 0(걸 때마다 승인)', async () => {
    server([], { sharePct: 5, budgetPct: 15 }); await draw()
    fireEvent.change(await screen.findByLabelText('우리 수수료'), { target: { value: '99' } })
    expect((screen.getByLabelText('우리 수수료') as HTMLInputElement).value).toBe('80')
    fireEvent.change(screen.getByLabelText('인플루언서 소개비'), { target: { value: '' } })
    await waitFor(() => expect(made().at(-1)).toEqual({ pct: 80, budget_pct: 0 }))
  })

  it('직원은 관리자가 마지막에 보낸 링크를 보내기만 한다 — % 를 바꾸거나 만들거나 끊지 않는다', async () => {
    server([link(1, 5, 15)], { sharePct: 9, budgetPct: 9 }); sendKakaoShare.mockReturnValue(true)
    await draw({ canManage: false }); await screen.findByTestId('agency-invite-terms')
    expect(screen.queryByLabelText('우리 수수료')).toBeNull()
    expect(screen.getByTestId('agency-invite-terms').textContent, '화면의 % 가 링크의 % 와 다르다').toContain('5%')
    expect(screen.queryByText('끊기')).toBeNull()
    await kakao(); expect(sentUrl(0)).toMatch(/1$/); expect(made()).toEqual([])
  })

  it('[카카오톡으로 보내기] 가 에이전시 이름 · 링크 · [매장 맡기기] 버튼이 든 카드를 보내고, 보낸 것으로 적는다', async () => {
    server([link(1, 0, 0)]); sendKakaoShare.mockReturnValue(true)
    await draw(); await screen.findByTestId('agency-invite-terms'); await kakao()
    const p = sendKakaoShare.mock.calls[0][0] as { content: { title: string }; buttons: Array<{ title: string }> }
    expect(p.content.title).toBe('동네매장 에이전시가 매장 운영을 맡겠다고 해요')
    expect(p.buttons[0].title).toBe('매장 맡기기')
    await waitFor(() => expect(agencyRequest).toHaveBeenCalledWith('/store-invite/sent', { method: 'POST', body: { id: 1 } }))
  })
})

describe('①② 마이 에이전시 구역 — 영입 버튼은 늘 판 위에', () => {
  const panel = code('src/pages/agency-console/AgencyStoresPanel.tsx')
  // 🧑‍🤝‍🧑 2026-10-31 대표 *"모두 진행해줘"* — 직원도 영입 링크를 보낸다(만들기·끊기만 관리자). 조건 없이 늘 선다.
  // 🔁 2026-11-02 재조준 — 대표 확정 버튼 ①: 영입 입구는 **마이 머리** 하나다(구역 안 큰 카드·빈 칸 버튼은 걷었다).
  //   매장 수와 무관하게 늘 서야 한다는 불변식은 그대로 — 머리는 매장 분기 밖이다.
  it('버튼이 마이 머리(폰·PC·에이전시 전용 마이)에 서고, 구역 안에는 두 번째 입구가 없다', () => {
    // 🔁 2026-11-03 재조준(안 1 다듬기) — 폰 '에이전시' 탭이면 버튼은 에이전시 머리(`AgencyHead`) 오른쪽에 선다.
    //   탭이 없을 때(에이전시 로그인 전)는 종전 자리(알림 종 앞)를 지킨다 — 로그인이 늦게 이어져도 문이 있다.
    expect(code('src/pages/UserProfilePage.tsx')).toMatch(/\{!tabbed && <AgencyInviteDoor \/>\}\s*\{!tabbed && <button onClick=\{bell\.open\}/)
    expect(code('src/pages/user-profile/AgencyHead.tsx')).toContain('<AgencyInviteButton />')
    expect(code('src/pages/UserProfilePage.tsx')).toContain('{tabbed && !showMe && <AgencyHeadDoor storeCount={sellerSeats.stores.length} />}')
    expect(code('src/pages/user-profile/AccountPcBand.tsx')).toContain('<AgencyInviteDoor />')
    expect(code('src/pages/agency-console/AgencyMyPage.tsx')).toContain('<AgencyInviteButton className="ml-auto" />')
    expect(panel, '구역 안에 영입 입구가 다시 생겼다').not.toMatch(/setSheet\('invite'\)|agency-invite-entry/)
  })
  it('영입 시트가 매장을 늘리는 한 곳이다 — 링크가 기본, 대신 등록은 관리자만 (2026-12-22)', () => {
    const inv = code('src/pages/agency-console/AgencyInviteSheet.tsx')
    expect(inv).toContain('<AgencyInviteLinkCard canManage={canManage} />')
    expect(inv).toContain('<AgencyRegisterStoreCard startOpen')
    expect(inv.indexOf('<AgencyInviteLinkCard')).toBeLessThan(inv.indexOf('agency-register-by-hand'))
    expect(inv).toMatch(/\{canManage && \(\s*<button type="button" onClick=\{\(\) => setByHand\(true\)\}/)
  })
  it('관리자 여부를 응답 전에 캐시된 역할로 그린다(버튼이 늦게 끼어들어 아래를 밀지 않게)', () => {
    const model = code('src/pages/agency-console/agency-stores-model.ts')
    expect(model).toMatch(/useState\(\(\) => readAgencyProfile\(\)\?\.staff\.role === 'admin'\)/)
  })
})

describe('⑤ 링크로 들어와 가입하면 바로 연결된다', () => {
  it('매장이 없는 사장님은 링크에서 토큰을 실은 등록 화면으로 간다', () => {
    const page = code('src/pages/StoreAgencyInvitePage.tsx')
    expect(page).toMatch(/`\/store\/new\?\$\{AGENCY_INVITE_QUERY\}=\$\{encodeURIComponent\(token\)\}`/)
    expect(page, '종전 문구 — 링크를 다시 찾게 만든다').not.toContain('이 링크를 다시 열어 주세요')
    expect(AGENCY_INVITE_QUERY).toBe('agency_invite')
  })
  it('등록 화면은 토큰을 검증하고, 등록이 끝나면 같은 맡기기 API 를 부른다(중개 등록은 빠진다)', () => {
    const page = code('src/pages/StoreClaimPage.tsx')
    expect(page).toMatch(/isAgencyInviteToken\(v\) \? v : null/)
    // 2026-11-11 — 같은 맡기기 API 에 사장님이 본 에이전시 몫 % 를 함께 보낸다(agency-invite-share-auto 시험).
    expect(page).toContain("api.post('/api/store-agency-invite/accept', { token: inviteToken, seller_id: sellerId, share_pct: inviteShare, budget_pct: inviteBudget })")
    // 🔁 2026-11-03 재조준: 등록 흐름이 4화면(`store-new/*`)이 되며 완료 처리가 `onRegistered` 로 옮겼다 — 순서 불변식 그대로.
    const handoff = page.indexOf('if (ownerClaimCode) { setHandoff(ownerClaimCode); return }')
    const entrust = page.indexOf('await entrustToInviter(sellerId)')
    expect(handoff).toBeGreaterThan(0)
    expect(entrust, '중개 등록(주인 아님)보다 먼저 맡기면 NOT_OWNER 로 실패한다').toBeGreaterThan(handoff)
    // 🎯 2026-10-31 재조준: 착륙 줄이 `takePartnerReturn() ?? MY_PATH` 가 됐다(제휴 위젯 되돌아오기) — 순서 불변식 그대로.
    const land = page.indexOf('const back = takePartnerReturn()', handoff)
    expect(land).toBeGreaterThan(0)
    expect(entrust).toBeLessThan(land)
  })
})
