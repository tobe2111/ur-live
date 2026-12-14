/**
 * 🔌 어드민 — 외부 공급처 (2026-12-14 대표 *"응 해줘봐"*).
 *
 * 공급처(첫 번째 = 온다 숙박)에서 받아 둔 숙소와 날짜별 최저가를 본다. 손님 화면과 무관하다 —
 * 가짜 데이터(계약 전)는 여기서만 보인다(가드 `external-supply-onda-2026-12-14.test.ts`).
 * API: `worker/../admin-external-supply.routes.ts`.
 */
import { useCallback, useEffect, useState } from 'react'
import AdminLayout from '@/components/AdminLayout'
import { DashboardPageHeader } from '@/components/dashboard'
import api from '@/lib/api'
import { toast } from '@/hooks/useToast'
import { formatNumber, formatWon, kstShort } from '@/utils/format'

interface Supplier {
  id: string; label: string; category: string
  usage: string; stock: string; refundPolicy: string; stage: string
  mode: 'mock' | 'live'
  listings: Record<string, number>
}
interface Row {
  external_id: string; name: string; kind: string | null; region: string | null; city: string | null
  source_mode: string; synced_at: string; min_price: number | null; min_price_date: string | null; price_days: number
}
interface Detail {
  name: string; address: string | null; checkin: string | null; checkout: string | null; image_url: string | null
  detail: { refundText?: string | null; refundTable?: Record<string, number> | null; description?: string | null } | null
  prices: Array<{ date: string; lowest_price: number }>
}

const USAGE_LABEL: Record<string, string> = {
  store_scan: '사장님 QR 스캔', supplier_confirms: '공급처가 알려줌', auto_after_date: '이용일 지나면 자동',
}
const SIDE_LABEL: Record<string, string> = { urdeal: '유어딜', supplier: '공급처' }
const STAGE_LABEL: Record<string, string> = { content: '1단계 · 정보 받아 두기', search: '2단계 · 손님 노출', booking: '3단계 · 예약' }
const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토']

