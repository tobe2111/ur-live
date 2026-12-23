/**
 * 🤝 협업 매장 — 매장별 링크 · 성과 · 제안 수락 · 글 인증 (2026-09-19 대표 확정 플로우 7·8·10번)
 *
 * 링크는 **매장 단위**(`/s/{id}?ref=`) — 매장 공개 페이지가 ref 를 24시간 귀속으로 심어(2026-10-11) 어느 이용권을 사든
 * 이 사람에게 온다. 대표 이용권이 있으면 상품 상세 링크를 준다(카톡엔 상품이 보이는 쪽이 낫다).
 *
 * 🧹 2026-12-22 (대표 *"인플루언서 화면도 정리해줘. 전체적으로 전수조사하듯 봐줘"*):
 *   - 글을 올려야 시작되는 협업이 **두 구역에 두 번** 나왔다(여기 '콘텐츠 인증 대기' + 별도 구역 '매장 #15'). 한 줄로 합쳤다.
 *   - '내가 영입한 매장 · 보너스 N개월'은 폐지된 보상(2026-10-10)이라 뺐다.
 *   - 코드 입력은 늘 펼친 판이 아니라 한 줄 → 시트. 코드가 있는 사람만 누른다.
 *
 * 백엔드: `/api/influencer-settlement/my-stores` · `/codes/redeem` · `/deals/:id/respond` · `/deals/:id/submit-proof`.
 */
import { useCallback, useEffect, useState } from 'react'
import api from '@/lib/api'
import { toast } from '@/hooks/useToast'
import { formatKSTDate } from '@/utils/date'
import { formatPrice, formatNumber } from '@/utils/format'
import { copyTextToClipboard } from '@/components/ui/copy-text-button'
import StatusPill, { type StatusTone } from '@/components/ui/status-pill'
import { BagIcon, TicketStubIcon } from '@/components/icons/urdeal-icons'
import { SectionTitle, ListPlate, ListRow } from '../user-profile/list-grammar'
import Sheet from '../user-profile/seller-section/Sheet'
import { Link } from 'react-router-dom'
import EarnPath, { type EarnStep } from './EarnPath'

interface Deal {
  id: number; seller_id: number; seller_name: string | null; commission_pct: number; status: string
  proposed_by: string; created_at: string; ends_at: string | null; message?: string | null
  requires_content_proof?: number | null; proof_status?: string | null; proof_url?: string | null
  store_link: string; product_link: string | null
  orders_count: number; pending_krw: number; confirmed_krw: number
}
interface BrokerRow { seller_id: number; seller_name: string | null; orders_count: number; pending_krw: number; confirmed_krw: number }

const errText = (e: unknown, fallback: string) =>
  (e as { response?: { data?: { error?: string } } })?.response?.data?.error || (e as Error)?.message || fallback

const canRespond = (d: Deal) => d.status === 'proposed' && d.proposed_by === 'seller' && !d.requires_content_proof
const canSubmitProof = (d: Deal) => d.status === 'proposed' && !!d.requires_content_proof && (d.proof_status === 'pending' || d.proof_status === 'rejected')

/** 지금 이 협업이 어디까지 왔나 — 한 단어. 진행 중이면 배지를 안 단다(숫자와 링크가 이미 말한다). */
export function dealState(d: Pick<Deal, 'status' | 'proposed_by' | 'requires_content_proof' | 'proof_status'>): { label: string; tone: StatusTone } | null {
  if (d.status === 'active') return null
  if (d.status !== 'proposed') return { label: d.status === 'rejected' ? '거절됨' : '종료', tone: 'neutral' }
  if (!d.requires_content_proof) return { label: d.proposed_by === 'seller' ? '수락 대기' : '매장 확인 중', tone: 'warn' }
  if (d.proof_status === 'submitted') return { label: '매장 확인 중', tone: 'info' }
  if (d.proof_status === 'rejected') return { label: '링크 다시 제출', tone: 'bad' }
  return { label: '글 링크 필요', tone: 'warn' }
}

/** 소개비 네 걸음 중 지금 자리 — 첫 판매가 나면 null(길 안내가 더는 필요 없다). */
export function earnStep(deals: Pick<Deal, 'status' | 'orders_count'>[]): EarnStep | null {
  if (deals.some((d) => d.orders_count > 0)) return null
  if (deals.some((d) => d.status === 'active')) return 2
  if (deals.some((d) => d.status === 'proposed')) return 1
  return 0
}

