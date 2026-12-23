/**
 * 📣 단골에게 알림 (2026-05-15 신설 · 2026-12-24 단순화)
 *   쓰는 칸과 "이렇게 보여요" 가 따로 있어 같은 글이 두 번 나왔다. 지금은 손님 폰에 뜰 알림 모양 하나에 바로 쓴다.
 *   단골이 0명이면 보낼 곳이 없으니 쓰는 칸 대신 할 일 하나(가게 링크 복사)를 준다.
 *   눌렀을 때 열리는 곳은 주소를 치게 하지 않고 내 이용권에서 고른다. 처음 값은 우리 가게다(종전엔 전체 목록이었다).
 *   서버 제한: 10분에 다섯 번(429 로 알려 준다).
 */
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import api from '@/lib/api'
import { toast } from '@/hooks/useToast'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { getSellerId, getSellerToken, isSellerAuthenticated, redirectToLogin } from '@/lib/seller-auth'
import SellerLayout from '@/components/SellerLayout'
import { DashboardLoading } from '@/components/dashboard'
import { Select } from '@/components/ui/select'
import { confirmDialog } from '@/components/ui/confirm-dialog'
import NextStep from './owner-kit/NextStep'
import { copyStoreLink } from './owner-kit/copy-store-link'

type Reason = 'group_buy' | 'custom'
interface Reach { total: number; notify_on: { group_buy: number } }

const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) }
// 🎬 보내면 알림이 위로 날아가고, 그 자리에 몇 명에게 갔는지가 뜬다. 누른 일에 대한 대답이라 한 번만 움직인다.
injectMotionCss('ur-m-notify', `@keyframes ur-notify-go { 0% { transform: none; opacity: 1; } 30% { transform: translateY(6px) scale(.98); opacity: 1; } 100% { transform: translateY(-120px) scale(.86); opacity: 0; } }@keyframes ur-notify-ok { from { transform: translateY(16px); opacity: 0; } to { transform: none; opacity: 1; } }.ur-notify-go { animation: ur-notify-go .5s cubic-bezier(.5,0,.8,.4) both; }.ur-notify-ok { animation: ur-notify-ok .36s cubic-bezier(.2,.8,.2,1) both; }@media (prefers-reduced-motion: reduce) { .ur-notify-go, .ur-notify-ok { animation: none; } }`)

const PRESET = { title: '새 이용권이 나왔어요', message: '할인된 가격으로 만나 보세요!' }

