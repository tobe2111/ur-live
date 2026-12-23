/**
 * 🤝 셀러(매장) — 소개 파트너 우대 커미션 협업 deal (2026-07-10)
 *   백엔드(기존 — src/features/group-buy/api/marketing.routes.ts sellerApp, 마운트 /api/seller-marketing):
 *     GET  /api/seller-marketing/deals              — 내 deal 목록
 *     POST /api/seller-marketing/deals/propose      — {influencer_id, commission_pct, ends_at?, message?}
 *     POST /api/seller-marketing/deals/:id/respond  — {action:'accept'|'reject'} (인플 제안 + proposed 만)
 *
 * ⚠️ 커미션 % 에 플랫폼 상한은 없다(2026-09-07 결재 Q2-1 — 매장이 정한 값 그대로). 서버는 입력 검증선
 *   `DEAL_PCT_MAX`(90) 만 본다 — 초과 시 서버 오류 메시지(허용 범위 포함)를 그대로 노출한다.
 * ⚠️ 재원 카피 중립 유지 — 이 페이지엔 funding 정보 endpoint 가 없으므로 재원 주장 문구 금지.
 */
import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, UserSearch } from 'lucide-react'
import CollabCodesSection from './seller-influencer-deals/CollabCodesSection'
import DealRequests, { personLabel, useDealRequests } from './seller-influencer-deals/DealRequests'
import DealRow, { who, type Deal } from './seller-influencer-deals/DealRow'
import ProposeForm from './seller-influencer-deals/ProposeForm'
import Fold from './owner-kit/Fold'
import PathPicture from './owner-kit/PathPicture'
import { useTranslation } from '@/lib/i18n-lite'
import SellerLayout from '@/components/SellerLayout'
import { DashboardLoading } from '@/components/dashboard'
import api from '@/lib/api'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { toast } from '@/hooks/useToast'
import { confirmDialog } from '@/components/ui/confirm-dialog'
import { getSellerToken } from '@/lib/seller-auth'

