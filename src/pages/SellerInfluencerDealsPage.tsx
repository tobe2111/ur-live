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
import InfluencerPicker from './seller-influencer-deals/InfluencerPicker'
import CollabCodesSection from './seller-influencer-deals/CollabCodesSection'
import DealRequests, { personLabel, useDealRequests } from './seller-influencer-deals/DealRequests'
import { useTranslation } from '@/lib/i18n-lite'
import SellerLayout from '@/components/SellerLayout'
import { DashboardPageHeader, DashboardLoading, DashboardEmptyState } from '@/components/dashboard'
import api from '@/lib/api'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { toast } from '@/hooks/useToast'
import { confirmDialog } from '@/components/ui/confirm-dialog'
import { getSellerToken } from '@/lib/seller-auth'
import { Handshake, RefreshCw, Send, Check, X, ChevronRight } from 'lucide-react'
import { formatNumber } from '@/utils/format'
import { formatKSTDate } from '@/utils/date'
import { DateInput } from '@/components/ui/date-input'

// ─── 응답 shape (marketing.routes.ts sellerApp GET /deals 와 1:1) ────────────
interface Deal {
  id: number
  influencer_id: string
  influencer_name?: string | null
  influencer_handle?: string | null
  commission_pct: number
  starts_at: string | null
  ends_at: string | null
  status: string // 'proposed' | 'active' | 'rejected'
  proposed_by: string // 'seller' | 'influencer' | 'code' | 'outreach'
  message: string | null
  created_at: string
  responded_at: string | null
  // 🎬 WP-B 조건부 우대(콘텐츠 인증 시 발효)
  requires_content_proof?: number | null
  proof_url?: string | null
  proof_status?: string | null // 'pending' | 'submitted' | 'approved' | 'rejected'
}

const who = (d: Deal) => personLabel({ handle: d.influencer_handle, name: d.influencer_name, id: d.influencer_id })

