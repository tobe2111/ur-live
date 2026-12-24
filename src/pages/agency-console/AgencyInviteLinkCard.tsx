import { useCallback, useEffect, useRef, useState } from 'react'
import { confirmDialog } from '@/components/ui/confirm-dialog'
import { toast } from '@/hooks/useToast'
import { feedPayload, sendKakaoShare, shareViaKakao } from '@/lib/kakao-share'
import { agencyInviteCardCopy } from '@/shared/agency-store-invite'
import { agencyRequest, readAgencyProfile } from './agency-api'
import { copyText } from '@/lib/copy-text'
import { rowLeave } from '@/lib/row-leave'
import { parseUTCDate } from '@/utils/date'
import Fold from '@/pages/owner-kit/Fold'
import AgencyInviteTerms, { inviteBudget, inviteIntro } from './AgencyInviteTerms'

interface Invite { id: number; url: string; expiresAt?: string; useCount: number; sharePct: number; budgetPct: number; sentAt?: string | null }
interface InviteData { invites?: Invite[]; sharePct?: number; budgetPct?: number; urdealFeePct?: number }

const kstDay = (d: string) => parseUTCDate(d).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric' })
const keyOf = (fee: number, budget: number) => `${fee}/${budget}`
/** 이만큼은 남아 있어야 다시 보낸다 — 서버가 같은 조건의 링크를 다시 줄 때와 같은 기준(14일). */
const fresh = (i: Invite) => !i.expiresAt || Date.parse(`${i.expiresAt.replace(' ', 'T')}Z`) - Date.now() > 14 * 86_400_000

/**
 * 🔗 매장 영입 링크 — 사장님께 카톡으로 보내는 링크. 사장님이 열어 [맡기기] 를 누르면 바로 운영이 시작되고,
 * 아직 유어딜에 없는 사장님은 그 링크에서 매장을 등록하면 **등록과 동시에** 이 에이전시에 연결된다.
 *
 * 🤝 2026-12-25 대표 *"매장영입 수수료 퍼센트도 매번 다르게 해서 카톡 공유링크 보낼 수 있어?"* — **조건이 링크에 붙는다.**
 *   위에서 % 를 고르고 보내면 그 % 의 링크가 나간다. 먼저 보낸 링크는 제 % 그대로 살아 있다(종전엔 값이 에이전시에 하나라
 *   바꾸면 이미 보낸 링크까지 따라 바뀌었다). 사장님이 [맡기기] 한 순간의 % 가 그 매장의 수수료가 된다(2026-11-11).
 * - 공유창은 **누른 순간** 열어야 폰 브라우저가 막지 않는다 → 숫자를 멈추면 그 조건의 링크를 미리 만들어 둔다.
 *   화면의 % 와 링크의 % 가 같을 때만 버튼이 눌린다(`ready`) — 다른 조건으로 나가지 않는다.
 * - 직원은 관리자가 마지막에 보낸 조건을 보내기만 한다(서버 adminOnly).
 * - 카톡이 안 되면 기기 공유 → 복사 순으로 내려간다.
 */
