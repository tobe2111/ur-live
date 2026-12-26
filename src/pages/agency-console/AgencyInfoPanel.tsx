import { useEffect, useState } from 'react'
import { noEnterSubmit } from '@/lib/no-enter-submit'
import { toast } from '@/hooks/useToast'
import { Field, panelInputCls } from './AgencyAuthShell'
import { agencyRequest, type AgencyInfo } from './agency-api'
import { AgencyAvatarField } from './AgencyAvatarField'
import { formatBizNo } from '@/utils/format-kr' // 🔢 사업자등록번호 000-00-00000 자동 하이픈(2026-11-03 대표 — 모든 입력란)

/** 에이전시 정보(관리자만) — 이름·사업자등록번호. */
export function AgencyInfoPanel({ agency, onSaved, bare = false }: { agency: AgencyInfo; onSaved: () => void; bare?: boolean }) {
  const [name, setName] = useState(agency.name)
  const [bizNo, setBizNo] = useState(agency.businessNumber || '')
  const [busy, setBusy] = useState(false)

  // 서버에서 새 값이 오면 따라간다(편집 중이 아닐 때만 — 입력을 덮어쓰지 않게).
  useEffect(() => { if (!busy) { setName(agency.name); setBizNo(agency.businessNumber || '') } }, [agency.name, agency.businessNumber]) // eslint-disable-line react-hooks/exhaustive-deps

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    if (!name.trim()) { toast.error('에이전시 이름을 적어 주세요.'); return } // 접힌 칸이라 `required` 를 쓰지 않는다(Fold 머리말)
    setBusy(true)
    const body: Record<string, string> = { name }
    if (agency.kind === 'business') body.business_number = bizNo
    const r = await agencyRequest('/account', { method: 'PATCH', body })
    setBusy(false)
    if (!r.ok) { toast.error(r.data.error || '저장하지 못했어요.'); return }
    toast.success(r.data.message || '저장했어요.')
    onSaved()
  }

  return (
    <section className={bare ? '' : 'mt-8'}>
      {!bare && <h2 className="text-[16px] font-semibold text-gray-500 dark:text-gray-400">에이전시 정보</h2>}
      <form onSubmit={save} onKeyDown={noEnterSubmit} className={`${bare ? '' : 'mt-3 '}flex flex-col gap-5${bare ? '' : ' rounded-2xl bg-surface p-6'}`}>
        <AgencyAvatarField agency={agency} onSaved={onSaved} />
        <Field label="에이전시 이름">
          <input maxLength={60} value={name} onChange={(e) => setName(e.target.value)} disabled={busy} className={panelInputCls} />
        </Field>
        {agency.kind === 'business' ? (
          <Field label="사업자등록번호">
            <input inputMode="numeric" value={bizNo} onChange={(e) => setBizNo(formatBizNo(e.target.value))} maxLength={12} disabled={busy} className={panelInputCls} />
          </Field>
        ) : (
          <p className="text-[13px] text-gray-500 dark:text-gray-400">개인 에이전시예요. 정산 때 3.3% 원천징수 후 지급돼요.</p>
        )}
        <button type="submit" disabled={busy} className="h-12 w-full rounded-xl bg-brand px-5 text-[15px] font-medium text-white disabled:opacity-50">
          {busy ? '저장하는 중…' : '저장'}
        </button>
      </form>
    </section>
  )
}