export default function SellerInfluencerDealsPage() {
  const { t } = useTranslation()
  const [showForm, setShowForm] = useState(() => { try { return new URLSearchParams(window.location.search).has('influencer') } catch { return false } })
  const formRef = useRef<HTMLDivElement>(null)
  const [proposing, setProposing] = useState(false)
  const [responding, setResponding] = useState<number | null>(null)
  // 🔧 2026-09-19 케이스별 % 조정(대표 "매번 케이스마다 조정 가능하긴 해야해") — 활성·대기 딜의 % 를 바꾼다.
  const [editing, setEditing] = useState<{ id: number; pct: string } | null>(null)
  // 🤝 2026-11-02: 이용권 상세의 [사장님께 수수료 요청] 알림에서 오면 그 사람이 미리 골라져 있다(`?influencer=`).
  const [form, setForm] = useState(() => ({ influencer_id: (() => { try { return new URLSearchParams(window.location.search).get('influencer')?.replace(/[^0-9]/g, '') || '' } catch { return '' } })(), commission_pct: '1.5', ends_at: '', message: '', requires_content_proof: false }))

  // /api/seller-marketing prefix 는 api 인터셉터 자동 토큰 미주입 → 수동 헤더 (SellerMarketingPage 동일).
  const headers = { Authorization: `Bearer ${getSellerToken() || ''}` }
  const dealsQ = useApiQuery<Deal[]>(
    ['seller', 'influencer-deals'], '/api/seller-marketing/deals',
    { headers, select: (r: any) => (r?.success ? r.data || [] : []) },
  )
  const deals = dealsQ.data ?? []
  const requestsQ = useDealRequests(headers)
  const requests = requestsQ.data ?? []
  // 이름을 아는 사람이면 이름으로 — 번호만 보이면 누구인지 알 수 없다.
  const [picked, setPicked] = useState<{ id: string; label: string } | null>(null)
  const requester = requests.find((x) => String(x.user_id) === form.influencer_id)
  const pickedLabel = picked?.id === form.influencer_id ? picked.label : requester ? personLabel({ ...requester, id: requester.user_id }) : `회원 #${form.influencer_id}`

  function statusBadge(status: string): { label: string; cls: string } {
    if (status === 'active') {
      return { label: t('seller.influencerDeals.statusActive', { defaultValue: '활성' }), cls: 'bg-white text-tone-ok border-rule' }
    }
    if (status === 'rejected') {
      return { label: t('seller.influencerDeals.statusRejected', { defaultValue: '거절됨' }), cls: 'bg-white text-tone-bad border-rule' }
    }
    return { label: t('seller.influencerDeals.statusProposed', { defaultValue: '제안됨' }), cls: 'bg-white text-gray-700 border-rule' }
  }

  async function submitPropose() {
    const influencerId = form.influencer_id.trim()
    const pct = Number(form.commission_pct)
    if (!influencerId || !/^[a-zA-Z0-9_\-:]{1,64}$/.test(influencerId)) {
      toast.error(t('seller.influencerDeals.invalidId', { defaultValue: '소개 파트너 ID 형식이 올바르지 않습니다' }))
      return
    }
    if (!Number.isFinite(pct) || pct <= 0) {
      toast.error(t('seller.influencerDeals.invalidPct', { defaultValue: '커미션 % 값이 올바르지 않습니다' }))
      return
    }
    setProposing(true)
    try {
      const r = await api.post('/api/seller-marketing/deals/propose', {
        influencer_id: influencerId,
        commission_pct: pct,
        ends_at: form.ends_at || undefined,
        message: form.message || undefined,
        requires_content_proof: form.requires_content_proof || undefined,
      }, { headers })
      if (r.data?.success) {
        toast.success(form.requires_content_proof
          ? t('seller.influencerDeals.proposeSuccessConditional', { defaultValue: '조건부 제안을 보냈습니다 — 상대가 콘텐츠를 게시하고 링크를 제출하면 검토 후 발효됩니다' })
          : t('seller.influencerDeals.proposeSuccess', { defaultValue: '제안을 보냈습니다 — 상대가 수락하면 활성화됩니다' }))
        setShowForm(false)
        setForm({ influencer_id: '', commission_pct: '1.5', ends_at: '', message: '', requires_content_proof: false })
        dealsQ.refetch(); requestsQ.refetch()
      } else {
        // cap 초과 등 — 서버 메시지(허용 범위 포함) 그대로 노출
        toast.error(r.data?.error || t('seller.influencerDeals.proposeFailed', { defaultValue: '제안 발송에 실패했습니다' }))
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.error || t('seller.influencerDeals.proposeFailed', { defaultValue: '제안 발송에 실패했습니다' }))
    } finally {
      setProposing(false)
    }
  }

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

  async function saveAdjust(deal: Deal) {
    if (!editing || editing.id !== deal.id || responding != null) return
    const pct = Number(editing.pct)
    if (!Number.isFinite(pct) || pct <= 0) { toast.error('커미션 % 값이 올바르지 않습니다'); return }
    if (pct === Number(deal.commission_pct)) { setEditing(null); return }
    setResponding(deal.id)
    try {
      const r = await api.patch(`/api/seller-marketing/deals/${deal.id}`, { commission_pct: pct }, { headers })
      if (r.data?.success) {
        toast.success(`${deal.commission_pct}% → ${pct}% 로 조정했습니다 — 이후 판매분부터 적용되고 상대에게 알림이 갑니다`)
        setEditing(null)
        dealsQ.refetch()
      } else toast.error(r.data?.error || '조정에 실패했습니다')
    } catch (err: any) {
      toast.error(err?.response?.data?.error || '조정에 실패했습니다')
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

  return (
    <SellerLayout title={t('seller.influencerDeals.title', { defaultValue: '협업' })}>
      <div className="mx-auto max-w-5xl space-y-4">
        <DashboardPageHeader
          title={t('seller.influencerDeals.title', { defaultValue: '협업' })}
          subtitle={t('seller.influencerDeals.subtitle', { defaultValue: '소개해 줄 사람에게 소개비를 제안하고, 받은 신청에 답해요' })}
          icon={<Handshake className="h-5 w-5" />}
        />

        {/* ✂️ 2026-12-21 '소개(핀)로 팔린 건에만' 안내 상자를 뺐다 — 바로 아래 협업 코드 설명이 같은 말(그 사람 링크로 팔린 이용권마다)을 한다. */}
        {/* 🔑 2026-09-19 협업 코드 — 인플루언서가 넣으면 딜이 시작된다(대표 확정 플로우). 검색 제안은 그 아래 그대로. */}
        <DealRequests rows={requests} onPropose={(id) => { setForm((f) => ({ ...f, influencer_id: id })); setShowForm(true); formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }} />

        <CollabCodesSection headers={headers} />

        {/* 제안 폼 (인라인 토글) */}
        <div ref={formRef} className="rounded-[var(--dash-radius,16px)] border border-gray-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-gray-900">
              {t('seller.influencerDeals.propose', { defaultValue: '소개비 제안' })}
            </h2>
            <button
              type="button"
              onClick={() => setShowForm((v) => !v)}
              className="ur-btn ur-btn-sm ur-btn-primary inline-flex items-center gap-1.5 hover:bg-gray-700"
            >
              <Send className="h-3 w-3" />
              {showForm
                ? t('seller.influencerDeals.closeForm', { defaultValue: '폼 닫기' })
                : t('seller.influencerDeals.openForm', { defaultValue: '새 제안 작성' })}
            </button>
          </div>
          {showForm && (
            <div className="mt-4 space-y-3">
              {/* 🔎 2026-08-27: `user_12345` 를 손으로 치던 입력을 검색으로 대체.
                  사장님이 남의 계정 ID 를 알 방법이 없어 이 화면은 쓸 수 없었다. */}
              <InfluencerPicker
                selectedId={form.influencer_id}
                headers={headers}
                onPick={(row) => { setPicked({ id: String(row.user_id), label: personLabel({ ...row, id: row.user_id }) }); setForm((f) => ({ ...f, influencer_id: row.user_id })) }}
              />
              {form.influencer_id && (
                <p className="rounded-lg bg-gray-50 px-3 py-2 text-[11px] text-gray-600">
                  선택됨 · <b className="text-gray-900">{pickedLabel}</b>
                </p>
              )}
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-700">
                  {t('seller.influencerDeals.commissionPct', { defaultValue: '소개비 (%)' })}
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  value={form.commission_pct}
                  onChange={(e) => setForm((f) => ({ ...f, commission_pct: e.target.value }))}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-700">
                  {t('seller.influencerDeals.endsAt', { defaultValue: '만료일 (선택)' })}
                </label>
                <DateInput
                  type="datetime-local"
                  value={form.ends_at}
                  onChange={(e) => setForm((f) => ({ ...f, ends_at: e.target.value }))}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-700">
                  {t('seller.influencerDeals.message', { defaultValue: '메시지 (선택)' })}
                </label>
                <textarea
                  rows={2}
                  value={form.message}
                  onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
                  placeholder={t('seller.influencerDeals.messagePlaceholder', { defaultValue: '협업 조건 등' })}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900"
                />
              </div>
              {/* 🎬 WP-B: 콘텐츠 인증 조건 (opt-in — 미체크 시 기존 무조건부 흐름과 동일) */}
              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-rule bg-white px-3 py-2.5">
                <input
                  type="checkbox"
                  checked={form.requires_content_proof}
                  onChange={(e) => setForm((f) => ({ ...f, requires_content_proof: e.target.checked }))}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-amber-600"
                />
                <span className="text-[11px] leading-relaxed text-tone-warn">
                  <b className="font-bold">{t('seller.influencerDeals.proofGateLabel', { defaultValue: '콘텐츠 게시 인증 시 발효' })}</b>
                  {' — '}
                  {t('seller.influencerDeals.proofGateDesc', { defaultValue: '상대가 글을 올리고 링크를 내면, 내가 확인한 뒤부터 소개비가 적용돼요.' })}
                </span>
              </label>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="flex-1 rounded-lg border border-gray-200 py-2 text-sm font-bold text-gray-700 hover:bg-gray-50"
                >
                  {t('seller.influencerDeals.cancel', { defaultValue: '취소' })}
                </button>
                <button
                  type="button"
                  onClick={submitPropose}
                  disabled={proposing}
                  className="ur-btn ur-btn-md ur-btn-primary flex-1 disabled:opacity-50"
                >
                  {proposing
                    ? t('seller.influencerDeals.sending', { defaultValue: '발송 중...' })
                    : t('seller.influencerDeals.send', { defaultValue: '제안 발송' })}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* deal 목록 */}
        {dealsQ.isLoading ? (
          <DashboardLoading />
        ) : dealsQ.isError ? (
          <div className="rounded-[var(--dash-radius,16px)] border border-rule bg-white p-6 text-center">
            <p className="text-sm font-bold text-tone-bad">
              {t('seller.influencerDeals.loadFailed', { defaultValue: '협업 목록을 불러오지 못했습니다' })}
            </p>
            <p className="mt-1 text-xs text-tone-bad">
              {t('seller.influencerDeals.loadFailedDesc', { defaultValue: '네트워크 상태를 확인한 뒤 다시 시도해주세요.' })}
            </p>
            <button
              type="button"
              onClick={() => dealsQ.refetch()}
              className="ur-btn ur-btn-sm ur-btn-secondary mt-3 gap-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {t('seller.influencerDeals.retry', { defaultValue: '재시도' })}
            </button>
          </div>
        ) : (
          <div className="overflow-hidden rounded-[var(--dash-radius,16px)] border border-gray-200 bg-white">
            <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
              <h2 className="text-sm font-bold text-gray-900">
                {t('seller.influencerDeals.listTitle', { defaultValue: '협업' })} ({formatNumber(deals.length)})
              </h2>
              {/* ✂️ 2026-12-21 [새로고침] 뺌 — 시트를 열 때마다 새로 받고, 수락·거절 뒤에도 목록이 다시 온다. */}
            </div>
            {deals.length === 0 ? (
              <DashboardEmptyState
                icon={<Handshake className="h-7 w-7" />}
                title={t('seller.influencerDeals.empty', { defaultValue: '아직 협업이 없습니다' })}
                description={t('seller.influencerDeals.emptyDesc', { defaultValue: '소개해 줄 사람에게 소개비를 제안해 보세요.' })}
              />
            ) : (
              <div className="divide-y divide-gray-100">
                {deals.map((d) => {
                  const badge = statusBadge(d.status)
                  const canRespond = d.status === 'proposed' && (d.proposed_by === 'influencer' || d.proposed_by === 'code')
                  const isConditional = d.requires_content_proof === 1
                  const canReviewProof = isConditional && d.proof_status === 'submitted'
                  return (
                    <div key={d.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                      <div className="min-w-[170px] flex-1">
                        <p className="truncate text-sm font-medium text-gray-900">{who(d)}</p>
                        <p className="mt-0.5 text-[11px] text-gray-500">
                          {d.commission_pct}%
                          {' · '}
                          {d.proposed_by === 'seller'
                            ? t('seller.influencerDeals.proposedByMe', { defaultValue: '내가 제안' })
                            : d.proposed_by === 'code'
                              ? t('seller.influencerDeals.proposedByCode', { defaultValue: '협업 코드' })
                              : d.proposed_by === 'outreach'
                                ? t('seller.influencerDeals.proposedByOutreach', { defaultValue: '제안 수락' })
                                : t('seller.influencerDeals.proposedByInfluencer', { defaultValue: '상대가 신청' })}
                          {' · '}
                          {t('seller.influencerDeals.createdAt', { defaultValue: '제안일' })}{' '}
                          {formatKSTDate(d.created_at)}
                          {d.ends_at && (
                            <>
                              {' · '}
                              {t('seller.influencerDeals.endsAtLabel', { defaultValue: '만료' })}{' '}
                              {new Date(d.ends_at).toLocaleDateString('ko-KR')}
                            </>
                          )}
                        </p>
                        {d.message && <p className="mt-0.5 truncate text-[10px] italic text-gray-600">&ldquo;{d.message}&rdquo;</p>}
                        {/* 🎬 WP-B: 조건부 딜 인증 상태 */}
                        {isConditional && d.status !== 'active' && (
                          <p className="mt-1 text-[10px] font-medium text-tone-warn">
                            {d.proof_status === 'submitted'
                              ? t('seller.influencerDeals.proofSubmitted', { defaultValue: '콘텐츠 인증 제출됨 — 검토 필요' })
                              : d.proof_status === 'rejected'
                                ? t('seller.influencerDeals.proofRejectedLabel', { defaultValue: '︎ 인증 반려됨 — 재제출 대기' })
                                : t('seller.influencerDeals.proofPending', { defaultValue: '콘텐츠 게시·링크 제출 대기 중' })}
                            {d.proof_url && (
                              <>
                                {' · '}
                                <a href={d.proof_url} target="_blank" rel="noopener noreferrer" className="underline hover:text-tone-warn">
                                  {t('seller.influencerDeals.viewProof', { defaultValue: '콘텐츠 보기 ↗' })}
                                </a>
                              </>
                            )}
                          </p>
                        )}
                      </div>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                        {badge.label}
                      </span>
                      {(d.status === 'active' || d.status === 'proposed') && !canRespond && (
                        editing?.id === d.id ? (
                          <div className="flex shrink-0 items-center gap-1.5">
                            <input type="number" step="0.5" min="0.5" value={editing.pct} autoFocus
                              onChange={(e) => setEditing({ id: d.id, pct: e.target.value })}
                              onKeyDown={(e) => { if (e.key === 'Enter') void saveAdjust(d); if (e.key === 'Escape') setEditing(null) }}
                              className="w-20 rounded-lg border border-gray-300 px-2 py-1 text-sm text-gray-900" />
                            <span className="text-[11px] text-gray-500">%</span>
                            <button type="button" disabled={responding != null} onClick={() => saveAdjust(d)} className="ur-btn ur-btn-sm ur-btn-primary disabled:opacity-40">저장</button>
                            <button type="button" onClick={() => setEditing(null)} className="rounded-full px-2 py-1.5 text-[11px] font-bold text-gray-500">취소</button>
                          </div>
                        ) : (
                          <button type="button" onClick={() => setEditing({ id: d.id, pct: String(d.commission_pct) })}
                            className="inline-flex shrink-0 items-center rounded-full border border-gray-200 px-2.5 py-1 text-[11px] font-bold text-gray-700 hover:bg-gray-50">
                            {t('seller.influencerDeals.adjustPct', { defaultValue: '% 조정' })}
                          </button>
                        )
                      )}
                      {canReviewProof && (
                        <div className="flex shrink-0 gap-1.5">
                          <button
                            type="button"
                            disabled={responding != null}
                            onClick={() => reviewProof(d, 'approve')}
                            className="inline-flex items-center gap-1 rounded-full border border-transparent px-3 py-1.5 text-[11px] font-bold text-tone-ok hover:bg-gray-100 disabled:opacity-40"
                          >
                            <Check className="h-3 w-3" />
                            {t('seller.influencerDeals.approveProof', { defaultValue: '인증 승인' })}
                          </button>
                          <button
                            type="button"
                            disabled={responding != null}
                            onClick={() => reviewProof(d, 'reject')}
                            className="inline-flex items-center gap-1 rounded-full border border-transparent px-3 py-1.5 text-[11px] font-bold text-tone-bad hover:bg-gray-100 disabled:opacity-40"
                          >
                            <X className="h-3 w-3" />
                            {t('seller.influencerDeals.rejectProof', { defaultValue: '반려' })}
                          </button>
                        </div>
                      )}
                      {canRespond && (
                        <div className="flex shrink-0 gap-1.5">
                          <button
                            type="button"
                            disabled={responding != null}
                            onClick={() => respond(d, 'accept')}
                            className="inline-flex items-center gap-1 rounded-full border border-transparent px-3 py-1.5 text-[11px] font-bold text-tone-ok hover:bg-gray-100 disabled:opacity-40"
                          >
                            <Check className="h-3 w-3" />
                            {t('seller.influencerDeals.accept', { defaultValue: '수락' })}
                          </button>
                          <button
                            type="button"
                            disabled={responding != null}
                            onClick={() => respond(d, 'reject')}
                            className="inline-flex items-center gap-1 rounded-full border border-transparent px-3 py-1.5 text-[11px] font-bold text-tone-bad hover:bg-gray-100 disabled:opacity-40"
                          >
                            <X className="h-3 w-3" />
                            {t('seller.influencerDeals.reject', { defaultValue: '거절' })}
                          </button>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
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
