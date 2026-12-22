/**
 * 🙋 소개자 프로필 시트 — 매장이 소개할 사람을 고를 때 보는 카드 (2026-08-27 신설 · 2026-12-22 시트로)
 *
 * 매장은 이 프로필로 사람을 찾아 협업을 제안한다(`/api/influencer-discover/creators`). **본인이 켜야** 공개된다.
 * ⚠️ 여기 넣는 건 **공개 채널 주소**지 연락처가 아니다. 이메일·전화는 응답에도 안 담기고, 매장과의 연락은
 *   제안(플랫폼 안)으로만 이뤄진다.
 *
 * 🧹 2026-12-22: 종전엔 입력칸·칩 스무 개가 정산 화면 맨 아래에 **늘 펼쳐져** 있었다. 처음 한 번 채우는 폼이라
 *   정산 화면엔 한 줄(공개 중/비공개)만 두고, 누르면 아래에서 올라온다(정산 정보와 같은 손짓).
 */
import { useState } from 'react'
import api from '@/lib/api'
import { toast } from '@/hooks/useToast'
import { Plus, X } from 'lucide-react'
import { Select } from '@/components/ui/select'
import Sheet from '../user-profile/seller-section/Sheet'

type ChannelKind = 'instagram' | 'youtube' | 'blog' | 'tiktok' | 'other'
interface Channel { kind: ChannelKind; url: string; followers?: number | null }
export interface PublicProfile {
  is_open: 0 | 1
  intro: string | null
  channels: Channel[]
  categories: string[]
  regions: string[]
}
export interface ProfileOptions { categories: string[]; regions: string[] }

const KIND_LABEL: Record<ChannelKind, string> = {
  instagram: '인스타그램', youtube: '유튜브', blog: '블로그', tiktok: '틱톡', other: '기타',
}
const CAT_LABEL: Record<string, string> = {
  meal_voucher: '식사', beauty_voucher: '뷰티', stay_voucher: '숙박', home_voucher: '생활', etc_voucher: '기타',
}
const labelCls = 'mb-2 block text-[13px] font-medium text-gray-700 dark:text-gray-200'
const inputCls = 'h-12 w-full rounded-xl bg-gray-100 px-3 text-[15px] text-gray-900 outline-none placeholder:text-gray-400 focus:ring-2 focus:ring-brand/40 dark:bg-white/[0.06] dark:text-white'
const chipCls = (on: boolean) => `h-9 rounded-full px-3 text-[13px] font-medium ${on ? 'bg-brand text-white' : 'bg-gray-100 text-gray-700 dark:bg-white/[0.06] dark:text-gray-200'}`

