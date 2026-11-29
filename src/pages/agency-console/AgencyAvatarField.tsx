/**
 * 🖼️ 에이전시 프로필 사진 바꾸기 (2026-11-29 — 대표 *"응 만들어줘"*). '에이전시 정보'(관리자 전용) 맨 위에 붙는다.
 * 사진은 올리기 전에 폰에서 줄인다(`compressForThumbnail` — 0.3MB · 1024px) → `POST /api/agency-console/avatar`(바이트 본문).
 * 올린 뒤 `onSaved()` 가 `/me` 를 다시 읽고, 그 응답이 저장된 프로필을 갱신해 마이 머리에도 바로 보인다.
 */
import { useRef, useState } from 'react'
import { toast } from '@/hooks/useToast'
import AgencyAvatar from './AgencyAvatar'
import { readAgencyToken, type AgencyInfo } from './agency-api'

async function send(method: 'POST' | 'DELETE', body?: Blob): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch('/api/agency-console/avatar', {
      method,
      headers: { Authorization: `Bearer ${readAgencyToken()}`, Accept: 'application/json', ...(body ? { 'Content-Type': body.type || 'application/octet-stream' } : {}) },
      body, credentials: 'omit',
    })
    const data = await res.json().catch(() => ({})) as { success?: boolean; error?: string }
    return { ok: res.ok && !!data.success, error: data.error }
  } catch { return { ok: false } }
}

export function AgencyAvatarField({ agency, onSaved }: { agency: AgencyInfo; onSaved: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  async function pick(file: File | undefined) {
    if (!file || busy) return
    setBusy(true)
    try {
      const { compressForThumbnail } = await import('@/lib/image-compress') // 큰 압축 라이브러리는 누를 때만 받는다
      const small = await compressForThumbnail(file).catch(() => file)
      const r = await send('POST', small)
      if (!r.ok) { toast.error(r.error || '사진을 올리지 못했어요.'); return }
      toast.success('프로필 사진을 바꿨어요.')
      onSaved()
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  async function remove() {
    if (busy) return
    setBusy(true)
    const r = await send('DELETE')
    setBusy(false)
    if (!r.ok) { toast.error(r.error || '사진을 내리지 못했어요.'); return }
    toast.success('프로필 사진을 내렸어요.')
    onSaved()
  }

  return (
    <div className="flex items-center gap-4" data-agency-avatar-field>
      <AgencyAvatar name={agency.name} url={agency.avatarUrl} size={64} />
      <div className="flex flex-col gap-1">
        <span className="text-[13px] font-medium text-gray-700 dark:text-gray-200">프로필 사진</span>
        <div className="flex gap-3 text-[13px] font-medium">
          <button type="button" disabled={busy} onClick={() => input.current?.click()} className="text-brand-text disabled:opacity-50">
            {busy ? '올리는 중…' : agency.avatarUrl ? '바꾸기' : '사진 올리기'}
          </button>
          {agency.avatarUrl && (
            <button type="button" disabled={busy} onClick={() => { void remove() }} className="text-gray-500 dark:text-gray-400 disabled:opacity-50">내리기</button>
          )}
        </div>
        <span className="text-[12px] text-gray-500 dark:text-gray-400">매장 초대 링크와 마이에 보여요.</span>
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
        onChange={(e) => { void pick(e.target.files?.[0]) }} />
    </div>
  )
}
