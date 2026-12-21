import { useState } from 'react'
import { useTranslation } from '@/lib/i18n-lite'
import { useQueryClient } from '@tanstack/react-query'
import api from '@/lib/api'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import SellerLayout from '@/components/SellerLayout'
import { DashboardPageHeader, DashboardLoading, DashboardEmptyState } from '@/components/dashboard'
import { Star, MessageCircle } from 'lucide-react'
import { toast } from '@/hooks/useToast'
import { formatKSTDate } from '@/utils/date'
// 🎬 2026-11-02 시안 7차 "리뷰 답글 저장"(대표 "7차도 다 해주고") — 방금 단 답글이 리뷰 아래로 살짝 내려앉으며 나타난다(이미 있던 답글은 안 움직인다).
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) } // 움직임 CSS 를 이 부품이 불러올 때 한 번 꽂는다 — 공유 모듈로 빼면 묶음기가 화면마다 청크를 하나 더 만든다(2026-11-02 실측)
injectMotionCss('ur-m-reply', `@keyframes ur-reply-in { from { opacity: 0; transform: translateY(-8px); } to { opacity: 1; transform: none; } }.ur-reply-in { animation: ur-reply-in .35s cubic-bezier(.2,1,.3,1) backwards; }@media (prefers-reduced-motion: reduce){.ur-reply-in{animation:none!important}}`)

const REVIEWS_KEY = ['seller', 'reviews'] as const

export default function SellerReviewsPage() {
  const { t } = useTranslation()
  const qc = useQueryClient()
  // 🛡️ 2026-06-01 Tier2(대시보드): 수동 페칭 → useApiQuery. 답변은 setQueryData 로 캐시 갱신.
  const { data: reviews = [], isLoading: loading } = useApiQuery<any[]>(
    REVIEWS_KEY, '/api/seller/analytics/reviews',
    { select: (r: any) => (r?.success ? r.data || [] : []) },
  )
  const [replyId, setReplyId] = useState<number | string | null>(null) // 숙소 후기는 'stay-<번호>'
  const [replyText, setReplyText] = useState('')
  const [justReplied, setJustReplied] = useState<number | string | null>(null)

  const submitReply = async (reviewId: number | string) => {
    if (!replyText.trim()) return
    const reply = replyText.trim()
    try {
      await api.post(`/api/seller/analytics/reviews/${reviewId}/reply`, { reply })
      toast.success(t('seller.reviews.replySubmitted'))
      qc.setQueryData<any[]>(REVIEWS_KEY, prev => (prev || []).map(r => r.id === reviewId ? { ...r, seller_reply: reply, seller_reply_at: new Date().toISOString() } : r))
      setReplyId(null); setReplyText(''); setJustReplied(reviewId)
    } catch { toast.error(t('seller.reviews.replyFailed')) }
  }

  return (
    <SellerLayout title={t('seller.reviews.title')}>
      <div className="mx-auto max-w-5xl space-y-6">
        {/* 🛡️ 2026-04-22 배치 131: 디자인 시스템 적용 */}
        <DashboardPageHeader
          title={t('seller.reviews.title')}
          subtitle={t('seller.reviews.subtitle', { defaultValue: '상품 리뷰 관리 및 답변' })}
          icon={<Star className="h-5 w-5" />}
        />
        {loading ? <DashboardLoading /> : reviews.length === 0 ? (
          <DashboardEmptyState icon={<Star className="h-7 w-7" />} title={t('seller.reviews.empty')} />
        ) : (
          <div className="space-y-3">
            {reviews.map(r => (
              <div key={r.id} className="bg-white rounded-xl border border-gray-200 p-4">
                <div className="flex items-start justify-between mb-2">
                  <div>
                    <p className="text-sm font-medium text-gray-900">{r.product_name}</p>
                    <div className="flex items-center gap-1 mt-0.5">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star key={i} className={`w-3.5 h-3.5 ${i < r.rating ? 'text-gray-400 fill-yellow-400' : 'text-gray-200'}`} />
                      ))}
                      <span className="text-xs text-gray-500 ml-1">{r.user_name || t('seller.reviews.customer')}</span>
                    </div>
                  </div>
                  <span className="text-xs text-gray-400">{formatKSTDate(r.created_at)}</span>
                </div>
                <p className="text-sm text-gray-700">{r.content}</p>
                {r.seller_reply ? (
                  <div className={`mt-3 border border-rule bg-white rounded-lg p-3${justReplied === r.id ? ' ur-reply-in' : ''}`}>
                    <p className="text-xs text-gray-700 font-medium mb-1">{t('seller.reviews.sellerReply')}</p>
                    <p className="text-sm text-gray-700">{r.seller_reply}</p>
                  </div>
                ) : replyId === r.id ? (
                  <div className="mt-3 flex gap-2">
                    <input value={replyText} onChange={e => setReplyText(e.target.value)} placeholder={t('seller.reviews.replyPlaceholder')}
                      className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900" />
                    <button onClick={() => submitReply(r.id)} className="ur-btn ur-btn-md ur-btn-primary">{t('common.register')}</button>
                    <button onClick={() => setReplyId(null)} className="px-3 py-2 text-gray-500 text-sm">{t('common.cancel')}</button>
                  </div>
                ) : (
                  <button onClick={() => { setReplyId(r.id); setReplyText('') }}
                    className="mt-2 text-xs text-gray-700 font-medium flex items-center gap-1">
                    <MessageCircle className="w-3.5 h-3.5" /> {t('seller.reviews.writeReply')}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </SellerLayout>
  )
}
