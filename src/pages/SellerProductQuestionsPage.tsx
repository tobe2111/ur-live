/**
 * 💬 2026-12-14 판매자 상품 문의 — 손님이 상품 상세에서 남긴 문의에 답한다.
 *   서버 `GET /api/products/qna/seller/list` · `PUT /api/products/qna/answer/:qid`.
 *   답이 안 된 문의가 위로 온다. 답을 달면 손님에게 알림이 간다(첫 답변 한 번).
 */
import { useCallback, useEffect, useState } from 'react'
import { Loader2, MessageCircleQuestion, AlertCircle, Lock } from 'lucide-react'
import SellerLayout from '@/components/SellerLayout'
import SEO from '@/components/SEO'
import api from '@/lib/api'
import { useTranslation } from '@/lib/i18n-lite'
import { formatKSTDate } from '@/utils/date'
import { QNA_MAX_LEN } from '@/shared/product-qna'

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

  const open = rows.filter((r) => r.status === 'open').length

  return (
    <SellerLayout title={t('seller.productQna.title', { defaultValue: '상품 문의' })}>
      <SEO title="상품 문의 - 유어딜" description="내 상품 문의" noindex />
      <div className="mx-auto max-w-5xl">
        <p className="text-[13px] text-[#6B6469]">
          {t('seller.productQna.summary', { defaultValue: '답을 기다리는 문의 {{count}}건', count: open })}
        </p>

        {loading && <div className="py-16 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-[#A9A2A6]" /></div>}

        {!loading && error && (
          <div className="mt-4 bg-white rounded-[20px] px-8 py-12 flex flex-col items-center text-center">
            <AlertCircle className="w-6 h-6 text-[#D0685E]" strokeWidth={2} />
            <p className="mt-3 text-[15px] font-bold text-[#3F383C]">{t('seller.productQna.loadFail', { defaultValue: '목록을 불러오지 못했어요' })}</p>
            <button onClick={load} className="mt-4 h-12 px-6 rounded-xl bg-[#F1EDEF] text-[#3F383C] text-[15px] font-bold">
              {t('common.retry', { defaultValue: '다시 시도' })}
            </button>
          </div>
        )}

        {!loading && !error && rows.length === 0 && (
          <div className="mt-4 bg-white rounded-[20px] px-8 py-12 flex flex-col items-center text-center">
            <MessageCircleQuestion className="w-6 h-6 text-[#B7B0B4]" strokeWidth={1.9} />
            <p className="mt-3 text-[15px] font-bold text-[#3F383C]">{t('seller.productQna.empty', { defaultValue: '아직 들어온 문의가 없어요' })}</p>
          </div>
        )}

        {!loading && !error && rows.length > 0 && (
          <ul className="mt-4 flex flex-col gap-3">
            {rows.map((r) => <QuestionCard key={r.id} row={r} onSaved={load} />)}
          </ul>
        )}
      </div>
    </SellerLayout>
  )
}

function QuestionCard({ row, onSaved }: { row: Row; onSaved: () => void }) {
  const { t } = useTranslation()
  const [editing, setEditing] = useState(!row.answer)
  const [text, setText] = useState(row.answer || '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  async function save() {
    if (!text.trim()) return
    setBusy(true); setErr(null)
    try {
      await api.put(`/api/products/qna/answer/${row.id}`, { answer: text.trim() })
      setEditing(false); onSaved()
    } catch (e: unknown) {
      setErr((e as { response?: { data?: { error?: string } } })?.response?.data?.error || t('seller.productQna.saveFail', { defaultValue: '답변을 저장하지 못했어요' }))
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="bg-white rounded-[16px] p-4">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[12px] font-bold text-[#8A8288] truncate">{row.product_name || `#${row.product_id}`}</span>
        <span className={`shrink-0 text-[12px] font-bold px-2 py-1 rounded-md ${row.status === 'open' ? 'text-[#B0576A] bg-[#EAF1FE]' : 'text-[#2E7D5B] bg-[#E6F3EC]'}`}>
          {row.status === 'open' ? t('seller.productQna.open', { defaultValue: '답변 대기' }) : t('seller.productQna.answered', { defaultValue: '답변 완료' })}
        </span>
      </div>
      <p className="mt-2 text-[15px] text-[#1A1719] whitespace-pre-wrap break-words">
        {!!row.is_secret && <Lock className="inline h-3 w-3 mr-1 text-[#8A8288]" aria-label={t('seller.productQna.secret', { defaultValue: '비밀글' })} />}
        {row.question}
      </p>
      <p className="mt-1 text-[12px] text-[#9A9298]">{formatKSTDate(row.created_at)}</p>

      {editing ? (
        <div className="mt-3">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={QNA_MAX_LEN}
            rows={3}
            placeholder={t('seller.productQna.placeholder', { defaultValue: '손님에게 보일 답변을 적어 주세요' })}
            className="w-full px-3 py-3 rounded-xl border border-[#E2DDDF] text-[15px] text-[#1A1719] bg-white resize-none"
          />
          {err && <p role="alert" className="mt-1 text-[12px] text-[#B0443A]">{err}</p>}
          <div className="mt-2 flex justify-end gap-2">
            {row.answer && (
              <button onClick={() => { setEditing(false); setText(row.answer || '') }} disabled={busy} className="h-10 px-4 rounded-xl bg-[#F1EDEF] text-[#3F383C] text-[13px] font-bold">
                {t('common.cancel', { defaultValue: '취소' })}
              </button>
            )}
            <button onClick={save} disabled={busy || !text.trim()} className="ur-btn ur-btn-md ur-btn-primary h-10 px-4 text-[13px] disabled:opacity-50">
              {t('seller.productQna.submit', { defaultValue: '답변 등록' })}
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3 rounded-[10px] bg-[#F7F5F6] px-3 py-3">
          <p className="text-[12px] font-bold text-[#9A9298] mb-1">{t('seller.productQna.myAnswer', { defaultValue: '내 답변' })}</p>
          <p className="text-[13px] text-[#4A4448] whitespace-pre-wrap break-words">{row.answer}</p>
          <button onClick={() => setEditing(true)} className="mt-2 text-[12px] font-bold text-[#6B6469] underline">
            {t('seller.productQna.edit', { defaultValue: '고쳐 쓰기' })}
          </button>
        </div>
      )}
    </li>
  )
}
