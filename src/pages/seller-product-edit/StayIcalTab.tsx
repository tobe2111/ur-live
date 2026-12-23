/** 🔗 숙소 관리 › 다른 예약 앱: 달력을 양쪽으로 연결한다 (2026-12-23). 규칙 `worker/utils/stay-ical.ts`. */
import { useState } from 'react'
import api from '@/lib/api'
import { toast } from '@/hooks/useToast'
import { confirmDialog } from '@/components/ui/confirm-dialog'
import { Select } from '@/components/ui/select'
import { DashboardLoading } from '@/components/dashboard'
import { formatKST } from '@/utils/date'
import { useStayIcal, type IcalRoom } from './useStayIcal'
import { copyText } from '@/lib/copy-text'

const APPS = ['에어비앤비', '야놀자', '여기어때', '아고다', '부킹닷컴', '네이버', '기타']
const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('seller_token')}` } })
const errText = (e: unknown, fallback: string) => (e as { response?: { data?: { error?: string } } }).response?.data?.error || fallback

export default function StayIcalTab({ productId }: { productId: number }) {
  const q = useStayIcal(productId)
  const [busy, setBusy] = useState(false)
  if (q.isLoading) return <DashboardLoading />
  if (!q.data) return <p className="text-sm text-gray-600">달력 연결을 불러오지 못했어요. <button type="button" onClick={() => q.refetch()} className="font-semibold text-brand-text">다시 불러오기</button></p>
  const rooms = q.data.rooms
  if (!rooms.length) return <p className="py-6 text-sm text-gray-500">먼저 객실 탭에서 객실을 추가하세요</p>
  const linked = rooms.some((r) => r.feeds.length > 0)

  async function refresh() {
    setBusy(true)
    try {
      const r = await api.put(`/api/seller/stays/${productId}/ical`, {}, auth())
      const d = r.data?.data as { checked: number; failed: number } | undefined
      if (d?.failed) toast.error(`${d.failed}개를 읽지 못했어요. 아래에서 이유를 확인해 주세요`)
      else toast.success(d?.checked ? '달력을 다시 읽었어요' : '방금 읽은 달력이에요')
      q.refetch()
    } catch (e) { toast.error(errText(e, '다시 읽지 못했어요')) } finally { setBusy(false) }
  }

  return (
    <div className="space-y-6" data-stay-ical>
      <div className="flex items-start justify-between gap-3">
        <p className="text-[13px] text-gray-600">다른 앱에도 같은 방을 올렸다면 달력을 서로 연결하세요. 한쪽에서 예약되면 다른 쪽 날짜가 막혀요.</p>
        {linked && <button type="button" onClick={refresh} disabled={busy} className="ur-btn ur-btn-sm ur-btn-secondary shrink-0 disabled:opacity-50">지금 다시 읽기</button>}
      </div>
      {rooms.map((r) => <RoomLink key={r.id} productId={productId} room={r} showName={rooms.length > 1} onChanged={() => q.refetch()} />)}
      <ul className="list-disc space-y-1 pl-4 text-[13px] text-gray-500">
        <li>유어딜은 약 10분마다, 그리고 손님이 결제하기 직전에 다시 읽어요.</li>
        <li>다른 앱이 유어딜 날짜를 가져가는 데는 몇 시간이 걸릴 수 있어요. 그 사이에는 날짜가 겹칠 수 있어요.</li>
        <li>에어비앤비와 야놀자처럼 다른 앱끼리는 그 앱에서 서로 연결해 주세요.</li>
      </ul>
    </div>
  )
}

function RoomLink({ productId, room, showName, onChanged }: { productId: number; room: IcalRoom; showName: boolean; onChanged: () => void }) {
  const [label, setLabel] = useState(APPS[0])
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)

  async function copy() {
    try { await copyText(room.export_url); toast.success('유어딜 달력 링크를 복사했어요') } catch { toast.error('복사하지 못했어요. 링크를 길게 눌러 복사해 주세요') }
  }
  async function add() {
    setBusy(true)
    try {
      const r = await api.post(`/api/seller/stays/${productId}/ical`, { room_id: room.id, label, url }, auth())
      toast.success(`${label} 달력을 연결했어요. 막힌 날 ${Number(r.data?.data?.nights ?? 0)}일`)
      setUrl('')
      onChanged()
    } catch (e) { toast.error(errText(e, '연결하지 못했어요')) } finally { setBusy(false) }
  }
  async function remove(id: number, name: string) {
    if (!(await confirmDialog(`${name} 연결을 끊을까요?\n${name}에서 예약된 날짜가 유어딜에서 다시 열려요.`))) return
    try { await api.delete(`/api/seller/stays/${productId}/ical/${id}`, auth()); toast.success('연결을 끊었어요'); onChanged() } catch (e) { toast.error(errText(e, '끊지 못했어요')) }
  }

  return (
    <section className="space-y-4 border-t border-rule pt-4" data-ical-room={room.id}>
      {showName && <h3 className="text-[15px] font-semibold text-gray-900">{room.name}</h3>}

      {room.feeds.length > 0 && (
        <ul className="divide-y divide-rule">
          {room.feeds.map((f) => (
            <li key={f.id} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-[15px] text-gray-900">{f.label} <span className="text-[13px] text-gray-500">{f.host}</span></p>
                {f.error
                  ? <p className="text-[13px] text-tone-bad">{f.error}. 전에 읽은 날짜는 그대로 막아 뒀어요.</p>
                  : <p className="text-[13px] text-gray-500">{f.last_ok_at ? `마지막 확인 ${formatKST(f.last_ok_at)}` : '아직 읽지 않았어요'}</p>}
              </div>
              <button type="button" onClick={() => remove(f.id, f.label)} className="shrink-0 text-[13px] font-medium text-gray-500">끊기</button>
            </li>
          ))}
        </ul>
      )}

      <div className="max-w-xl space-y-2">
        <p className="text-[13px] font-semibold text-gray-900">다른 앱의 예약을 유어딜로</p>
        <p className="text-[13px] text-gray-500">그 앱의 달력 설정에서 <b>달력 내보내기</b>(iCal) 링크를 복사해 붙여 넣으세요.</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Select value={label} onChange={(e) => setLabel(e.target.value)} aria-label="예약 앱" className="rounded-lg border border-gray-200 px-3 py-2 text-[15px] text-gray-900 sm:w-36">
            {APPS.map((a) => <option key={a} value={a}>{a}</option>)}
          </Select>
          <input value={url} onChange={(e) => setUrl(e.target.value)} inputMode="url" autoComplete="off" aria-label="달력 링크" placeholder="https://"
            className="min-w-0 flex-1 rounded-lg border border-gray-200 px-3 py-2 text-[15px] text-gray-900" />
          <button type="button" onClick={add} disabled={busy || !url.trim()} className="ur-btn ur-btn-md ur-btn-primary disabled:opacity-50">{busy ? '읽는 중' : '연결'}</button>
        </div>
      </div>

      <div className="max-w-xl space-y-2">
        <p className="text-[13px] font-semibold text-gray-900">유어딜의 예약을 다른 앱으로</p>
        <p className="text-[13px] text-gray-500">이 링크를 복사해 그 앱의 <b>달력 가져오기</b>에 붙여 넣으세요. 날짜만 전달되고 손님 정보는 없어요.</p>
        <div className="flex gap-2">
          <input readOnly value={room.export_url} aria-label="유어딜 달력 링크" onFocus={(e) => e.target.select()} className="min-w-0 flex-1 rounded-lg border border-gray-200 px-3 py-2 text-[13px] text-gray-700" />
          <button type="button" onClick={copy} className="ur-btn ur-btn-md ur-btn-secondary shrink-0">복사</button>
        </div>
      </div>
    </section>
  )
}