/** 🎬 이 화면이 하는 일 — 아직 아무 협업도 없을 때만 목록 자리에 보인다(설명 문단 대신). */
const PATH = [
  { name: '코드 보내기', sub: '소개할 사람에게', d: 'M4 12l16-8-6 16-3-6z' },
  { name: '손님이 사기', sub: '그 사람 링크로', d: 'M3 7h18v10H3zM3 11h18' },
  { name: '소개비 주기', sub: '팔렸을 때만', d: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 9l2 6 2-5 2 5 2-6' },
]

export default function SellerInfluencerDealsPage() {
  const { t } = useTranslation()
  // 🤝 2026-11-02: 이용권 상세의 [소개비 요청] 알림에서 오면 그 사람이 미리 골라져 있다(`?influencer=`).
  const [asked, setAsked] = useState(() => { try { return new URLSearchParams(window.location.search).get('influencer')?.replace(/[^0-9]/g, '') || '' } catch { return '' } })
  const [open, setOpen] = useState<'code' | 'person' | null>(() => { try { return new URLSearchParams(window.location.search).has('influencer') ? 'person' : null } catch { return null } })
  const formRef = useRef<HTMLDivElement>(null)
  const [responding, setResponding] = useState<number | null>(null)
  const [codeCount, setCodeCount] = useState<number | null>(null)

  // /api/seller-marketing prefix 는 api 인터셉터 자동 토큰 미주입 → 수동 헤더 (SellerMarketingPage 동일).
  const headers = { Authorization: `Bearer ${getSellerToken() || ''}` }
  const dealsQ = useApiQuery<Deal[]>(
    ['seller', 'influencer-deals'], '/api/seller-marketing/deals',
    { headers, select: (r: any) => (r?.success ? r.data || [] : []) },
  )
  const deals = dealsQ.data ?? []
  const live = deals.filter((d) => d.status !== 'rejected')
  const past = deals.filter((d) => d.status === 'rejected')
  const requestsQ = useDealRequests(headers)
  const requests = requestsQ.data ?? []
  // 이름을 아는 사람이면 이름으로 — 번호만 보이면 누구인지 알 수 없다.
  const requester = requests.find((x) => String(x.user_id) === asked)
  const askedLabel = requester ? personLabel({ ...requester, id: requester.user_id }) : `회원 #${asked}`

  async function respond(deal: Deal, action: 'accept' | 'reject') {
    if (responding != null) return
    const ok = await confirmDialog({
      title: `${who(deal)} · ${deal.commission_pct}%`,
      message: action === 'accept'
        ? t('seller.influencerDeals.confirmAccept', { defaultValue: '이 협업 제안을 수락할까요? 수락하면 바로 소개비가 적용돼요.' })
        : t('seller.influencerDeals.confirmReject', { defaultValue: '이 협업 제안을 거절할까요?' }),
      danger: action === 'reject',
    })
    if (!ok) return
    setResponding(deal.id)
    try {
      const r = await api.post(`/api/seller-marketing/deals/${deal.id}/respond`, { action }, { headers })
      if (r.data?.success) {
        toast.success(action === 'accept'
          ? t('seller.influencerDeals.respondAccepted', { defaultValue: '수락했어요. 이제 소개비가 적용돼요' })
          : t('seller.influencerDeals.respondRejected', { defaultValue: '거절했습니다' }))
        dealsQ.refetch()
      } else {
        toast.error(r.data?.error || t('seller.influencerDeals.respondFailed', { defaultValue: '응답 처리에 실패했습니다' }))
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.error || t('seller.influencerDeals.respondFailed', { defaultValue: '응답 처리에 실패했습니다' }))
    } finally {
      setResponding(null)
    }
  }

  async function saveAdjust(deal: Deal, value: string): Promise<boolean> {
    if (responding != null) return false
    const pct = Number(value)
    if (!Number.isFinite(pct) || pct <= 0) { toast.error(t('seller.influencerDeals.invalidPct', { defaultValue: '소개비 % 를 확인해 주세요' })); return false }
    if (pct === Number(deal.commission_pct)) return true
    setResponding(deal.id)
    try {
      const r = await api.patch(`/api/seller-marketing/deals/${deal.id}`, { commission_pct: pct }, { headers })
      if (!r.data?.success) { toast.error(r.data?.error || t('seller.influencerDeals.respondFailed', { defaultValue: '처리하지 못했어요' })); return false }
      toast.success(`${pct}% 로 바꿨어요. 지금부터 팔리는 것에 적용돼요`)
      dealsQ.refetch()
      return true
    } catch (err: any) {
      toast.error(err?.response?.data?.error || t('seller.influencerDeals.respondFailed', { defaultValue: '처리하지 못했어요' }))
      return false
    } finally { setResponding(null) }
  }

  // 🎬 WP-B: 인플이 제출한 콘텐츠 인증 검토 → 승인(발효) / 반려. 승인이 우대율 발효 트리거.
  async function reviewProof(deal: Deal, action: 'approve' | 'reject') {
    if (responding != null) return
    const ok = await confirmDialog({
      title: `${who(deal)} · ${deal.commission_pct}%`,
      message: action === 'approve'
        ? t('seller.influencerDeals.confirmApproveProof', { defaultValue: '콘텐츠 게시를 확인했나요? 승인하면 그 뒤 판매분부터 소개비가 적용돼요.' })
        : t('seller.influencerDeals.confirmRejectProof', { defaultValue: '이 콘텐츠 인증을 반려할까요? 상대가 다시 제출할 수 있습니다.' }),
      danger: action === 'reject',
    })
    if (!ok) return
    setResponding(deal.id)
    try {
      const r = await api.post(`/api/seller-marketing/deals/${deal.id}/approve-proof`, { action }, { headers })
      if (r.data?.success) {
        toast.success(action === 'approve'
          ? t('seller.influencerDeals.proofApproved', { defaultValue: '승인했어요. 이제 소개비가 적용돼요' })
          : t('seller.influencerDeals.proofRejected', { defaultValue: '반려했습니다' }))
        dealsQ.refetch()
      } else {
        toast.error(r.data?.error || t('seller.influencerDeals.respondFailed', { defaultValue: '응답 처리에 실패했습니다' }))
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.error || t('seller.influencerDeals.respondFailed', { defaultValue: '응답 처리에 실패했습니다' }))
    } finally {
      setResponding(null)
    }
  }

  const row = (d: Deal) => (
    <DealRow key={d.id} deal={d} busy={responding != null}
      onRespond={(action) => void respond(d, action)} onReview={(action) => void reviewProof(d, action)} onAdjust={(pct) => saveAdjust(d, pct)} />
  )

  return (
    <SellerLayout title={t('seller.influencerDeals.title', { defaultValue: '소개비' })}>
      <div className="mx-auto max-w-xl space-y-6">
        <DealRequests rows={requests} onPropose={(id) => { setAsked(id); setOpen('person'); formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }} />

        <div ref={formRef}>
          <CollabCodesSection headers={headers} open={open === 'code'} onOpen={(v) => setOpen(v ? 'code' : null)} onCount={setCodeCount}
            other={
              <button type="button" aria-expanded={open === 'person'} onClick={() => { setAsked(''); setOpen(open === 'person' ? null : 'person') }}
                className={`flex min-h-[52px] items-center justify-center gap-2 rounded-xl px-3 text-[15px] font-medium ${open === 'person' ? 'bg-brand text-white' : 'bg-brand-tint text-brand-text'}`}>
                <UserSearch className="h-5 w-5" aria-hidden="true" />{t('seller.influencerDeals.openForm', { defaultValue: '사람 찾기' })}
              </button>
            }
            panel={open === 'person' && (
              <ProposeForm key={asked} headers={headers} initialId={asked} initialLabel={askedLabel}
                onDone={() => { setOpen(null); setAsked(''); dealsQ.refetch(); requestsQ.refetch() }} />
            )} />
        </div>

        {dealsQ.isLoading ? (
          <DashboardLoading />
        ) : dealsQ.isError ? (
          <div className="py-6 text-center">
            <p className="text-[15px] text-ink">{t('seller.influencerDeals.loadFailed', { defaultValue: '불러오지 못했어요' })}</p>
            <button type="button" onClick={() => dealsQ.refetch()} className="mt-2 min-h-[44px] text-[15px] font-medium text-brand-text">{t('seller.influencerDeals.retry', { defaultValue: '다시 시도' })}</button>
          </div>
        ) : live.length > 0 ? (
          <section>
            <h2 className="text-[13px] font-medium text-ink-soft">{t('seller.influencerDeals.listTitle', { defaultValue: '함께하는 사람' })}</h2>
            <ul className="divide-y divide-rule">{live.map(row)}</ul>
          </section>
        ) : codeCount === 0 && !open && (
          <PathPicture stops={PATH} label="소개할 사람에게 코드를 보내면, 손님이 그 사람 링크로 이용권을 사고, 팔렸을 때만 소개비를 줘요" />
        )}
        {past.length > 0 && (
          <Fold title={t('seller.influencerDeals.pastTitle', { defaultValue: '거절된 제안' })} hint={`${past.length}`} className="border-t border-rule">
            <ul className="divide-y divide-rule">{past.map(row)}</ul>
          </Fold>
        )}

        {/* 🧭 2026-12-23 소개비 관련 화면 셋은 검색해야만 나왔다 — 소개비를 다루는 이 화면에서 바로 간다. */}
        <nav aria-label={t('seller.influencerDeals.more', { defaultValue: '소개비 더 보기' })} className="divide-y divide-rule border-y border-rule">
          {([
            ['/seller/promo-spend', t('seller.influencerDeals.goSpend', { defaultValue: '소개비 내역' }), t('seller.influencerDeals.goSpendHint', { defaultValue: '누구에게 얼마' })],
            ['/seller/influencers', t('seller.influencerDeals.goFind', { defaultValue: '소개해 줄 사람 찾기' }), ''],
            ['/seller/marketing', t('seller.influencerDeals.goBlock', { defaultValue: '소개 막기' }), t('seller.influencerDeals.goBlockHint', { defaultValue: '특정인 · 전체' })],
          ] as const).map(([to, label, hint]) => (
            <Link key={to} to={to} className="flex h-12 items-center gap-3 px-1 active:opacity-70">
              <span className="min-w-0 flex-1 text-[15px] font-medium text-ink">{label}</span>
              {hint && <span className="text-[13px] text-ink-soft">{hint}</span>}
              <ChevronRight className="h-4 w-4 text-gray-400" aria-hidden="true" />
            </Link>
          ))}
        </nav>
      </div>
    </SellerLayout>
  )
}
