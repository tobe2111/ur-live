/**
 * 💬 2026-12-14 판매자 상품 문의 — 손님이 상품 상세에서 남긴 문의에 답한다.
 *   서버 `GET /api/products/qna/seller/list` · `PUT /api/products/qna/answer/:qid`.
 *   답이 안 된 문의가 위로 온다. 답을 달면 손님에게 알림이 간다(첫 답변 한 번).
 *   줄 모양은 리뷰와 한 벌(`ReplyRow`, 2026-12-24).
 */
import { useCallback, useEffect, useState } from 'react'
import { Lock } from 'lucide-react'
import SellerLayout from '@/components/SellerLayout'
import SEO from '@/components/SEO'
import { DashboardLoading } from '@/components/dashboard'
import api from '@/lib/api'
import { useTranslation } from '@/lib/i18n-lite'
import { formatKSTDate } from '@/utils/date'
import { QNA_MAX_LEN } from '@/shared/product-qna'
import NextStep from './owner-kit/NextStep'
import ReplyRow from './owner-kit/ReplyRow'

interface Row {
  id: number
  product_id: number
  product_name: string | null
  question: string
  is_secret: number
  answer: string | null
  answered_at: string | null
  status: 'open' | 'answered'
  created_at: string
}

export default function SellerProductQuestionsPage() {
  const { t } = useTranslation()
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  const load = useCallback(() => {
    setLoading(true); setError(false)
    api.get('/api/products/qna/seller/list')
      .then((r) => setRows(Array.isArray(r.data?.data) ? r.data.data : []))
      .catch(() => setError(true)) // 조회 실패를 '문의 0건' 으로 위장하지 않는다
      .finally(() => setLoading(false))
  }, [])
  useEffect(load, [load])

  async function save(id: number, text: string): Promise<string | null> {
    try {
      await api.put(`/api/products/qna/answer/${id}`, { answer: text })
      // 자리를 바꾸지 않고 그 줄만 고친다 — 다시 읽으면 방금 답한 문의가 아래로 사라져 저장됐는지 알 수 없다.
      setRows((prev) => prev.map((r) => (r.id === id ? { ...r, answer: text, status: 'answered' } : r)))
      return null
    } catch (e: unknown) {
      return (e as { response?: { data?: { error?: string } } })?.response?.data?.error || t('seller.productQna.saveFail', { defaultValue: '답변을 저장하지 못했어요' })
    }
  }

  return (
    <SellerLayout title={t('seller.productQna.title', { defaultValue: '상품 문의' })}>
      <SEO title="상품 문의 - 유어딜" description="내 상품 문의" noindex />
      <div className="mx-auto max-w-3xl px-2">
        {loading ? <DashboardLoading /> : error ? (
          <NextStep title={t('seller.productQna.loadFail', { defaultValue: '목록을 불러오지 못했어요' })} action={{ label: t('common.retry', { defaultValue: '다시 시도' }), onClick: load }} />
        ) : rows.length === 0 ? <NextStep title={t('seller.productQna.empty', { defaultValue: '아직 들어온 문의가 없어요' })} /> : (
          <ul>
            {rows.map((r) => (
              <ReplyRow key={r.id} title={r.product_name || `#${r.product_id}`} answer={r.answer} maxLength={QNA_MAX_LEN}
                meta={formatKSTDate(r.created_at)}
                badge={r.status === 'open' ? <span className="shrink-0 text-[13px] font-medium text-brand-text">{t('seller.productQna.open', { defaultValue: '답변 대기' })}</span> : undefined}
                body={<>{!!r.is_secret && <Lock className="mr-1 inline h-3 w-3 text-ink-soft" aria-label={t('seller.productQna.secret', { defaultValue: '비밀글' })} />}{r.question}</>}
                placeholder={t('seller.productQna.placeholder', { defaultValue: '손님에게 보일 답변을 적어 주세요' })} onSave={(text) => save(r.id, text)} />
            ))}
          </ul>
        )}
      </div>
    </SellerLayout>
  )
}
