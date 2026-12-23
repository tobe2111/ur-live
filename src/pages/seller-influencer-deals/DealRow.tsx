/**
 * 🤝 협업 한 줄 (2026-12-23, `SellerInfluencerDealsPage` 에서 나눔) — 누구 · 몇 % · 지금 상태, 그리고 할 일 하나.
 *   종전엔 한 줄에 제안일 · 만료일 · 메시지 · 누가 제안했나 · 상태 배지가 같은 무게로 늘어서 있었다.
 */
import { useState } from 'react'
import { useTranslation } from '@/lib/i18n-lite'
import { formatKSTDate } from '@/utils/date'
import { personLabel } from './DealRequests'

// 응답 shape 는 marketing.routes.ts sellerApp GET /deals 와 1:1.
export interface Deal {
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

export const who = (d: Deal) => personLabel({ handle: d.influencer_handle, name: d.influencer_name, id: d.influencer_id })
const canRespondTo = (d: Deal) => d.status === 'proposed' && (d.proposed_by === 'influencer' || d.proposed_by === 'code')
const canReview = (d: Deal) => d.requires_content_proof === 1 && d.proof_status === 'submitted'

export default function DealRow({ deal: d, busy, onRespond, onReview, onAdjust }: {
  deal: Deal
  busy: boolean
  onRespond: (action: 'accept' | 'reject') => void
  onReview: (action: 'approve' | 'reject') => void
  /** 저장이 됐으면 true — 그때 칸을 닫는다. */
  onAdjust: (pct: string) => Promise<boolean>
}) {
  const { t } = useTranslation()
  const [pct, setPct] = useState<string | null>(null)
  const answer = canRespondTo(d)
  const review = canReview(d)
  const waitingProof = d.requires_content_proof === 1 && d.status !== 'active'
  const state = answer ? t('seller.influencerDeals.proposedByInfluencer', { defaultValue: '상대가 신청' })
    : waitingProof && d.status !== 'rejected'
      ? (review ? t('seller.influencerDeals.proofSubmitted', { defaultValue: '올린 글을 확인해 주세요' })
        : d.proof_status === 'rejected' ? t('seller.influencerDeals.proofRejectedLabel', { defaultValue: '글을 다시 기다리는 중' })
          : t('seller.influencerDeals.proofPending', { defaultValue: '글 올리기를 기다리는 중' }))
      : d.status === 'active' ? t('seller.influencerDeals.statusActive', { defaultValue: '진행 중' })
        : d.status === 'rejected' ? t('seller.influencerDeals.statusRejected', { defaultValue: '거절됨' })
          : t('seller.influencerDeals.statusProposed', { defaultValue: '답 기다리는 중' })
  const save = async () => { if (pct !== null && await onAdjust(pct)) setPct(null) }
  const quiet = 'h-10 rounded-lg px-3 text-[13px] font-medium text-gray-600 hover:bg-gray-100 disabled:opacity-40'

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-medium text-ink">{who(d)}</p>
        <p className="truncate text-[13px] text-ink-soft">
          {state}
          {d.ends_at && `, ${formatKSTDate(d.ends_at)}${t('seller.influencerDeals.until', { defaultValue: '까지' })}`}
        </p>
        {d.message && answer && <p className="truncate text-[13px] text-ink">{d.message}</p>}
        {d.proof_url && waitingProof && (
          <a href={d.proof_url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[40px] items-center text-[13px] font-medium text-brand-text">
            {t('seller.influencerDeals.viewProof', { defaultValue: '올린 글 보기' })}
          </a>
        )}
      </div>
      {pct !== null ? (
        <div className="flex shrink-0 items-center gap-1">
          <input type="number" step="0.5" min="0.5" value={pct} autoFocus aria-label={t('seller.influencerDeals.commissionPct', { defaultValue: '소개비 (%)' })}
            onChange={(e) => setPct(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') void save(); if (e.key === 'Escape') setPct(null) }}
            className="h-10 w-16 rounded-lg border border-gray-300 px-2 text-right text-[15px] text-gray-900" />
          <span className="text-[13px] text-ink-soft">%</span>
          <button type="button" onClick={() => setPct(null)} className={quiet}>{t('seller.influencerDeals.cancel', { defaultValue: '취소' })}</button>
          <button type="button" disabled={busy} onClick={() => void save()} className="ur-btn ur-btn-md ur-btn-primary disabled:opacity-40">{t('common.save', { defaultValue: '저장' })}</button>
        </div>
      ) : (
        <>
          <span className="shrink-0 text-[15px] font-bold tabular-nums text-ink">{d.commission_pct}%</span>
          {(answer || review) ? (
            <div className="flex shrink-0 items-center gap-1">
              <button type="button" disabled={busy} onClick={() => (answer ? onRespond('reject') : onReview('reject'))} className={quiet}>
                {answer ? t('seller.influencerDeals.reject', { defaultValue: '거절' }) : t('seller.influencerDeals.rejectProof', { defaultValue: '돌려보내기' })}
              </button>
              <button type="button" disabled={busy} onClick={() => (answer ? onRespond('accept') : onReview('approve'))} className="ur-btn ur-btn-md ur-btn-primary disabled:opacity-40">
                {answer ? t('seller.influencerDeals.accept', { defaultValue: '수락' }) : t('seller.influencerDeals.approveProof', { defaultValue: '확인했어요' })}
              </button>
            </div>
          ) : d.status !== 'rejected' && (
            <button type="button" onClick={() => setPct(String(d.commission_pct))} className="h-10 shrink-0 rounded-lg px-2 text-[13px] font-medium text-brand-text hover:bg-gray-100">
              {t('seller.influencerDeals.adjustPct', { defaultValue: '바꾸기' })}
            </button>
          )}
        </>
      )}
    </li>
  )
}
