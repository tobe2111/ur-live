/**
 * ✉️ 사람을 골라 소개비 제안 (2026-12-23, `SellerInfluencerDealsPage` 에서 나눔) — 고르기 · 몇 % · 보내기 셋만.
 *   만료일 · 메시지 · '글을 올린 뒤부터' 는 가끔 쓰는 것이라 '더 정하기' 에 접는다.
 */
import { useState } from 'react'
import { useTranslation } from '@/lib/i18n-lite'
import api from '@/lib/api'
import { toast } from '@/hooks/useToast'
import { DateInput } from '@/components/ui/date-input'
import Fold from '../owner-kit/Fold'
import InfluencerPicker from './InfluencerPicker'
import { personLabel } from './DealRequests'

const LABEL = 'mb-1 block text-[13px] font-medium text-gray-700'
const FIELD = 'w-full rounded-xl border border-gray-200 px-4 py-3 text-[15px] text-gray-900 placeholder:text-gray-400'

export default function ProposeForm({ headers, initialId, initialLabel, onDone }: {
  headers: Record<string, string>
  initialId: string
  initialLabel: string
  onDone: () => void
}) {
  const { t } = useTranslation()
  const [person, setPerson] = useState<{ id: string; label: string } | null>(initialId ? { id: initialId, label: initialLabel } : null)
  const [form, setForm] = useState({ commission_pct: '1.5', ends_at: '', message: '', requires_content_proof: false })
  const [sending, setSending] = useState(false)

  async function submit() {
    const pct = Number(form.commission_pct)
    if (!person || !/^[a-zA-Z0-9_\-:]{1,64}$/.test(person.id)) { toast.error(t('seller.influencerDeals.invalidId', { defaultValue: '소개해 줄 사람을 골라 주세요' })); return }
    if (!Number.isFinite(pct) || pct <= 0) { toast.error(t('seller.influencerDeals.invalidPct', { defaultValue: '소개비 % 를 확인해 주세요' })); return }
    setSending(true)
    try {
      const r = await api.post('/api/seller-marketing/deals/propose', {
        influencer_id: person.id,
        commission_pct: pct,
        ends_at: form.ends_at || undefined,
        message: form.message || undefined,
        requires_content_proof: form.requires_content_proof || undefined,
      }, { headers })
      if (r.data?.success) {
        toast.success(t('seller.influencerDeals.proposeSuccess', { defaultValue: '제안을 보냈어요. 수락하면 시작돼요' }))
        onDone()
      } else toast.error(r.data?.error || t('seller.influencerDeals.proposeFailed', { defaultValue: '제안을 보내지 못했어요' })) // 상한 초과 등 — 서버 문장 그대로
    } catch (err: any) {
      toast.error(err?.response?.data?.error || t('seller.influencerDeals.proposeFailed', { defaultValue: '제안을 보내지 못했어요' }))
    } finally { setSending(false) }
  }

  return (
    <div className="space-y-5">
      {person ? (
        <div className="flex min-h-[48px] items-center justify-between gap-3 rounded-xl bg-brand-tint px-4">
          <span className="min-w-0 truncate text-[15px] font-medium text-brand-text">{person.label}</span>
          <button type="button" onClick={() => setPerson(null)} className="h-10 shrink-0 text-[13px] font-medium text-brand-text">{t('seller.influencerDeals.pickOther', { defaultValue: '다른 사람' })}</button>
        </div>
      ) : (
        <InfluencerPicker selectedId="" headers={headers} onPick={(row) => setPerson({ id: String(row.user_id), label: personLabel({ ...row, id: row.user_id }) })} />
      )}
      <label className="block">
        <span className={LABEL}>{t('seller.influencerDeals.commissionPct', { defaultValue: '소개비 (%)' })}</span>
        <input type="number" inputMode="decimal" step="0.1" min="0.1" value={form.commission_pct} onChange={(e) => setForm((f) => ({ ...f, commission_pct: e.target.value }))} className={FIELD} />
      </label>
      <Fold title={t('seller.influencerDeals.foldMore', { defaultValue: '더 정하기' })} className="border-y border-rule">
        <div className="space-y-5">
          <label className="block">
            <span className={LABEL}>{t('seller.influencerDeals.endsAt', { defaultValue: '언제까지' })}</span>
            <DateInput type="datetime-local" value={form.ends_at} onChange={(e) => setForm((f) => ({ ...f, ends_at: e.target.value }))} className={FIELD} />
          </label>
          <label className="block">
            <span className={LABEL}>{t('seller.influencerDeals.message', { defaultValue: '한마디' })}</span>
            <textarea rows={2} value={form.message} onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))} className={FIELD} />
          </label>
          <label className="flex min-h-[44px] cursor-pointer items-center gap-3">
            <input type="checkbox" checked={form.requires_content_proof} onChange={(e) => setForm((f) => ({ ...f, requires_content_proof: e.target.checked }))} className="h-5 w-5 shrink-0 accent-brand" />
            <span className="text-[15px] text-gray-900">{t('seller.influencerDeals.proofGateLabel', { defaultValue: '글을 올리고 내가 확인한 뒤부터 적용' })}</span>
          </label>
        </div>
      </Fold>
      <button type="button" onClick={submit} disabled={sending || !person} className="ur-btn ur-btn-lg ur-btn-primary w-full disabled:opacity-50">
        {sending ? t('seller.influencerDeals.sending', { defaultValue: '보내는 중' }) : t('seller.influencerDeals.send', { defaultValue: '제안 보내기' })}
      </button>
    </div>
  )
}
