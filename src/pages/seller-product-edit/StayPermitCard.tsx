/**
 * 🏨 숙소 영업신고 확인: 서류 종류 · 신고번호 · 사진 (2026-12-23). 규칙 SSOT `shared/stay-permit.ts`.
 * 확인이 끝나면 한 줄로 접힌다. 숙소 관리 맨 위에 두는 이유: 이게 끝나야 손님에게 보인다.
 */
import { useState, type ChangeEvent } from 'react'
import api from '@/lib/api'
import { toast } from '@/hooks/useToast'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { compressForDocument } from '@/lib/image-compress'
import { BUSINESS_CERT_MAX_FILE_BYTES } from '@/shared/upload-limits'
import { Select } from '@/components/ui/select'
import DocPhoto from '../seller-business-info/DocPhoto'
import { STAY_PERMIT_KINDS, stayPermitKindLabel, type StayPermitStatus } from '@/shared/stay-permit'

interface PermitView { status: StayPermitStatus; kind: string | null; permit_no: string; url: string; reason: string | null; on_sale: boolean }

const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('seller_token')}` } })
const errText = (e: unknown, fallback: string) => (e as { response?: { data?: { error?: string } } }).response?.data?.error || fallback

export default function StayPermitCard({ productId }: { productId: number }) {
  const q = useApiQuery<PermitView | null>(['seller', 'stay-permit', productId], `/api/seller/stays/${productId}/permit`, {
    select: (raw) => { const r = raw as { success?: boolean; data?: PermitView } | null; return r?.success ? r.data ?? null : null },
  })
  const [open, setOpen] = useState(false)
  const v = q.data
  if (q.isLoading) return null
  if (!v) return <div className="border-b border-rule pb-4 text-sm text-gray-600">영업신고 확인 상태를 불러오지 못했어요. <button type="button" onClick={() => q.refetch()} className="font-semibold text-brand-text">다시 불러오기</button></div>

  const waiting = v.status === 'pending' || v.status === 'verified'
  return (
    <div className="border-b border-rule pb-4" data-stay-permit={v.status}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-gray-900">
            {v.status === 'verified' ? '영업신고 확인 완료' : v.status === 'pending' ? '영업신고 확인 중' : '영업신고증을 올려 주세요'}
          </p>
          <p className="mt-0.5 text-[13px] text-gray-600">
            {v.status === 'verified' || v.status === 'pending' ? `${stayPermitKindLabel(v.kind)} ${v.permit_no}`
              : v.status === 'rejected' ? `다시 올려 주세요: ${v.reason || '서류를 확인할 수 없어요'}`
                : '숙소는 영업신고를 확인해야 판매할 수 있어요.'}
          </p>
          {!v.on_sale && <p className="mt-0.5 text-[13px] text-tone-bad">확인이 끝날 때까지 손님에게 보이지 않아요.</p>}
        </div>
        {waiting && !open && <button type="button" onClick={() => setOpen(true)} className="shrink-0 text-[13px] font-medium text-gray-500">다시 내기</button>}
      </div>
      {(!waiting || open) && <PermitForm productId={productId} initial={v} warnPause={v.status === 'verified'} onDone={() => { setOpen(false); q.refetch() }} />}
    </div>
  )
}

function PermitForm({ productId, initial, warnPause, onDone }: { productId: number; initial: PermitView; warnPause: boolean; onDone: () => void }) {
  const [kind, setKind] = useState(initial.kind || 'lodging')
  const [no, setNo] = useState(initial.permit_no)
  const [url, setUrl] = useState(initial.url)
  const [busy, setBusy] = useState(false)

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy(true)
    try {
      const prepared = await compressForDocument(file).catch(() => file)
      if (prepared.size > BUSINESS_CERT_MAX_FILE_BYTES) { toast.error('사진이 너무 커요. 다시 찍어 주세요'); return }
      const fd = new FormData()
      fd.append('file', prepared)
      const res = await fetch('/api/upload/business-cert', { method: 'POST', body: fd })
      const d = await res.json().catch(() => ({})) as { success?: boolean; error?: string; data?: { url: string } }
      if (d.success && d.data?.url) setUrl(d.data.url)
      else toast.error(d.error || '사진을 올리지 못했어요')
    } catch { toast.error('사진을 올리지 못했어요') } finally { setBusy(false) }
  }

  async function submit() {
    setBusy(true)
    try {
      await api.post(`/api/seller/stays/${productId}/permit`, { kind, permit_no: no, url }, auth())
      toast.success('서류를 냈어요. 확인되면 알려드릴게요')
      onDone()
    } catch (e) { toast.error(errText(e, '서류를 내지 못했어요')) } finally { setBusy(false) }
  }

  return (
    <div className="mt-3 max-w-md space-y-3">
      <label className="block">
        <span className="mb-1.5 block text-[13px] font-medium text-gray-700">서류 종류</span>
        <Select value={kind} onChange={(e) => setKind(e.target.value)} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[15px] text-gray-900">
          {STAY_PERMIT_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
        </Select>
      </label>
      <label className="block">
        <span className="mb-1.5 block text-[13px] font-medium text-gray-700">신고번호 (등록번호)</span>
        <input value={no} maxLength={60} onChange={(e) => setNo(e.target.value)} placeholder="서류 위쪽에 적힌 번호"
          className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[15px] text-gray-900" />
      </label>
      <DocPhoto label="영업신고증" url={url} busy={busy} onFile={onFile} />
      {warnPause && <p className="text-[13px] text-tone-bad">새 서류를 내면 다시 확인될 때까지 판매가 멈춰요.</p>}
      <button type="button" onClick={submit} disabled={busy || !url || no.trim().length < 3} className="ur-btn ur-btn-md ur-btn-primary w-full disabled:opacity-50">
        서류 내기
      </button>
    </div>
  )
}
