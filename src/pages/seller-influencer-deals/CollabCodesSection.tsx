/**
 * 🔑 협업 코드 — 매장(주인·운영자)이 인플루언서에게 줄 코드를 만든다 (2026-09-19 대표 확정 플로우 6·7번)
 *
 * 코드 하나 = "이 매장, 커미션 N%". 인플루언서가 마이페이지에 넣거나 링크(`/i/join/CODE`)를 탭하면
 * 딜이 활성된다. 코드는 여러 개 만들 수 있다(등급별 % 가 다를 때) — 입력 뒤 개별 조정은 딜 목록에서.
 *
 * 백엔드: `marketing/collab-codes.ts` (`/api/seller-marketing/codes`).
 * ⚠️ `/api/seller-marketing` 은 api 인터셉터가 토큰을 안 넣는다 — 부모가 headers 를 내려준다.
 */
import { useCallback, useEffect, useState } from 'react'
import api from '@/lib/api'
import { toast } from '@/hooks/useToast'
import { confirmDialog } from '@/components/ui/confirm-dialog'
import Fold from '../owner-kit/Fold'
import { copyText } from '@/lib/copy-text'

const LABEL = 'mb-1 block text-[13px] font-medium text-gray-700'
const FIELD = 'w-full rounded-xl border border-gray-200 px-4 py-3 text-[15px] text-gray-900 placeholder:text-gray-400'

interface CodeRow {
  code: string; display: string; join_url: string
  commission_pct: number | null; requires_approval: number; label: string | null
  created_at: string; expires_at: string | null; revoked_at: string | null
  use_count: number; max_uses: number | null
}

/** 링크(코드) 하나 만들기 — 소개비 % 만 정하면 된다. */
export function CodeForm({ headers, onDone }: { headers: Record<string, string>; onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({ commission_pct: '5', label: '', requires_approval: false, max_uses: '' })

  async function create() {
    const pct = Number(form.commission_pct)
    if (!Number.isFinite(pct) || pct <= 0) { toast.error('소개비 % 를 확인해 주세요'); return }
    setBusy(true)
    try {
      const r = await api.post('/api/seller-marketing/codes', {
        commission_pct: pct, label: form.label || undefined, requires_approval: form.requires_approval,
        max_uses: form.max_uses ? Number(form.max_uses) : undefined,
      }, { headers })
      if (!r.data?.success) throw new Error(r.data?.error)
      // 만든 다음에 할 일은 보내는 것 하나다 — 링크를 바로 복사해 둔다(못 해도 목록에 '링크 복사' 가 있다).
      const copied = await copyText(r.data.data.join_url).then(() => true, () => false)
      toast.success(copied ? '링크를 복사했어요. 소개할 사람에게 붙여 넣어 주세요' : '링크를 만들었어요')
      onDone()
    } catch (e: unknown) {
      const ax = e as { response?: { data?: { error?: string } }; message?: string }
      toast.error(ax.response?.data?.error || ax.message || '링크를 만들지 못했어요')
    } finally { setBusy(false) }
  }

  return (
    <div className="space-y-5">
      <label className="block">
        <span className={LABEL}>소개비 (%)</span>
        <input type="number" inputMode="decimal" step="0.5" min="0.5" max={90} value={form.commission_pct}
          onChange={(e) => setForm((f) => ({ ...f, commission_pct: e.target.value }))} className={FIELD} />
      </label>
      <Fold title="더 정하기" className="border-y border-rule">
        <div className="space-y-5">
          <label className="block">
            <span className={LABEL}>메모</span>
            <input value={form.label} maxLength={40} placeholder="예: 블로그용" onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))} className={FIELD} />
          </label>
          <label className="block">
            <span className={LABEL}>몇 명까지</span>
            <input type="number" inputMode="numeric" min="1" value={form.max_uses} placeholder="제한 없음" onChange={(e) => setForm((f) => ({ ...f, max_uses: e.target.value }))} className={FIELD} />
          </label>
          <label className="flex min-h-[44px] cursor-pointer items-center gap-3">
            <input type="checkbox" checked={form.requires_approval} onChange={(e) => setForm((f) => ({ ...f, requires_approval: e.target.checked }))} className="h-5 w-5 shrink-0 accent-brand" />
            <span className="text-[15px] text-gray-900">내가 수락해야 시작</span>
          </label>
        </div>
      </Fold>
      <button type="button" onClick={create} disabled={busy} className="ur-btn ur-btn-lg ur-btn-primary w-full disabled:opacity-50">
        {busy ? '만드는 중' : '링크 만들고 복사'}
      </button>
    </div>
  )
}

/** 보낸 링크들 — 아직 켜져 있는 것만. */
export default function CollabCodesSection({ headers, onCount }: {
  headers: Record<string, string>
  /** 살아 있는 코드 수 — 0 일 때만 부모가 순서 그림을 그린다. */
  onCount: (n: number) => void
}) {
  const [codes, setCodes] = useState<CodeRow[]>([])

  const load = useCallback(async () => {
    try {
      const r = await api.get('/api/seller-marketing/codes', { headers })
      if (r.data?.success) {
        const got: CodeRow[] = r.data.data.codes || []
        setCodes(got); onCount(got.filter((c) => !c.revoked_at).length)
      }
    } catch { /* 목록이 안 떠도 만들기는 된다 */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { void load() }, [load])

  async function revoke(c: CodeRow) {
    const ok = await confirmDialog({ message: `${c.display} 코드를 끌까요?\n\n이미 함께하는 사람은 그대로예요.`, danger: true })
    if (!ok) return
    try {
      const r = await api.post(`/api/seller-marketing/codes/${c.code}/revoke`, {}, { headers })
      if (!r.data?.success) throw new Error(r.data?.error)
      await load()
    } catch (e: unknown) {
      const ax = e as { response?: { data?: { error?: string } } }
      toast.error(ax.response?.data?.error || '코드를 끄지 못했어요')
    }
  }

  async function copy(text: string, what: string) {
    try { await copyText(text); toast.success(`${what}를 복사했어요`) } catch { toast.error('복사에 실패했어요') }
  }

  const live = codes.filter((c) => !c.revoked_at)
  if (live.length === 0) return null

  return (
    <section className="mt-6">
      <h2 className="text-[13px] font-medium text-ink-soft">보낸 링크</h2>
      <ul className="divide-y divide-rule">
        {live.map((c) => (
          <li key={c.code} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-bold tracking-wider text-ink">{c.display}</p>
              <p className="truncate text-[13px] text-ink-soft">
                {c.label ? `${c.label}, ` : ''}{c.use_count}{c.max_uses ? `/${c.max_uses}` : ''}명 씀{c.requires_approval ? ', 수락해야 시작' : ''}
              </p>
            </div>
            <span className="shrink-0 text-[15px] font-bold tabular-nums text-ink">{c.commission_pct}%</span>
            <div className="flex shrink-0 items-center">
              <button type="button" onClick={() => revoke(c)} className="h-10 rounded-lg px-3 text-[13px] font-medium text-gray-600 hover:bg-gray-100">끄기</button>
              <button type="button" onClick={() => copy(c.join_url, '링크')} className="ur-btn ur-btn-md ur-btn-primary">링크 복사</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