export function AgencyInviteLinkCard({ canManage = true }: { canManage?: boolean } = {}) {
  const [data, setData] = useState<InviteData | null>(null)
  const [error, setError] = useState('')
  const [terms, setTerms] = useState({ fee: 0, intro: 0 })
  const [made, setMade] = useState<Record<string, Invite>>({})
  const [failed, setFailed] = useState('')
  const list = useRef<HTMLUListElement | null>(null)
  const agencyName = readAgencyProfile()?.agency.name || ''
  const budget = inviteBudget(terms.fee, terms.intro)
  const key = keyOf(terms.fee, budget)
  const sent = data?.invites ?? []

  const load = useCallback(async (first = false) => {
    if (first) setError('')
    const r = await agencyRequest<InviteData>('/store-invite')
    if (!r.ok) { if (first) setError(r.data.error || '영입 링크를 불러오지 못했어요.'); return }
    setData(r.data)
    setMade((m) => ({ ...m, ...Object.fromEntries((r.data.invites ?? []).filter(fresh).reverse().map((i) => [keyOf(i.sharePct, i.budgetPct), i])) }))
    if (!first) return
    // 직원에게는 보낼 수 있는 링크의 조건을, 관리자에게는 마지막에 보낸 조건을 시작값으로.
    const from = canManage ? r.data : r.data.invites?.[0] ?? r.data
    const fee = Number(from.sharePct) || 0
    setTerms({ fee, intro: inviteIntro(fee, Number(from.budgetPct) || 0) })
  }, [canManage])

  useEffect(() => {
    void load(true)
    // 공유창을 누른 순간 열 수 있게 SDK 를 미리 데운다(실패해도 버튼이 비동기로 다시 시도한다).
    void import('@/lib/kakao-sdk').then((m) => m.ensureKakaoSdk()).catch(() => { /* 폴백 */ })
  }, [load])

  const has = !!made[key]
  const loaded = !!data
  const make = useCallback(async () => {
    setFailed('')
    const r = await agencyRequest<{ invite: Invite }>('/store-invite', { method: 'POST', body: { pct: terms.fee, budget_pct: budget } })
    if (!r.ok) { setFailed(r.data.error || '링크를 만들지 못했어요.'); return }
    setMade((m) => ({ ...m, [keyOf(terms.fee, budget)]: r.data.invite }))
  }, [terms.fee, budget])
  // 숫자를 멈추면 그 조건의 링크를 만들어 둔다. 직원은 만들 수 없다(서버 adminOnly).
  useEffect(() => {
    if (!canManage || !loaded || has) return
    const t = setTimeout(() => { void make() }, 350)
    return () => clearTimeout(t)
  }, [canManage, loaded, has, make])

  const ready = made[key] ?? (canManage ? undefined : sent[0])

  /** 내보낸 링크만 아래 목록에 남긴다 — 숫자를 만져 보기만 한 조건은 쌓이지 않는다. */
  const markSent = (i: Invite) => { void agencyRequest('/store-invite/sent', { method: 'POST', body: { id: i.id } }).then(() => load()) }

  async function copy(i: Invite) {
    try { await copyText(i.url); toast.success('링크를 복사했어요. 사장님께 붙여 넣어 보내 주세요.'); markSent(i) }
    catch { toast.error('복사하지 못했어요. 카카오톡으로 보내 주세요.') }
  }

  async function sendKakao(i: Invite) {
    const c = agencyInviteCardCopy(agencyName, i.sharePct, i.budgetPct)
    const payload = feedPayload({ title: c.title, description: c.description, url: i.url, buttons: [{ title: c.button }] })
    if (sendKakaoShare(payload) || await shareViaKakao(payload)) { markSent(i); return }
    try {
      if (navigator.share) { await navigator.share({ title: c.title, text: c.description, url: i.url }); markSent(i); return }
    } catch (e) {
      if ((e as { name?: string })?.name === 'AbortError') return
    }
    await copy(i)
  }

  async function revoke(i: Invite) {
    if (!(await confirmDialog({ message: '이 링크를 끊을까요? 이미 맡긴 매장은 그대로예요.', danger: true }))) return
    const r = await agencyRequest('/store-invite/revoke', { method: 'POST', body: { id: i.id } })
    if (!r.ok) { toast.error(r.data.error || '끊지 못했어요.'); return }
    await rowLeave(list.current?.querySelector(`[data-invite="${i.id}"]`))
    setMade((m) => Object.fromEntries(Object.entries(m).filter(([, v]) => v.id !== i.id)))
    setData((d) => d && { ...d, invites: (d.invites ?? []).filter((x) => x.id !== i.id) })
  }

  if (error) {
    return (
      <div>
        <p className="text-[13px] text-tone-bad">{error}</p>
        <button type="button" onClick={() => { void load(true) }} className="ur-btn ur-btn-md ur-btn-primary mt-3">다시 시도</button>
      </div>
    )
  }
  if (!data) return <p className="text-[13px] text-ink-soft">링크 준비 중…</p>
  if (!canManage && !ready) return <p className="text-[13px] text-ink-soft">아직 영입 링크가 없어요. 관리자에게 만들어 달라고 해 주세요.</p>

  return (
    <div>
      <AgencyInviteTerms urdealPct={Number.isFinite(Number(data.urdealFeePct)) && data.urdealFeePct != null ? Number(data.urdealFeePct) : null}
        fee={terms.fee} intro={terms.intro} onChange={(t) => { setFailed(''); setTerms(t) }} readOnly={!canManage} />

      {failed ? (
        <div className="mt-5 flex items-center gap-3">
          <p className="min-w-0 flex-1 text-[13px] text-tone-bad">{failed}</p>
          <button type="button" onClick={() => { void make() }} className="ur-btn ur-btn-md ur-btn-primary">다시 시도</button>
        </div>
      ) : (
        <div className="mt-5 flex gap-2">
          <button type="button" disabled={!ready} onClick={() => { if (ready) void sendKakao(ready) }} data-testid="agency-invite-kakao"
            className="flex h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl bg-[#FEE500] text-[15px] font-medium text-[#3C1E1E] transition-opacity active:opacity-90 disabled:opacity-50">
            <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#3C1E1E" d="M12 3c5.5 0 10 3.58 10 8 0 4.42-4.5 8-10 8-1.15 0-2.25-.16-3.28-.45L3 21l1.45-5.72C3.55 14.2 3 12.66 3 11c0-4.42 4.5-8 9-8z" />
            </svg>
            카카오톡으로 보내기
          </button>
          <button type="button" disabled={!ready} onClick={() => { if (ready) void copy(ready) }}
            className="h-12 shrink-0 rounded-xl bg-wash px-4 text-[15px] font-medium text-ink disabled:opacity-50">링크 복사</button>
        </div>
      )}

      {canManage && sent.length > 0 && (
        <Fold title="보낸 링크" hint={`${sent.length}개`} className="mt-5 border-t border-rule" testId="agency-invite-sent">
          <ul ref={list} className="divide-y divide-rule">
            {sent.map((i) => {
              const intro = inviteIntro(i.sharePct, i.budgetPct)
              return (
                <li key={i.id} data-invite={i.id} className="flex items-center gap-1 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-medium tabular-nums text-ink">수수료 {i.sharePct}%{intro > 0 && `, 소개비 ${intro}%`}</span>
                    <span className="mt-1 block text-[13px] tabular-nums text-ink-soft">{i.sentAt && `${kstDay(i.sentAt)} 보냄, `}{i.useCount > 0 ? `맡긴 매장 ${i.useCount}곳` : '아직 안 맡김'}</span>
                  </span>
                  <button type="button" onClick={() => { void copy(i) }} className="h-11 shrink-0 px-3 text-[13px] font-medium text-brand-text">복사</button>
                  <button type="button" onClick={() => { void revoke(i) }} className="h-11 shrink-0 px-3 text-[13px] font-medium text-ink-soft">끊기</button>
                </li>
              )
            })}
          </ul>
        </Fold>
      )}
    </div>
  )
}