export default function AdminExternalSupplyPage() {
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [active, setActive] = useState('onda')
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const [detail, setDetail] = useState<Detail | null>(null)

  const loadSuppliers = useCallback(async () => {
    try {
      const r = await api.get('/api/admin/external-supply')
      if (r.data?.success) setSuppliers(r.data.data.suppliers || [])
    } catch { toast.error('공급처 정보를 불러오지 못했습니다') }
  }, [])
  const loadRows = useCallback(async () => {
    setLoading(true)
    try {
      const r = await api.get(`/api/admin/external-supply/${active}/listings?limit=100`)
      if (r.data?.success) setRows(r.data.data.rows || [])
    } catch { toast.error('받아 둔 상품을 불러오지 못했습니다') } finally { setLoading(false) }
  }, [active])
  useEffect(() => { loadSuppliers() }, [loadSuppliers])
  useEffect(() => { loadRows() }, [loadRows])

  async function openDetail(id: string) {
    if (openId === id) { setOpenId(null); setDetail(null); return }
    setOpenId(id); setDetail(null)
    try {
      const r = await api.get(`/api/admin/external-supply/${active}/listings/${encodeURIComponent(id)}`)
      if (r.data?.success) setDetail(r.data.data)
    } catch { toast.error('상세를 불러오지 못했습니다') }
  }

  /** nextOffset 이 없을 때까지 이어서 받는다(한 번에 최대 15곳). */
  async function runSync() {
    setSyncing(true)
    let offset = 0, saved = 0, failed = 0, rounds = 0
    try {
      while (rounds < 40) {
        rounds++
        const r = await api.post(`/api/admin/external-supply/${active}/sync?offset=${offset}&limit=15&days=60`, {})
        const d = r.data?.data
        if (!r.data?.success || !d) { toast.error(r.data?.error || '받아 오기 실패'); break }
        saved += d.saved; failed += d.failed?.length || 0
        if (d.nextOffset == null) break
        offset = d.nextOffset
      }
      toast.success(`받아 오기 완료 — 저장 ${formatNumber(saved)}곳${failed ? ` · 실패 ${formatNumber(failed)}곳` : ''}`)
    } catch { toast.error('받아 오기 실패') } finally {
      setSyncing(false)
      await Promise.all([loadSuppliers(), loadRows()])
    }
  }

  const s = suppliers.find((x) => x.id === active)

  return (
    <AdminLayout title="외부 공급처">
      <div className="p-4 lg:p-6 max-w-7xl mx-auto">
        <DashboardPageHeader title="외부 공급처" subtitle="바깥 회사에서 받아 오는 상품(첫 공급처: 온다 숙박). 손님 화면에는 아직 안 보입니다." />

        {suppliers.length > 1 && (
          <div className="flex gap-2 mb-4">
            {suppliers.map((x) => (
              <button key={x.id} onClick={() => { setActive(x.id); setOpenId(null) }}
                className={`ur-btn ur-btn-sm ${active === x.id ? 'ur-btn-primary' : 'ur-btn-secondary'}`}>{x.label}</button>
            ))}
          </div>
        )}

        {s && (
          <div className="rounded-xl border border-gray-200 bg-white p-4 mb-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="text-base font-semibold text-gray-900">{s.label}</div>
              <span className={`text-[11px] px-1.5 py-0.5 rounded ${s.mode === 'live' ? 'bg-tone-ok-bg text-tone-ok' : 'bg-tone-warn-bg text-tone-warn'}`}>
                {s.mode === 'live' ? '실제 연결' : '가짜 데이터(계약 전)'}
              </span>
              <span className="text-xs text-gray-500">{STAGE_LABEL[s.stage] || s.stage}</span>
              <div className="grow" />
              <button onClick={runSync} disabled={syncing} className="ur-btn ur-btn-md ur-btn-primary disabled:opacity-50">
                {syncing ? '받아 오는 중…' : '지금 받아 오기'}
              </button>
            </div>
            <div className="mt-3 grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
              <div><div className="text-xs text-gray-500">사용 처리</div><div className="text-gray-900">{USAGE_LABEL[s.usage] || s.usage}</div></div>
              <div><div className="text-xs text-gray-500">남은 수량</div><div className="text-gray-900">{SIDE_LABEL[s.stock] || s.stock}</div></div>
              <div><div className="text-xs text-gray-500">환불 규정</div><div className="text-gray-900">{SIDE_LABEL[s.refundPolicy] || s.refundPolicy}</div></div>
              <div><div className="text-xs text-gray-500">받아 둔 상품</div><div className="text-gray-900">
                {formatNumber((s.listings.live || 0) + (s.listings.mock || 0))}곳
                {s.listings.mock ? <span className="text-xs text-gray-400"> (가짜 {formatNumber(s.listings.mock)})</span> : null}
              </div></div>
            </div>
          </div>
        )}

        <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-gray-500 text-xs">
                <tr>
                  <th className="text-left px-3 py-2 font-medium">상품</th>
                  <th className="text-left px-3 py-2 font-medium">지역</th>
                  <th className="text-right px-3 py-2 font-medium">오늘 이후 최저가</th>
                  <th className="text-right px-3 py-2 font-medium">가격 날짜 수</th>
                  <th className="text-left px-3 py-2 font-medium">받은 시각</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {loading ? (
                  <tr><td colSpan={5} className="px-3 py-8 text-center text-gray-400">불러오는 중…</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={5} className="px-3 py-8 text-center text-gray-400">받아 둔 상품이 없습니다. '지금 받아 오기'를 누르세요.</td></tr>
                ) : rows.map((r) => (
                  <RowView key={r.external_id} r={r} open={openId === r.external_id} detail={openId === r.external_id ? detail : null} onToggle={() => openDetail(r.external_id)} />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </AdminLayout>
  )
}

function RowView({ r, open, detail, onToggle }: { r: Row; open: boolean; detail: Detail | null; onToggle: () => void }) {
  return (
    <>
      <tr onClick={onToggle} className="cursor-pointer hover:bg-gray-50">
        <td className="px-3 py-2 text-gray-900">
          {r.name}
          <div className="text-[11px] text-gray-400">{[r.kind, r.source_mode === 'mock' ? '가짜' : null].filter(Boolean).join(' · ')}</div>
        </td>
        <td className="px-3 py-2 text-gray-600">{[r.region, r.city].filter(Boolean).join(' ') || '—'}</td>
        <td className="px-3 py-2 text-right text-gray-900">
          {r.min_price != null ? formatWon(r.min_price) : '—'}
          {r.min_price_date && <div className="text-[11px] text-gray-400">{r.min_price_date}</div>}
        </td>
        <td className="px-3 py-2 text-right text-gray-600">{formatNumber(r.price_days)}</td>
        <td className="px-3 py-2 text-gray-500 text-xs">{kstShort(r.synced_at)}</td>
      </tr>
      {open && (
        <tr>
          <td colSpan={5} className="px-3 py-3 bg-gray-50">
            {!detail ? <div className="text-gray-400 text-sm">불러오는 중…</div> : <DetailView d={detail} />}
          </td>
        </tr>
      )}
    </>
  )
}

function DetailView({ d }: { d: Detail }) {
  const table = d.detail?.refundTable
  return (
    <div className="space-y-3 text-sm">
      <div className="text-gray-600">
        {[d.address, d.checkin && `체크인 ${d.checkin.slice(0, 5)}`, d.checkout && `체크아웃 ${d.checkout.slice(0, 5)}`].filter(Boolean).join(' · ') || '주소 정보 없음'}
      </div>
      <div>
        <div className="text-xs text-gray-500 mb-1">날짜별 최저가</div>
        {d.prices.length === 0 ? <div className="text-gray-400">가격 없음</div> : (
          <div className="grid grid-cols-4 sm:grid-cols-7 gap-1">
            {d.prices.map((p) => {
              const dow = new Date(`${p.date}T00:00:00Z`).getUTCDay()
              return (
                <div key={p.date} className="rounded border border-gray-200 bg-white px-2 py-1">
                  <div className={`text-[11px] ${dow === 0 || dow === 6 ? 'text-tone-warn' : 'text-gray-400'}`}>{p.date.slice(5)} ({WEEKDAY[dow]})</div>
                  <div className="text-gray-900">{formatNumber(p.lowest_price)}</div>
                </div>
              )
            })}
          </div>
        )}
      </div>
      {table && (
        <div>
          <div className="text-xs text-gray-500 mb-1">환불 비율(이용일 기준)</div>
          <div className="flex flex-wrap gap-2">
            {Object.entries(table).sort((a, b) => Number(b[0]) - Number(a[0])).map(([days, pct]) => (
              <span key={days} className="rounded bg-white border border-gray-200 px-2 py-0.5 text-gray-700">{days}일 전 {pct}%</span>
            ))}
          </div>
        </div>
      )}
      {d.detail?.refundText && (
        <div>
          <div className="text-xs text-gray-500 mb-1">공급처 환불 규정 원문</div>
          <pre className="whitespace-pre-wrap text-xs text-gray-700 bg-white border border-gray-200 rounded p-2">{d.detail.refundText}</pre>
        </div>
      )}
    </div>
  )
}
