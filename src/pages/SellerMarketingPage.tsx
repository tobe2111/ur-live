/**
 * 🚫 소개 막기 — 스위치 한 줄 + 사람 줄 (2026-05-16 신설 · 2026-12-24 단순화)
 *   종전엔 상자 셋(스위치·판 사람·막은 사람)이 비어 있어도 늘 서 있었고, 사람은 회원 번호로 나왔고,
 *   막으려면 이유를 다섯 글자 이상 써야 했다. 그 이유를 읽는 화면은 아무 데도 없었다.
 *   지금은 목록이 하나다. 막은 사람도 같은 줄에서 다시 푼다.
 */
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '@/lib/api'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { toast } from '@/hooks/useToast'
import SellerLayout from '@/components/SellerLayout'
import { DashboardLoading } from '@/components/dashboard'
import { getSellerToken, isSellerAuthenticated, redirectToLogin } from '@/lib/seller-auth'
import { confirmDialog } from '@/components/ui/confirm-dialog'
import { formatNumber } from '@/utils/format'

interface Person { influencer_id: string; name?: string | null; handle?: string | null }
interface Blocked extends Person { reason: string; blocked_at: string }
interface Recent extends Person { count: number; total_commission: number }
interface Me { marketing_enabled: boolean; blocked: Blocked[]; recent: Recent[] }

const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) }
injectMotionCss('ur-m-knob', `.ur-knob { transition: transform .3s cubic-bezier(.3,1.4,.5,1); }.ur-knob-on { transform: translateX(20px); }@media (prefers-reduced-motion: reduce) { .ur-knob { transition: none; } }`)

const nameOf = (p: Person) => p.name || (p.handle ? `@${p.handle}` : '이름을 안 적은 손님')

export default function SellerMarketingPage() {
  const navigate = useNavigate()
  const [on, setOn] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const headers = { Authorization: `Bearer ${getSellerToken() || ''}` }

  useEffect(() => {
    if (!isSellerAuthenticated()) redirectToLogin(navigate)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const meQ = useApiQuery<Me | null>(['seller', 'marketing-me'], '/api/seller-marketing/me', {
    headers,
    select: (r: any) => (r?.success ? { marketing_enabled: r.data.marketing_enabled, blocked: r.data.blocked || [], recent: r.data.recent || [] } : null),
  })
  const me = meQ.data
  useEffect(() => { if (me) setOn(me.marketing_enabled) }, [me])

  async function toggle() {
    const next = !on
    if (!next && !(await confirmDialog({ message: '끄면 앞으로 누가 소개해도 소개비가 나가지 않아요. 끌까요?', danger: true }))) return
    setBusy('switch')
    setOn(next)
    try {
      await api.post('/api/seller-marketing/toggle', { enabled: next }, { headers })
      toast.success(next ? '소개로 파는 것을 받아요' : '껐어요. 이미 팔린 소개비는 그대로 드려요')
    } catch {
      setOn(!next)
      toast.error('바꾸지 못했어요. 다시 눌러 주세요')
    } finally { setBusy(null) }
  }

  async function setBlocked(p: Person, block: boolean) {
    const who = nameOf(p)
    if (!(await confirmDialog({
      message: block ? `${who} 님을 막을까요? 지금부터 팔리는 것에는 소개비가 나가지 않아요.` : `${who} 님을 다시 받을까요?`,
      danger: block,
    }))) return
    setBusy(p.influencer_id)
    try {
      if (block) await api.post('/api/seller-marketing/block', { influencer_id: p.influencer_id, reason: '사장님이 막음' }, { headers })
      else await api.post('/api/seller-marketing/unblock', { influencer_id: p.influencer_id }, { headers })
      toast.success(block ? '막았어요. 이미 팔린 소개비는 그대로 드려요' : '다시 받아요')
      await meQ.refetch()
    } catch { toast.error('바꾸지 못했어요. 다시 눌러 주세요') }
    finally { setBusy(null) }
  }

  const blocked = me?.blocked ?? []
  const blockedIds = new Set(blocked.map((b) => b.influencer_id))
  const recent = (me?.recent ?? []).filter((r) => !blockedIds.has(r.influencer_id))

  const row = (p: Person, sub: string, isBlocked: boolean) => (
    <li key={p.influencer_id} className="flex min-h-[64px] items-center gap-3 py-3">
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-[15px] font-medium ${isBlocked ? 'text-ink-soft' : 'text-ink'}`}>{nameOf(p)}</span>
        <span className="block text-[13px] text-ink-soft">{sub}</span>
      </span>
      <button type="button" disabled={busy !== null} onClick={() => void setBlocked(p, !isBlocked)}
        className={`min-h-[44px] shrink-0 px-2 text-[15px] font-medium disabled:opacity-40 ${isBlocked ? 'text-brand-text' : 'text-tone-bad'}`}>
        {isBlocked ? '다시 받기' : '막기'}
      </button>
    </li>
  )

  return (
    <SellerLayout title="소개 막기">
      <div className="mx-auto max-w-xl">
        {meQ.isLoading ? <DashboardLoading /> : !me ? (
          <p className="py-12 text-center text-[15px] text-ink-soft">불러오지 못했어요.{' '}
            <button type="button" onClick={() => { void meQ.refetch() }} className="font-medium text-brand-text">다시 불러오기</button></p>
        ) : (
          <>
            <div className="flex min-h-[64px] items-center gap-3 border-b border-rule pb-3">
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] font-semibold text-ink">소개로 파는 것 받기</span>
                <span className="block text-[13px] text-ink-soft">{on ? '팔리면 소개비가 나가요' : '소개비가 나가지 않아요'}</span>
              </span>
              <button type="button" role="switch" aria-checked={on} aria-label="소개로 파는 것 받기" disabled={busy !== null} onClick={() => void toggle()}
                className={`relative h-8 w-[52px] shrink-0 rounded-full transition-colors disabled:opacity-60 ${on ? 'bg-brand' : 'bg-gray-300'}`}>
                <span className={`ur-knob absolute left-1 top-1 h-6 w-6 rounded-full bg-white ${on ? 'ur-knob-on' : ''}`} />
              </button>
            </div>
            {(recent.length > 0 || blocked.length > 0) && (
              <ul className="divide-y divide-rule" aria-label="소개한 사람">
                {recent.map((r) => row(r, `최근 30일 ${formatNumber(r.count)}건 · 소개비 ${formatNumber(r.total_commission)}원`, false))}
                {blocked.map((b) => row(b, '막았어요', true))}
              </ul>
            )}
          </>
        )}
      </div>
    </SellerLayout>
  )
}