export default function PublicProfileSheet({ profile, options, onClose, onSaved }: {
  profile: PublicProfile; options: ProfileOptions; onClose: () => void; onSaved: (p: PublicProfile) => void
}) {
  // 채널이 없으면 빈 칸 하나를 미리 연다 — '채널 추가'를 한 번 더 누르게 하지 않는다.
  const [p, setP] = useState<PublicProfile>(() => ({ ...profile, channels: profile.channels.length ? profile.channels : [{ kind: 'instagram', url: '', followers: null }] }))
  const [saving, setSaving] = useState(false)
  const patch = (v: Partial<PublicProfile>) => setP((cur) => ({ ...cur, ...v }))
  const patchChannel = (i: number, v: Partial<Channel>) => patch({ channels: p.channels.map((c, j) => (j === i ? { ...c, ...v } : c)) })
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])

  async function save() {
    setSaving(true)
    try {
      const body = { ...p, channels: p.channels.filter((c) => c.url.trim()) }
      const r = await api.put('/api/influencer-profile/me', body)
      if (!r.data?.success) { toast.error(r.data?.error || '저장하지 못했어요'); return }
      toast.success(body.is_open ? '저장했어요. 매장이 나를 찾을 수 있어요' : '저장했어요')
      onSaved({ ...body, ...(r.data.data || {}) })
      onClose()
    } catch (e) {
      toast.error((e as { response?: { data?: { error?: string } } })?.response?.data?.error || '저장하지 못했어요')
    } finally { setSaving(false) }
  }

  return (
    <Sheet title="소개자 프로필" onClose={onClose} footer={
      <button type="button" disabled={saving} onClick={save} className="h-12 w-full rounded-xl bg-brand text-[15px] font-bold text-white disabled:opacity-50">{saving ? '저장 중…' : '저장'}</button>
    }>
      <div className="space-y-5 px-5 pb-5">
        <label className="flex cursor-pointer items-center justify-between gap-3">
          <span className="min-w-0">
            <span className="block text-[15px] font-medium text-gray-900 dark:text-white">매장에 공개</span>
            <span className="mt-1 block text-[12px] text-gray-500 dark:text-gray-400">매장이 나를 찾아 협업을 제안해요. 연락처는 안 보여요.</span>
          </span>
          <input type="checkbox" checked={!!p.is_open} onChange={() => patch({ is_open: p.is_open ? 0 : 1 })} className="h-5 w-5 shrink-0 accent-brand" />
        </label>

        <div>
          <label className={labelCls} htmlFor="profile-intro">한 줄 소개</label>
          <input id="profile-intro" value={p.intro ?? ''} onChange={(e) => patch({ intro: e.target.value })} maxLength={200} placeholder="예) 성수동 카페를 주로 소개해요" className={inputCls} />
        </div>

        <div>
          <p className={labelCls}>내 채널</p>
          <div className="space-y-3">
            {p.channels.map((c, i) => (
              <div key={i} className="space-y-2">
                <div className="flex items-center gap-2">
                  <Select value={c.kind} onChange={(e) => patchChannel(i, { kind: e.target.value as ChannelKind })} aria-label="채널 종류" className={`${inputCls} flex-1`}>
                    {(Object.keys(KIND_LABEL) as ChannelKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
                  </Select>
                  <input value={c.followers ?? ''} onChange={(e) => { const n = e.target.value.replace(/\D/g, ''); patchChannel(i, { followers: n ? Number(n) : null }) }}
                    placeholder="팔로워 수" aria-label="팔로워 수" inputMode="numeric" className={`${inputCls} flex-1 tabular-nums`} />
                  {p.channels.length > 1 && (
                    <button type="button" onClick={() => patch({ channels: p.channels.filter((_, j) => j !== i) })} aria-label="채널 삭제" className="flex h-11 w-9 shrink-0 items-center justify-center text-gray-400">
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <input value={c.url} onChange={(e) => patchChannel(i, { url: e.target.value })} placeholder="https://" aria-label="채널 주소" inputMode="url" className={inputCls} />
              </div>
            ))}
          </div>
          {p.channels.length < 5 && (
            <button type="button" onClick={() => patch({ channels: [...p.channels, { kind: 'instagram', url: '', followers: null }] })}
              className="mt-2 inline-flex h-9 items-center gap-1 text-[13px] font-medium text-brand-text">
              <Plus className="h-4 w-4" aria-hidden="true" /> 채널 추가
            </button>
          )}
        </div>

        <div>
          <p className={labelCls}>주로 소개하는 분야</p>
          <div className="flex flex-wrap gap-2">
            {options.categories.map((k) => (
              <button key={k} type="button" aria-pressed={p.categories.includes(k)} onClick={() => patch({ categories: toggle(p.categories, k) })} className={chipCls(p.categories.includes(k))}>{CAT_LABEL[k] || k}</button>
            ))}
          </div>
        </div>

        <div>
          <p className={labelCls}>활동 지역</p>
          <div className="flex flex-wrap gap-2">
            {options.regions.map((r) => (
              <button key={r} type="button" aria-pressed={p.regions.includes(r)} onClick={() => patch({ regions: toggle(p.regions, r) })} className={chipCls(p.regions.includes(r))}>{r}</button>
            ))}
          </div>
        </div>
      </div>
    </Sheet>
  )
}