export default function SellerNotifyFollowersPage() {
  const navigate = useNavigate()
  const headers = { Authorization: `Bearer ${getSellerToken()}` }
  const home = `/s/${getSellerId()}`

  const [reason, setReason] = useState<Reason>('group_buy')
  const [title, setTitle] = useState(PRESET.title)
  const [message, setMessage] = useState(PRESET.message)
  const [url, setUrl] = useState(home)
  const [step, setStep] = useState<'write' | 'sending' | 'flying' | 'done'>('write')
  const [sent, setSent] = useState(0)

  const authed = isSellerAuthenticated()
  const reachQ = useApiQuery<Reach | null>(['seller', 'followers-analytics'], '/api/seller-public/seller/analytics', {
    headers, enabled: authed, select: (r: any) => (r?.success ? r.data : null),
  })
  const productsQ = useApiQuery<Array<{ id: number; name: string }>>(['seller', 'bundle-products'], '/api/seller/products', {
    enabled: authed, select: (r: any) => (r?.success ? r.data || [] : []),
  })
  if (!authed) { redirectToLogin(navigate); return null }

  const reach = reachQ.data
  const count = reach ? Number(reason === 'group_buy' ? reach.notify_on?.group_buy : reach.total) || 0 : 0

  function pick(next: Reason) {
    setReason(next)
    setTitle(next === 'group_buy' ? PRESET.title : '')
    setMessage(next === 'group_buy' ? PRESET.message : '')
  }

  async function send() {
    if (title.trim().length < 2) { toast.error('제목을 두 글자 이상 적어 주세요'); return }
    if (message.trim().length < 5) { toast.error('내용을 다섯 글자 이상 적어 주세요'); return }
    if (!(await confirmDialog(`단골 ${count}명에게 보낼까요? 보낸 뒤에는 거둘 수 없어요.`))) return
    setStep('sending')
    try {
      const res = await api.post('/api/seller-public/notify-followers', { title: title.trim(), message: message.trim(), url, reason }, { headers })
      if (!res.data?.success) throw { response: { data: res.data } }
      setSent(Number(res.data.data?.total_followers ?? 0))
      setStep('flying')
      setTimeout(() => setStep('done'), 480)
    } catch (err) {
      const e = err as { response?: { status?: number; data?: { error?: string } } }
      toast.error(e?.response?.status === 429 ? '조금 뒤에 다시 보내 주세요. 10분에 다섯 번까지예요' : e?.response?.data?.error || '보내지 못했어요. 잠시 뒤 다시 눌러 주세요')
      setStep('write')
    }
  }

  const busy = step === 'sending' || step === 'flying'

  return (
    <SellerLayout title="단골에게 알림">
      <div className="mx-auto max-w-xl">
        {reachQ.isLoading ? <DashboardLoading /> : !reach ? (
          <p className="py-12 text-center text-[15px] text-ink-soft">불러오지 못했어요.{' '}
            <button type="button" onClick={() => { void reachQ.refetch() }} className="font-medium text-brand-text">다시 불러오기</button></p>
        ) : reach.total === 0 ? (
          <NextStep title="아직 단골이 없어요" desc="가게 링크를 받은 손님이 단골로 등록하면 여기서 소식을 보낼 수 있어요."
            action={{ label: '가게 링크 복사', onClick: () => { void copyStoreLink() } }} />
        ) : step === 'done' ? (
          <div className="ur-notify-ok py-12 text-center" role="status">
            <p className="text-[24px] font-bold tabular-nums text-ink">{sent}명에게 보냈어요</p>
            <button type="button" onClick={() => { pick('group_buy'); setStep('write') }} className="mt-3 min-h-[44px] px-3 text-[15px] font-medium text-brand-text">하나 더 쓰기</button>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="무엇을 알릴까요">
              {([['group_buy', '새 이용권'], ['custom', '직접 쓰기']] as const).map(([key, label]) => (
                <button key={key} type="button" aria-pressed={reason === key} disabled={busy} onClick={() => pick(key)}
                  className={`min-h-[48px] rounded-xl text-[15px] font-medium ${reason === key ? 'bg-brand text-white' : 'bg-wash text-ink-soft'}`}>{label}</button>
              ))}
            </div>

            {/* 손님 폰에 뜨는 알림 모양. 여기 쓴 그대로 간다. */}
            <div className="rounded-xl bg-wash p-5">
              <div className={`rounded-xl bg-white p-3 ${step === 'flying' ? 'ur-notify-go' : ''}`} data-testid="notify-bubble">
                <p className="text-[12px] text-ink-soft">유어딜 · 지금</p>
                <input value={title} onChange={(e) => setTitle(e.target.value.slice(0, 100))} aria-label="제목" placeholder="제목" disabled={busy}
                  className="mt-1 h-11 w-full border-0 bg-transparent p-0 text-[16px] font-semibold text-gray-900 placeholder:text-gray-400 focus:outline-none" />
                <textarea value={message} onChange={(e) => setMessage(e.target.value.slice(0, 500))} aria-label="내용" placeholder="하고 싶은 말" rows={3} disabled={busy}
                  className="w-full resize-none border-0 bg-transparent p-0 text-[16px] leading-[1.6] text-gray-900 placeholder:text-gray-400 focus:outline-none" />
              </div>
            </div>

            <div className="flex min-h-[48px] items-center gap-3 border-y border-rule">
              <span className="shrink-0 text-[15px] font-medium text-ink">누르면 열리는 곳</span>
              <Select value={url} onChange={(e) => setUrl(e.target.value)} aria-label="누르면 열리는 곳"
                className="min-w-0 flex-1 bg-transparent py-3 text-right text-[15px] text-ink-soft">
                <option value={home}>우리 가게</option>
                {(productsQ.data ?? []).map((p) => <option key={p.id} value={`/pass/${p.id}`}>{p.name}</option>)}
              </Select>
            </div>

            <button type="button" onClick={() => void send()} disabled={busy || count === 0} className="ur-btn ur-btn-lg ur-btn-block ur-btn-primary">
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {count === 0 ? '이 알림을 받는 단골이 없어요' : busy ? '보내는 중' : `단골 ${count}명에게 보내기`}
            </button>
          </div>
        )}
      </div>
    </SellerLayout>
  )
}