export default function DealsAndCodesSection({ payDay = '', onReady }: { payDay?: string; /** 협업 목록이 정해졌다(실패 포함) — 부르는 쪽은 그때 아래를 그린다. */ onReady?: () => void }) {
  const [deals, setDeals] = useState<Deal[]>([])
  const [broker, setBroker] = useState<BrokerRow[]>([])
  const [state, setState] = useState<'loading' | 'ok' | 'failed'>('loading')
  const [codeOpen, setCodeOpen] = useState(false)
  const [busy, setBusy] = useState<number | null>(null)

  const load = useCallback(async () => {
    try {
      const r = await api.get('/api/influencer-settlement/my-stores')
      if (!r.data?.success) { setState('failed'); return }
      // 내가 답해야 하는 것(수락·글 링크)이 먼저, 그다음 진행 중.
      const todo = (d: Deal) => Number(canRespond(d) || canSubmitProof(d))
      setDeals([...((r.data.data.deals || []) as Deal[])].sort((a, b) => todo(b) - todo(a)))
      setBroker(r.data.data.broker || [])
      setState('ok')
    } catch { setState('failed') }
  }, [])
  useEffect(() => { void load() }, [load])
  useEffect(() => { if (state !== 'loading') onReady?.() }, [state, onReady])

  async function act(d: Deal, path: string, body: unknown, done: string) {
    setBusy(d.id)
    try {
      const r = await api.post(`/api/influencer-settlement/deals/${d.id}/${path}`, body)
      if (!r.data?.success) throw new Error(r.data?.error)
      toast.success(done)
      await load()
    } catch (e) { toast.error(errText(e, '처리하지 못했어요')) } finally { setBusy(null) }
  }

  async function copy(text: string) {
    if (await copyTextToClipboard(text)) toast.success('링크를 복사했어요')
    else toast.error('복사하지 못했어요')
  }
  async function share(d: Deal) {
    const url = d.product_link || d.store_link
    if (typeof navigator !== 'undefined' && navigator.share) {
      try { await navigator.share({ title: `${d.seller_name || '매장'} 이용권`, url }); return } catch { return /* 취소 */ }
    }
    await copy(url)
  }

  const step = state === 'ok' ? earnStep(deals) : null
  const fresh = state === 'ok' && deals.length === 0

  return (
    <>
      {step !== null && <div className={fresh ? '' : 'mb-8'}><EarnPath step={step} payDay={payDay} /></div>}
      {fresh && (
        <div className="px-4 pt-5">
          <Link to="/influencer/discover" className="flex h-12 items-center justify-center rounded-xl bg-brand text-[15px] font-medium text-white" data-testid="earn-start">소개할 매장 찾기</Link>
          <button type="button" onClick={() => setCodeOpen(true)} className="mt-2 h-11 w-full text-[13px] font-medium text-gray-500 dark:text-gray-400" data-testid="settle-code-open">받은 코드가 있어요</button>
        </div>
      )}
      {!fresh && state !== 'loading' && <SectionTitle>협업 매장</SectionTitle>}
      {state === 'failed' && <p className="px-4 py-3 text-[13px] text-gray-500 dark:text-gray-400">협업 매장을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>}
      {deals.length > 0 && (
        <ul>
          {deals.map((d) => {
            const st = dealState(d)
            return (
              <li key={d.id} className="px-4 py-4 border-b border-rule">
                <div className="flex items-center gap-3">
                  <p className="min-w-0 flex-1 truncate text-[15px] font-medium text-gray-900 dark:text-white">{d.seller_name || '매장'}</p>
                  {st && <StatusPill tone={st.tone}>{st.label}</StatusPill>}
                  <span className="shrink-0 text-[15px] font-medium tabular-nums text-brand-text">{d.commission_pct}%</span>
                </div>
                {d.status === 'active' && (
                  <p className="mt-1 text-[13px] tabular-nums text-gray-500 dark:text-gray-400">
                    {d.orders_count > 0
                      ? `판매 ${formatNumber(d.orders_count)}건 · 소개비 ${formatPrice(d.pending_krw + d.confirmed_krw)}`
                      : '아직 판매가 없어요'}
                    {d.ends_at ? ` · ${formatKSTDate(d.ends_at)}까지` : ''}
                  </p>
                )}
                {d.status === 'proposed' && d.message && <p className="mt-1 text-[13px] text-gray-500 dark:text-gray-400">{d.message}</p>}

                {d.status === 'active' && (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => copy(d.product_link || d.store_link)} className="h-11 rounded-xl bg-wash text-[13px] font-medium text-gray-900 dark:text-white">링크 복사</button>
                    <button type="button" onClick={() => share(d)} className="h-11 rounded-xl bg-brand text-[13px] font-medium text-white">공유</button>
                  </div>
                )}
                {canRespond(d) && (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button type="button" disabled={busy === d.id} onClick={() => act(d, 'respond', { action: 'reject' }, '거절했어요')} className="h-11 rounded-xl bg-wash text-[13px] font-medium text-gray-900 disabled:opacity-50 dark:text-white">거절</button>
                    <button type="button" disabled={busy === d.id} onClick={() => act(d, 'respond', { action: 'accept' }, '협업을 시작했어요. 내 링크로 팔리면 소개비가 쌓여요')} className="h-11 rounded-xl bg-brand text-[13px] font-medium text-white disabled:opacity-50">수락</button>
                  </div>
                )}
                {canSubmitProof(d) && <ProofForm busy={busy === d.id} onSubmit={(url) => act(d, 'submit-proof', { proof_url: url }, '제출했어요. 매장이 확인하면 시작돼요')} />}
              </li>
            )
          })}
        </ul>
      )}
      {!fresh && <ListPlate>
        <ListRow icon={<BagIcon className="w-[18px] h-[18px]" aria-hidden="true" />} label="소개할 매장 찾기" to="/influencer/discover" />
        <ListRow icon={<TicketStubIcon className="w-[18px] h-[18px]" aria-hidden="true" />} label="협업 코드 입력" onClick={() => setCodeOpen(true)} testId="settle-code-open" />
      </ListPlate>}

      {/* 💸 중개사 몫 — 행이 있을 때만(게이트 OFF 면 안 뜬다) */}
      {broker.length > 0 && (
        <div className="mt-8">
          <SectionTitle>중개 매장 몫</SectionTitle>
          <ul>
            {broker.map((b) => (
              <li key={b.seller_id} className="px-4 py-3 border-b border-rule last:border-b-0">
                <p className="truncate text-[15px] font-medium text-gray-900 dark:text-white">{b.seller_name || '매장'}</p>
                <p className="mt-1 text-[13px] tabular-nums text-gray-500 dark:text-gray-400">판매 {formatNumber(b.orders_count)}건 · 대기 {formatPrice(b.pending_krw)} · 확정 {formatPrice(b.confirmed_krw)}</p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {codeOpen && <CodeSheet onClose={() => setCodeOpen(false)} onDone={load} />}
    </>
  )
}

/** 글을 올려야 시작되는 협업 — 블로그·SNS 글 주소를 낸다. 매장이 확인하면 그때부터 소개비가 붙는다(서버 `approve-proof`). */
function ProofForm({ busy, onSubmit }: { busy: boolean; onSubmit: (url: string) => void }) {
  const [url, setUrl] = useState('')
  const ok = /^https:\/\/[^\s]{5,500}$/i.test(url.trim())
  return (
    <div className="mt-3">
      <p className="text-[13px] text-gray-500 dark:text-gray-400">글을 올리고 주소를 제출하면, 매장이 확인한 뒤부터 소개비가 붙어요.</p>
      <div className="mt-2 flex gap-2">
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" aria-label="올린 글 주소" inputMode="url"
          className="h-11 min-w-0 flex-1 rounded-xl bg-wash px-3 text-[15px] text-gray-900 outline-none placeholder:text-gray-400 dark:text-white" />
        <button type="button" disabled={!ok || busy} onClick={() => onSubmit(url.trim())} className="h-11 shrink-0 rounded-xl bg-brand px-4 text-[13px] font-medium text-white disabled:opacity-40">제출</button>
      </div>
    </div>
  )
}

function CodeSheet({ onClose, onDone }: { onClose: () => void; onDone: () => Promise<void> }) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const v = code.trim()
  async function redeem() {
    if (!v || busy) return
    setBusy(true)
    try {
      const r = await api.post('/api/influencer-settlement/codes/redeem', { code: v })
      if (!r.data?.success) throw new Error(r.data?.error)
      const d = r.data.data
      toast.success(d.status === 'active' ? `${d.seller_name || '매장'}과 협업을 시작했어요 (소개비 ${d.commission_pct}%)` : `${d.seller_name || '매장'}에 신청했어요. 매장이 승인하면 시작돼요`)
      await onDone()
      onClose()
    } catch (e) { toast.error(errText(e, '코드를 넣지 못했어요')) } finally { setBusy(false) }
  }
  return (
    <Sheet title="협업 코드 입력" onClose={onClose} footer={
      <button type="button" onClick={() => void redeem()} disabled={!v || busy} className="h-12 w-full rounded-xl bg-brand text-[15px] font-bold text-white disabled:opacity-40">{busy ? '확인하는 중' : '협업 시작'}</button>
    }>
      <div className="px-5 pb-5">
        <p className="mb-3 text-[13px] text-gray-500 dark:text-gray-400">매장이나 에이전시에게 받은 코드예요.</p>
        <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="AB3K-9QXP" maxLength={12} aria-label="협업 코드" autoCapitalize="characters"
          onKeyDown={(e) => { if (e.key === 'Enter') void redeem() }}
          className="h-12 w-full rounded-xl bg-gray-100 px-3 text-[15px] tabular-nums tracking-wider text-gray-900 outline-none placeholder:text-gray-400 dark:bg-white/[0.06] dark:text-white" />
      </div>
    </Sheet>
  )
}
