/** 🗓️ 숙소 달력 — 객실별 날짜 가용·요금 덮어쓰기 (2026-11-03 `StayManagePanel` 에서 분리 — 파일 크기 래칫). */
import { useState } from 'react'
import { promptDialog } from '@/components/ui/confirm-dialog'
import { toast } from '@/hooks/useToast'
import api from '@/lib/api'
import { Calendar, Save, ChevronLeft, ChevronRight, Ban } from 'lucide-react'
import type { StayRoom, CalendarRow } from './StayManagePanel'
import { useStayIcal } from './useStayIcal'
import { dayPatchBody, type DayEdit } from './stay-calendar-edit'
import { isKrHoliday, krHolidaysFrom } from '@/shared/kr-holidays'
import { formatNumber } from '@/utils/format'

// ─── Calendar Tab ─────────────────────────────────────────────────────────
export default function CalendarTab({ productId, rooms, calendar, onChanged }: {
  productId: number; rooms: StayRoom[]; calendar: CalendarRow[]; onChanged: () => void
}) {
  const [activeRoomId, setActiveRoomId] = useState<number | null>(rooms[0]?.id || null)
  const [monthOffset, setMonthOffset] = useState(0)
  const [edits, setEdits] = useState<Record<string, DayEdit>>({})
  const [saving, setSaving] = useState(false)
  // 📱 2026-12-20 현정 보고 — 폰에는 우클릭이 없어 날짜를 막을 수 없었다. 이제 날짜를 **눌러 고르고**(여러 날 가능)
  // 달력 아래 버튼으로 막기·풀기·가격·잔여 수를 바꾼다. PC·폰이 같은 방법이다.
  const [selected, setSelected] = useState<string[]>([])
  // 🔗 다른 예약 앱에서 찬 날. 여기서 풀 수 없고(그 앱의 예약이다) 보여 주기만 한다.
  const external = useStayIcal(productId).data?.blocks ?? []

  if (rooms.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-dashed border-gray-300 p-12 text-center">
        <Calendar className="w-10 h-10 text-gray-300 mx-auto mb-3" />
        <p className="text-sm text-gray-500">먼저 '객실' 탭에서 객실을 추가하세요</p>
      </div>
    )
  }

  const room = rooms.find((r) => r.id === activeRoomId) || rooms[0]
  const today = new Date()
  const baseMonth = new Date(today.getFullYear(), today.getMonth() + monthOffset, 1)

  // 해당 월 calendar row 인덱싱.
  const calMap = new Map<string, CalendarRow>()
  calendar.filter((c) => c.room_id === room.id).forEach((c) => calMap.set(c.stay_date, c))

  const extBy = new Map<string, string[]>()
  external.filter((b) => b.room_id === room.id).forEach((b) => extBy.set(b.stay_date, [...(extBy.get(b.stay_date) ?? []), b.label]))

  function priceFor(date: Date): number {
    const dow = date.getDay()
    const isWeekend = dow === 5 || dow === 6
    return isWeekend ? room.base_price_weekend : room.base_price_weekday
  }

  function effectiveFor(date: Date) {
    const ds = localYmd(date)
    const cal = calMap.get(ds)
    const edit = edits[ds]
    return {
      ds,
      available_count: edit?.available_count ?? cal?.available_count ?? room.total_inventory,
      price_override: edit?.price_override !== undefined ? edit.price_override : (cal?.price_override ?? null),
      is_blocked: edit?.is_blocked ?? (cal?.is_blocked === 1),
      hasEdit: !!edit,
    }
  }

  function updateDay(ds: string, patch: DayEdit) {
    setEdits((e) => ({ ...e, [ds]: { ...e[ds], ...patch } }))
  }

  async function saveBulk() {
    if (Object.keys(edits).length === 0) { toast.error('변경 사항 없음'); return }
    setSaving(true)
    try {
      const token = localStorage.getItem('seller_token')
      const dates = Object.entries(edits).map(([date, e]) => dayPatchBody(date, e))
      const res = await api.put(`/api/seller/stays/${productId}/calendar`,
        { room_id: room.id, dates },
        { headers: { Authorization: `Bearer ${token}` } })
      if (res.data?.success) {
        const capped = Number(res.data.data?.capped) || 0
        toast.success(capped ? `저장했어요. ${capped}일은 이미 예약된 방을 빼고 남겼어요` : `${dates.length}일 저장됨`)
        setEdits({})
        onChanged()
      }
    } catch (err: unknown) {
      const ax = err as { response?: { data?: { error?: string } } }
      toast.error(ax.response?.data?.error || '저장 실패')
    } finally { setSaving(false) }
  }

  async function applyBulkInventory() {
    const v = (await promptDialog({ message: `이번 달 모든 날짜에 적용할 잔여 객실 수 (현재 재고 ${room.total_inventory}):`, prompt: { defaultValue: String(room.total_inventory) } }))
    if (v === null) return
    const n = Number(v)
    if (!Number.isFinite(n) || n < 0) { toast.error('숫자 입력 필요'); return }
    const daysInMonth = new Date(baseMonth.getFullYear(), baseMonth.getMonth() + 1, 0).getDate()
    const next: typeof edits = { ...edits }
    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(baseMonth.getFullYear(), baseMonth.getMonth(), d)
      if (date < new Date(today.toDateString())) continue
      const ds = localYmd(date)
      next[ds] = { ...next[ds], available_count: n }
    }
    setEdits(next)
  }

  // 🎌 앞으로의 공휴일에 공휴일 가격을 넣는다(비워 뒀으면 주말 가격). 이미 가격을 정한 날은 두고, 저장은 사장님이 누른다.
  const holidayPrice = room.base_price_holiday ?? room.base_price_weekend
  const holidays = krHolidaysFrom(localYmd(today)).filter((ds) => {
    const [y, m, d] = ds.split('-').map(Number)
    const day = new Date(y, m - 1, d)
    return effectiveFor(day).price_override == null && priceFor(day) !== holidayPrice
  })
  function applyHolidayPrice() {
    holidays.forEach((ds) => updateDay(ds, { price_override: holidayPrice }))
    toast.success(`공휴일 ${holidays.length}일에 ${formatNumber(holidayPrice)}원을 넣었어요. 저장을 눌러 주세요`)
  }

  // 📱 고른 날짜에 한꺼번에 적용 — 저장 전까지는 미저장(edits)으로만 쌓인다.
  function blockSelected() {
    selected.forEach((ds) => updateDay(ds, { is_blocked: true }))
    setSelected([])
  }
  function unblockSelected() {
    // 막힌 날은 막힘만 푼다. 남은 수가 0 이라 닫힌 날만 다시 채운다(예약된 방은 서버가 뺀다).
    selected.forEach((ds) => updateDay(ds, calMap.get(ds)?.is_blocked === 1 || edits[ds]?.is_blocked ? { is_blocked: false } : { is_blocked: false, available_count: room.total_inventory }))
    setSelected([])
  }
  async function priceSelected() {
    const v = await promptDialog({ message: `${selected.length}일의 1박 가격 (비우면 기본 가격으로 되돌림):`, prompt: { defaultValue: '' } })
    if (v === null) return
    if (v.trim() === '') { selected.forEach((ds) => updateDay(ds, { price_override: null })); setSelected([]); return }
    const n = Number(v.replace(/[,\s원]/g, ''))
    if (!Number.isFinite(n) || n < 0) { toast.error('숫자로 입력해 주세요'); return }
    selected.forEach((ds) => updateDay(ds, { price_override: n }))
    setSelected([])
  }
  async function countSelected() {
    const v = await promptDialog({ message: `${selected.length}일의 남은 객실 수 (전체 ${room.total_inventory}개):`, prompt: { defaultValue: String(room.total_inventory) } })
    if (v === null) return
    const n = Number(v)
    if (!Number.isInteger(n) || n < 0) { toast.error('0 이상의 숫자로 입력해 주세요'); return }
    selected.forEach((ds) => updateDay(ds, { available_count: n }))
    setSelected([])
  }

  // 캘린더 그리드 (월별).
  const daysInMonth = new Date(baseMonth.getFullYear(), baseMonth.getMonth() + 1, 0).getDate()
  const firstDow = baseMonth.getDay()
  const cells: (Date | null)[] = []
  for (let i = 0; i < firstDow; i++) cells.push(null)
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(baseMonth.getFullYear(), baseMonth.getMonth(), d))

  return (
    <div className="space-y-4">
      {/* Room selector */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {rooms.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => { setActiveRoomId(r.id); setEdits({}); setSelected([]) }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
              activeRoomId === r.id ? 'bg-brand-tint text-brand-text' : 'bg-white text-gray-700 border border-gray-200 hover:border-gray-300'
            }`}
          >
            {r.name} (재고 {r.total_inventory})
          </button>
        ))}
      </div>

      {/* Month navigation + actions */}
      <div className="flex items-center justify-between bg-white rounded-xl border border-gray-200 p-3">
        <button type="button" onClick={() => { setMonthOffset((o) => o - 1); setSelected([]) }} disabled={monthOffset <= 0} className="p-1.5 rounded hover:bg-gray-100 disabled:opacity-30">
          <ChevronLeft className="w-4 h-4" />
        </button>
        <p className="text-sm font-bold text-gray-900">
          {baseMonth.getFullYear()}년 {baseMonth.getMonth() + 1}월
          {Object.keys(edits).length > 0 && <span className="text-xs text-gray-700 ml-2">· 미저장 {Object.keys(edits).length}일</span>}
        </p>
        <button type="button" onClick={() => { setMonthOffset((o) => o + 1); setSelected([]) }} className="p-1.5 rounded hover:bg-gray-100">
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={applyBulkInventory} className="ur-btn ur-btn-sm ur-btn-secondary">
          이번 달 재고
        </button>
        {holidays.length > 0 && (
          <button type="button" onClick={applyHolidayPrice} className="ur-btn ur-btn-sm ur-btn-secondary">공휴일 가격</button>
        )}
        <button type="button" onClick={saveBulk} disabled={saving || Object.keys(edits).length === 0} className="ur-btn ur-btn-sm ur-btn-primary ml-auto disabled:opacity-50 inline-flex items-center gap-1">
          <Save className="w-3 h-3" /> {saving ? '저장 중...' : Object.keys(edits).length > 0 ? `${Object.keys(edits).length}일 저장` : '저장'}
        </button>
      </div>

      {/* Calendar grid */}
      <div className="bg-white rounded-xl border border-gray-200 p-3">
        <div className="grid grid-cols-7 gap-1 mb-2">
          {['일', '월', '화', '수', '목', '금', '토'].map((d) => (
            <div key={d} className="text-center text-[11px] font-bold text-gray-500">{d}</div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {cells.map((cell, i) => {
            if (!cell) return <div key={i} className="aspect-[3/4]" />
            const past = cell < new Date(today.toDateString())
            const eff = effectiveFor(cell)
            const price = eff.price_override ?? priceFor(cell)
            const isWeekend = cell.getDay() === 5 || cell.getDay() === 6 || isKrHoliday(eff.ds)
            const isSelected = selected.includes(eff.ds)
            const ext = extBy.get(eff.ds) ?? []
            const left = eff.available_count - ext.length
            return (
              <button
                key={i}
                type="button"
                disabled={past}
                aria-pressed={isSelected}
                onClick={() => {
                  if (past) return
                  setSelected((cur) => cur.includes(eff.ds) ? cur.filter((d) => d !== eff.ds) : [...cur, eff.ds])
                }}
                className={`aspect-[3/4] rounded-lg text-left p-1 border transition-all ${
                  past ? 'bg-gray-50 border-gray-100 text-gray-300 cursor-not-allowed' :
                  isSelected ? 'bg-brand-tint border-brand ring-1 ring-brand' :
                  eff.is_blocked ? 'bg-white border-rule hover:bg-gray-100' :
                  eff.hasEdit ? 'bg-white border-rule hover:bg-gray-100' :
                  'bg-white border-gray-200 hover:border-rule'
                }`}
              >
                <p className={`text-[10px] font-bold ${isWeekend && !past && !eff.is_blocked ? 'text-tone-warn' : ''}`}>{cell.getDate()}</p>
                {!past && (
                  <>
                    {eff.is_blocked ? (
                      <div className="text-[8px] font-bold text-tone-bad mt-1">차단</div>
                    ) : ext.length > 0 && left <= 0 ? (
                      <div className="mt-1 break-keep text-[8px] font-bold text-gray-600" title={ext.join(', ')}>{ext[0]}</div>
                    ) : (
                      <>
                        <p className="text-[8px] text-gray-600 mt-0.5">잔 {left}</p>
                        <p className="text-[9px] font-bold text-gray-900">{(price / 10000).toFixed(1).replace('.0', '')}만</p>
                      </>
                    )}
                  </>
                )}
              </button>
            )
          })}
        </div>
        {selected.length === 0 ? (
          <p className="text-[12px] text-gray-500 mt-2 px-1">
            날짜를 눌러 고르세요. 여러 날을 한 번에 고를 수 있어요.
          </p>
        ) : (
          <div className="mt-3 border-t border-gray-100 pt-3">
            <p className="text-[12px] font-semibold text-gray-900 mb-2">
              {selected.length === 1 ? selected[0] : `${selected.length}일 고름`}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={blockSelected} className="ur-btn ur-btn-sm ur-btn-secondary inline-flex items-center justify-center gap-1">
                <Ban className="w-3 h-3" /> 막기
              </button>
              <button type="button" onClick={unblockSelected} className="ur-btn ur-btn-sm ur-btn-secondary">
                막기 풀기
              </button>
              <button type="button" onClick={priceSelected} className="ur-btn ur-btn-sm ur-btn-secondary">
                가격 바꾸기
              </button>
              <button type="button" onClick={countSelected} className="ur-btn ur-btn-sm ur-btn-secondary">
                남은 객실 수
              </button>
            </div>
            <button type="button" onClick={() => setSelected([])} className="mt-2 text-[12px] text-gray-500 underline">
              고른 날짜 지우기
            </button>
          </div>
        )}
        {extBy.size > 0 && <p className="text-[12px] text-gray-500 mt-2 px-1">예약 앱 이름이 적힌 날은 그 앱에서 이미 예약됐거나 막힌 날이에요. 그 앱에서 풀면 여기서도 풀려요.</p>}
        <p className="text-[12px] text-gray-500 mt-2 px-1">바꾼 뒤 위의 <b>저장</b>을 눌러야 손님 화면에 반영돼요.</p>
      </div>
    </div>
  )
}

/**
 * 달력 칸(브라우저 현지 자정)의 날짜 문자열. 🩸 2026-12-20: 종전 `toISOString().slice(0,10)` 은 UTC 로 바꿔 자르므로
 * 한국(+9)에서는 **하루 전 날짜**가 됐다 — 12/25 를 막으면 12/24 가 막히고 12/25 손님 예약은 열려 있었다(플레이가비, 이중 예약 위험).
 */
export function localYmd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
