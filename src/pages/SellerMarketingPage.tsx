/**
 * 🛡️ 2026-05-16: 셀러 마케팅 (인플루언서 차단) 관리 페이지.
 */

import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '@/lib/api'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { toast } from '@/hooks/useToast'
import SellerLayout from '@/components/SellerLayout'
import { getSellerToken, isSellerAuthenticated, redirectToLogin } from '@/lib/seller-auth'
import { Megaphone, Ban, RotateCcw } from 'lucide-react'
import { confirmDialog, promptDialog } from '@/components/ui/confirm-dialog'

interface Blocked { influencer_id: string; reason: string; blocked_at: string }
interface Recent { influencer_id: string; count: number; total_commission: number }

export default function SellerMarketingPage() {
  const navigate = useNavigate()
  const [marketingEnabled, setMarketingEnabled] = useState(true)
  const [blockingId, setBlockingId] = useState<string | null>(null)

  const headers = { Authorization: `Bearer ${getSellerToken() || ''}` }

  useEffect(() => {
    if (!isSellerAuthenticated()) redirectToLogin(navigate)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 🛡️ 2026-06-03 Tier2(대시보드): 수동 페칭 → useApiQuery. marketing_enabled 는 토글 편집형 → 로컬 state 시드.
  const meQ = useApiQuery<{ marketing_enabled: boolean; blocked: Blocked[]; recent: Recent[] } | null>(['seller', 'marketing-me'], '/api/seller-marketing/me', {
    headers,
    select: (r: any) => (r?.success ? { marketing_enabled: r.data.marketing_enabled, blocked: r.data.blocked || [], recent: r.data.recent || [] } : null),
  })
  const blocked = meQ.data?.blocked ?? []
  const recent = meQ.data?.recent ?? []
  const loading = meQ.isLoading
  const load = () => meQ.refetch()

  useEffect(() => {
    if (meQ.data) setMarketingEnabled(meQ.data.marketing_enabled)
  }, [meQ.data])

  async function toggleMarketing() {
    const next = !marketingEnabled
    if (!next && !(await confirmDialog({ message: '끄면 앞으로 누가 소개해도 소개비가 나가지 않아요. 끌까요?', danger: true }))) return
    try {
      await api.post('/api/seller-marketing/toggle', { enabled: next }, { headers })
      setMarketingEnabled(next)
      toast.success(next ? '소개로 파는 것을 받아요' : '껐어요. 이미 팔린 소개비는 그대로 드려요')
    } catch { toast.error('변경 실패') }
  }

  async function blockInfluencer(influencerId: string) {
    const reason = (await promptDialog({ message: `${influencerId} 차단 사유 (필수, 5자 이상):\n예) 콘텐츠 부적절 / 재고 부족 / 마케팅 종료`, prompt: {} }))
    if (!reason || reason.trim().length < 5) {
      toast.error('차단 사유 5자 이상 입력')
      return
    }
    setBlockingId(influencerId)
    try {
      await api.post('/api/seller-marketing/block', { influencer_id: influencerId, reason: reason.trim() }, { headers })
      toast.success('막았어요. 이미 팔린 소개비는 그대로 드려요')
      load()
    } catch { toast.error('차단 실패') }
    finally { setBlockingId(null) }
  }

  async function unblock(influencerId: string) {
    if (!(await confirmDialog({ message: `${influencerId} 차단을 해제할까요?`, danger: true }))) return
    try {
      await api.post('/api/seller-marketing/unblock', { influencer_id: influencerId }, { headers })
      toast.success('차단 해제됨')
      load()
    } catch { toast.error('해제 실패') }
  }

  return (
    <SellerLayout title="소개 파트너 차단">
      <div className="mx-auto max-w-5xl space-y-5">
        <div>
          <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-brand-text" /> 소개 파트너 차단
          </h2>
          <p className="text-xs text-gray-500 mt-1">막으면 그 뒤 판매부터 소개비가 나가지 않아요. 그전에 팔린 소개비는 그대로 드려요.</p>
        </div>

        {/* 전체 마케팅 토글 */}
        <div className="bg-white border border-gray-200 rounded-xl p-5 flex items-center justify-between">
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-gray-900">소개로 파는 것 받기</p>
            <p className="text-[11px] text-gray-500 mt-0.5">끄면 누가 소개해도 소개비가 나가지 않아요</p>
          </div>
          <button
            onClick={toggleMarketing}
            disabled={loading}
            className={`px-4 py-2 rounded-full text-xs font-bold ${marketingEnabled ? 'bg-brand-tint text-brand-text' : 'bg-gray-300 text-gray-700'}`}
          >
            {marketingEnabled ? '받는 중' : '꺼짐'}
          </button>
        </div>

        {/* 최근 30일 활성 인플루언서 */}
        <div className="bg-white border border-gray-200 rounded-xl p-5">
          <h3 className="text-sm font-bold text-gray-900 mb-3">최근 30일 소개로 판 사람 ({recent.length}명)</h3>
          {recent.length === 0 ? (
            <p className="text-xs text-gray-400 text-center py-6">아직 없어요</p>
          ) : (
            <ul className="space-y-2">
              {recent.map(r => {
                const isBlocked = blocked.some(b => b.influencer_id === r.influencer_id)
                return (
                  <li key={r.influencer_id} className="flex items-center justify-between gap-3 border-b border-gray-100 pb-2 last:border-0 last:pb-0">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900 truncate">{r.influencer_id}</p>
                      <p className="text-[11px] text-gray-500">{r.count}건 · 소개비 {r.total_commission.toLocaleString()}원</p>
                    </div>
                    {isBlocked ? (
                      <span className="text-[10px] text-tone-bad font-bold">차단됨</span>
                    ) : (
                      <button
                        onClick={() => blockInfluencer(r.influencer_id)}
                        disabled={blockingId === r.influencer_id}
                        className="px-3 py-1.5 text-[11px] font-bold text-tone-bad border border-transparent rounded-lg hover:bg-gray-100 disabled:opacity-40"
                      >
                        <Ban className="w-3 h-3 inline mr-1" /> 차단
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        {/* 차단 목록 */}
        <div className="bg-white border border-gray-200 rounded-xl p-5">
          <h3 className="text-sm font-bold text-gray-900 mb-3">막은 사람 ({blocked.length}명)</h3>
          {blocked.length === 0 ? (
            <p className="text-xs text-gray-400 text-center py-6">막은 사람이 없어요</p>
          ) : (
            <ul className="space-y-2">
              {blocked.map(b => (
                <li key={b.influencer_id} className="flex items-center justify-between gap-3 border-b border-gray-100 pb-2 last:border-0 last:pb-0">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate">{b.influencer_id}</p>
                    <p className="text-[11px] text-gray-500 truncate">{b.reason}</p>
                    <p className="text-[10px] text-gray-400">{new Date(b.blocked_at).toLocaleDateString('ko-KR')}</p>
                  </div>
                  <button
                    onClick={() => unblock(b.influencer_id)}
                    className="px-3 py-1.5 text-[11px] font-bold text-tone-ok border border-transparent rounded-lg hover:bg-gray-100"
                  >
                    <RotateCcw className="w-3 h-3 inline mr-1" /> 해제
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </SellerLayout>
  )
}
