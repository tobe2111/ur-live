/**
 * 🔗 에이전시 매장 초대 링크 — 사장님이 카톡으로 받은 링크를 여는 화면 (`/store/agency/:token`, 2026-10-11)
 *
 * 대표 *"응 링크 방식도 넣어줘"* — 에이전시가 매장을 찾아가 "저희가 맡겠습니다" 하고 링크를 보내면,
 * 사장님은 카카오로 로그인(라우트가 요구) → 내 매장 고르기 → [맡기기] 한 번. 요청·수락 단계 없이 바로 운영 시작.
 *
 * 무엇을 넘기는지 **화면이 먼저 말한다**: 에이전시가 하는 일 · 사장님이 하는 일 · 내는 돈. 안 보고 누르면
 * 나중에 "누가 내 매장을 만지냐" 가 된다. 🧩 2026-12-25 — 네 문단 설명을 두 칸과 숫자 표로 바꿨다(`link-landing/InviteTerms`).
 *
 * 🧩 2026-10-31 대표 *"그 링크로 들어와서 가입하면 바로 에이전시와 매장이 연동되게 하면 되잖아."* — 아직 매장이 없는
 *   사장님에게 종전엔 *"매장을 먼저 등록한 뒤 이 링크를 다시 열어 주세요"* 라고 했다(사장님이 링크를 다시 찾아야 했다).
 *   이제 등록 화면에 토큰을 실어 보내고(`/store/new?agency_invite=`), 등록이 끝나는 순간 그 화면이 맡기기까지 한다.
 */
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import SEO from '@/components/SEO'
import { rememberPartner, forgetPartner } from '@/utils/partner-return'
import api from '@/lib/api'
import BrandLoader from '@/components/brand/BrandLoader'
import { StoreIcon } from '@/components/icons/urdeal-icons'
import { AGENCY_INVITE_QUERY, agencyLabel } from '@/shared/agency-store-invite'
import { storeGoPath } from '@/shared/store-deep-link'
import { togglePick, entrustableIds } from './store-agency-invite/pick'
import AgencyAvatar from '@/pages/agency-console/AgencyAvatar'
import LinkLanding, { LandingButton, LandingNotice, LandingPair } from './link-landing/LinkLanding'
import { InviteCost, InviteRoles } from './link-landing/InviteTerms'

interface OwnedStore { seller_id: number; name: string; status: string | null }

