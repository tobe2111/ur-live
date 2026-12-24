import { useTranslation } from '@/lib/i18n-lite'
import { useQueryClient } from '@tanstack/react-query'
import api from '@/lib/api'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import SellerLayout from '@/components/SellerLayout'
import { DashboardLoading } from '@/components/dashboard'
import { StarIcon } from '@/components/icons/urdeal-icons'
import { formatKSTDate } from '@/utils/date'
import NextStep from './owner-kit/NextStep'
import ReplyRow from './owner-kit/ReplyRow'

/** ⭐ 손님 리뷰 — 읽고 답한다. 줄 모양은 상품 문의와 한 벌(`ReplyRow`, 2026-12-24). */
const REVIEWS_KEY = ['seller', 'reviews'] as const
interface Review {
  id: number | string // 숙소 후기는 'stay-<번호>'
  product_name: string; rating: number; content: string; user_name?: string | null
  seller_reply?: string | null; seller_reply_at?: string | null; created_at: string
}

export default function SellerReviewsPage() {
  const { t } = useTranslation()
  const qc = useQueryClient()
  const { data: reviews = [], isLoading, isError, refetch } = useApiQuery<Review[]>(REVIEWS_KEY, '/api/seller/analytics/reviews', {
    select: (r: any) => (r?.success ? r.data || [] : []),
  })

  async function reply(id: Review['id'], text: string): Promise<string | null> {
    try {
      await api.post(`/api/seller/analytics/reviews/${id}/reply`, { reply: text })
      qc.setQueryData<Review[]>(REVIEWS_KEY, (prev) => (prev || []).map((r) => (r.id === id ? { ...r, seller_reply: text, seller_reply_at: new Date().toISOString() } : r)))
      return null
    } catch (e) {
      return (e as { response?: { data?: { error?: string } } })?.response?.data?.error || t('seller.reviews.replyFailed', { defaultValue: '답글 등록 실패' })
    }
  }

  return (
    <SellerLayout title={t('seller.reviews.title', { defaultValue: '리뷰 관리' })}>
      <div className="mx-auto max-w-3xl px-2">
        {isLoading ? <DashboardLoading /> : isError ? (
          <NextStep title="리뷰를 불러오지 못했어요" action={{ label: '다시 불러오기', onClick: () => { void refetch() } }} />
        ) : reviews.length === 0 ? <NextStep title={t('seller.reviews.empty', { defaultValue: '아직 받은 리뷰가 없어요' })} /> : (
          <ul>
            {reviews.map((r) => (
              <ReplyRow key={r.id} title={r.product_name} body={r.content} answer={r.seller_reply || null}
                meta={`${r.user_name || t('seller.reviews.customer', { defaultValue: '손님' })} · ${formatKSTDate(r.created_at)}`}
                badge={<span className="flex shrink-0 items-center gap-1 text-[13px] font-medium tabular-nums text-ink" aria-label={`별점 ${r.rating}점`}><StarIcon size={14} filled aria-hidden="true" />{r.rating}</span>}
                placeholder={t('seller.reviews.replyPlaceholder', { defaultValue: '손님에게 답하기' })} onSave={(text) => reply(r.id, text)} />
            ))}
          </ul>
        )}
      </div>
    </SellerLayout>
  )
}