export default function StoreAgencyInvitePage() {
  const { token = '', agencyId = '' } = useParams()
  // 🤝 2026-10-31 제휴사 입점 위젯의 목적지(`/store/partner/:agencyId`) — 초대 링크와 같은 화면, 다른 점은 둘:
  //   ① 공개 주소라 **요청**(에이전시 수락 대기)만 보낸다 ② 매장이 없으면 등록 후 이 화면으로 돌아온다.
  const partnerId = /^\d{1,9}$/.test(agencyId) ? Number(agencyId) : 0
  const partner = !!agencyId
  const [agencyName, setAgencyName] = useState<string | null>(null)
  const [agencyAvatar, setAgencyAvatar] = useState<string | null>(null) // 🖼️ 2026-11-29 에이전시 프로필 사진
  // 🤝 2026-11-11 — 에이전시가 미리 정해 둔 몫 %. 사장님이 보고 [맡기기] 하면 그 매장에 그대로 저장된다(0 = 정하지 않음).
  const [sharePct, setSharePct] = useState(0)
  const [budgetPct, setBudgetPct] = useState(0) // 💰 총 마케팅 비용 상한(2026-11-11)
  const [urdealPct, setUrdealPct] = useState<number | null>(null) // 못 받으면 말하지 않는다
  const [dead, setDead] = useState('')
  const [stores, setStores] = useState<OwnedStore[] | null>(null)
  // 🏪 2026-10-31 대표 *"모두 진행해줘"* — 매장이 여러 곳인 사장님(지점 여럿)은 한 번에 고른다.
  const [picked, setPicked] = useState<number[]>([])
  const [entrusted, setEntrusted] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState<{ agencyName: string; already?: boolean; count: number; failed: number; pending?: boolean } | null>(null)

  useEffect(() => {
    let alive = true
    if (partner && !partnerId) { setDead('제휴 링크 주소가 올바르지 않아요.'); return () => { alive = false } }
    if (partnerId) rememberPartner(partnerId)
    api.get(partner ? `/api/store-agency-invite/partner/${partnerId}` : `/api/store-agency-invite/${encodeURIComponent(token)}`)
      .then((r) => {
        if (!alive) return
        setAgencyName(r.data?.agencyName || '에이전시')
        setAgencyAvatar(typeof r.data?.agencyAvatar === 'string' ? r.data.agencyAvatar : null)
        setSharePct(Number(r.data?.sharePct) || 0)
        setBudgetPct(Number(r.data?.budgetPct) || 0)
        setUrdealPct(r.data?.urdealPct == null ? null : Number(r.data.urdealPct))
        setEntrusted(Array.isArray(r.data?.entrustedSellerIds) ? r.data.entrustedSellerIds.map(Number) : [])
      })
      .catch((e) => { if (alive) setDead(e?.response?.data?.error || '링크를 확인하지 못했어요.') })
    api.get('/api/seller/my-stores')
      .then((r) => {
        if (!alive) return
        const owned = ((r.data?.data || []) as Array<{ seller_id: number; role: string; business_name?: string | null; name?: string | null; status?: string | null }>)
          .filter((s) => s.role === 'owner')
          .map((s) => ({ seller_id: s.seller_id, name: s.business_name || s.name || `매장 ${s.seller_id}`, status: s.status ?? null }))
        setStores(owned)
      })
      .catch(() => { if (alive) setStores([]) })
    return () => { alive = false }
  }, [token, partner, partnerId])

  // 이미 맡긴 매장은 고를 수 없다 — 아직 안 맡긴 곳이 하나뿐이면 미리 골라 둔다(종전 한 곳 사장님 동작 그대로).
  const open = stores ? entrustableIds(stores.map((s) => s.seller_id), entrusted) : []
  useEffect(() => {
    if (!stores) return
    const o = entrustableIds(stores.map((s) => s.seller_id), entrusted)
    if (o.length === 1) setPicked(o)
  }, [stores, entrusted])

  async function entrust() {
    if (picked.length === 0 || busy) return
    setBusy(true); setError('')
    try {
      if (partner) {
        // 🤝 제휴 위젯 — 고른 매장마다 운영 **요청**(대기). 에이전시가 수락해야 시작된다.
        let ok = 0, failed = 0, already = false, name = agencyName || '에이전시'
        for (const sellerId of picked) {
          try {
            const r = await api.post('/api/store-agency-invite/partner-request', { agency_id: partnerId, seller_id: sellerId })
            if (r.data?.success) { ok++; name = r.data.agencyName || name; if (r.data.already) already = true } else failed++
          } catch { failed++ }
        }
        if (ok === 0) throw new Error()
        forgetPartner()
        setDone({ agencyName: name, already: already && ok === 1, count: ok, failed, pending: true })
        return
      }
      const r = await api.post('/api/store-agency-invite/accept', { token, seller_ids: picked, share_pct: sharePct, budget_pct: budgetPct })
      if (!r.data?.success) throw new Error(r.data?.error)
      setDone({ agencyName: r.data.agencyName, already: !!r.data.already, count: Number(r.data.entrusted) || picked.length, failed: Number(r.data.failed) || 0 })
    } catch (e: any) {
      // 그 사이 에이전시가 몫을 바꿨다 — 새 % 를 보여 주고 다시 누르게 한다(동의 안 한 % 로 맡기지 않는다).
      if (e?.response?.data?.code === 'SHARE_CHANGED') { setSharePct(Number(e.response.data.sharePct) || 0); setBudgetPct(Number(e.response.data.budgetPct) || 0) }
      setError(e?.response?.data?.error || '맡기지 못했어요. 잠시 뒤 다시 시도해 주세요.')
    } finally {
      setBusy(false)
    }
  }

  /** 등록 화면으로 — 등록이 끝나면 그 화면이 이 링크로 맡기기까지 한다(`StoreClaimPage`). */
  //   🤝 제휴 위젯(partner)은 토큰이 없다 — 그냥 등록으로 보내고, 등록이 끝나면 `partner-return` 이 이 화면으로 되돌린다.
  const registerHref = partner ? '/store/new' : `/store/new?${AGENCY_INVITE_QUERY}=${encodeURIComponent(token)}`

  const label = agencyLabel(agencyName)
  const nameOf = (id?: number) => stores?.find((s) => s.seller_id === id)?.name ?? '내 매장'
  const seo = <SEO title="매장 운영 맡기기 - 유어딜" description="에이전시에 매장 운영을 맡깁니다" url="/store/agency" noindex />
  const pair = (joined: boolean) => (
    <LandingPair joined={joined}
      left={<AgencyAvatar name={agencyName || '에이전시'} url={agencyAvatar} size={56} />}
      right={<span className="flex h-14 w-14 items-center justify-center rounded-full bg-gray-100 text-ink dark:bg-white/5"><StoreIcon size={26} /></span>} />
  )

  if (dead) {
    return <>{seo}<LinkLanding foot={<LandingButton to="/">유어딜 둘러보기</LandingButton>}><LandingNotice title="쓸 수 없는 링크예요">{dead}</LandingNotice></LinkLanding></>
  }

  if (agencyName === null || stores === null) return <BrandLoader fullScreen />

  if (done) {
    // 🩸 2026-12-25 — 종전 버튼은 `/seller/operators` 로 바로 보냈다. 카톡으로 온 사장님에겐 매장 좌석이 없어 셀러 비밀번호 로그인에 막혔다.
    return (
      <>
        {seo}
        <LinkLanding foot={done.pending
          ? <LandingButton to="/user/profile">내 가게 보기</LandingButton>
          : <LandingButton to={storeGoPath(picked[0], 'agency')}>맡긴 에이전시 보기</LandingButton>}>
          {pair(!done.pending)}
          <div className="mt-8">
            <LandingNotice title={done.pending ? (done.already ? '이미 요청했어요' : '운영을 요청했어요')
              : done.already ? '이미 맡긴 매장이에요' : done.count > 1 ? `매장 ${done.count}곳을 맡겼어요` : '매장을 맡겼어요'}>
              {done.pending ? `${label}가 수락하면 시작해요` : `이제 ${label}가 이용권을 올려요`}
            </LandingNotice>
            {done.failed > 0 && <p className="mt-3 text-[13px] text-tone-bad">{done.failed}곳은 맡기지 못했어요. 링크를 다시 열어 시도해 주세요.</p>}
          </div>
        </LinkLanding>
      </>
    )
  }

  const allOn = stores.length > 0 && open.length === 0
  // 맡길 곳이 하나뿐이면 고를 게 없다 — 버튼이 그 매장 이름을 말한다.
  const single = stores.length === 1
  const cta = busy ? (partner ? '보내는 중…' : '맡기는 중…')
    : single ? <><span className="min-w-0 truncate">{nameOf(open[0])}</span><span className="shrink-0">{partner ? '운영 요청하기' : '맡기기'}</span></>
      : picked.length > 1 ? `매장 ${picked.length}곳 ${partner ? '운영 요청하기' : '맡기기'}` : partner ? '운영 요청하기' : '맡기기'

  const foot = stores.length === 0 ? <LandingButton to={registerHref}>{partner ? '내 매장 등록하기' : '매장 등록하고 맡기기'}</LandingButton>
    : allOn ? (
      <>
        <LandingButton to={storeGoPath(entrusted[0], 'agency')}>맡긴 에이전시 보기</LandingButton>
        <Link to={registerHref} className="mt-1 flex h-11 items-center justify-center text-[15px] font-medium text-brand-text">다른 매장 등록하기</Link>
      </>
    ) : (
      <>
        {error && <p className="pb-3 text-[13px] text-tone-bad">{error}</p>}
        <LandingButton onClick={entrust} disabled={picked.length === 0 || busy}>{cta}</LandingButton>
        <Link to={registerHref} className="mt-1 flex h-11 items-center justify-center text-[15px] font-medium text-brand-text">다른 매장 등록하기</Link>
      </>
    )

  return (
    <>
      {seo}
      <LinkLanding foot={foot}>
        <div className="ur-ll-in">
          {pair(allOn)}
          <h1 className="mt-5 text-[24px] font-bold leading-snug tracking-[-0.01em] text-ink [word-break:keep-all]">
            {partner ? <>{label}와 함께<br />유어딜에 입점해요</> : allOn ? <>{label}가<br />운영하고 있어요</> : <>{label}가<br />매장 운영을 맡겠다고 해요</>}
          </h1>
        </div>
        <div className="mt-8"><InviteRoles /></div>
        {!partner && !allOn && (sharePct > 0 || budgetPct > 0) && <InviteCost urdealPct={urdealPct} feePct={sharePct} budgetPct={budgetPct} />}
        {!allOn && <p className="mt-5 text-[13px] text-ink-soft">{partner ? '언제든 끊을 수 있어요' : '맡긴 뒤에도 언제든 바꾸거나 끊을 수 있어요'}</p>}

        {!single && !allOn && stores.length > 0 && (
          <section className="mt-8" aria-label="맡길 매장">
            <div className="flex items-center">
              <h2 className="text-[15px] font-medium text-ink">맡길 매장</h2>
              {open.length > 1 && (
                <button type="button" onClick={() => setPicked(picked.length === open.length ? [] : open)} className="ml-auto h-11 text-[15px] font-medium text-brand-text">
                  {picked.length === open.length ? '선택 해제' : '전체 선택'}
                </button>
              )}
            </div>
            <ul className="divide-y divide-rule">
              {stores.map((s) => {
                const isOn = entrusted.includes(s.seller_id)
                return (
                  <li key={s.seller_id}>
                    <label className={`flex min-h-[56px] items-center gap-3 py-3 ${isOn ? 'cursor-default' : 'cursor-pointer'}`}>
                      <input type="checkbox" disabled={isOn} checked={isOn || picked.includes(s.seller_id)}
                        onChange={() => setPicked((p) => togglePick(p, s.seller_id))}
                        className="h-5 w-5 accent-[#1C69EF] disabled:opacity-40" />
                      <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-ink">{s.name}</span>
                      {isOn && <span className="shrink-0 text-[13px] text-ink-soft">운영 중</span>}
                    </label>
                  </li>
                )
              })}
            </ul>
          </section>
        )}
      </LinkLanding>
    </>
  )
}
