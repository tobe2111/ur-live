/**
 * 💬 2026-12-14 상품 문의(Q&A) — 상세 화면 리뷰 아래. 사기 **전에** 물어볼 곳.
 *   서버 `/api/products/qna/:productId`(features/products/api/product-qna.routes.ts).
 *   첫 화면 요청을 늘리지 않으려고 이 구역이 화면 가까이 올 때 목록을 받는다.
 *   비밀글은 쓴 사람·판매자만 내용이 보이고, 나머지에겐 "비밀글이에요" 한 줄.
 */
import { useEffect, useRef, useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { Lock } from 'lucide-react'
import { useTranslation } from '@/lib/i18n-lite'
import api from '@/lib/api'
import { toast } from '@/hooks/useToast'
import { formatKSTDate } from '@/utils/date'
import { QNA_MAX_LEN } from '@/shared/product-qna'

interface QnaItem {
  id: number
  is_secret: boolean
  mine: boolean
  asker: string
  question: string | null
  answer: string | null
  answered: boolean
  answered_at: string | null
  created_at: string
}

export default function ProductQna({ productId, isLoggedIn }: { productId: string | number; isLoggedIn: boolean }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const ref = useRef<HTMLElement>(null)
  const [near, setNear] = useState(false)
  const [items, setItems] = useState<QnaItem[]>([])
  const [total, setTotal] = useState(0)
  const [state, setState] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle')
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [secret, setSecret] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el || near) return
    if (typeof IntersectionObserver === 'undefined') { setNear(true); return }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setNear(true); io.disconnect() } }, { rootMargin: '100px' })
    io.observe(el)
    return () => io.disconnect()
  }, [near])

  const load = useCallback(() => {
    setState('loading')
    api.get(`/api/products/qna/${productId}`)
      .then((r) => { setItems(Array.isArray(r.data?.data) ? r.data.data : []); setTotal(Number(r.data?.total) || 0); setState('ok') })
      .catch(() => setState('error'))
  }, [productId])

  useEffect(() => { if (near) load() }, [near, load])

  async function submit() {
    const q = text.trim()
    if (q.length < 2) return
    setBusy(true)
    try {
      const r = await api.post(`/api/products/qna/${productId}`, { question: q, is_secret: secret })
      if (r.data?.success) {
        toast.success(t('productQna.sent', { defaultValue: '문의를 남겼어요. 답이 오면 알려드릴게요.' }))
        setText(''); setSecret(false); setOpen(false); load()
      } else toast.error(r.data?.error || t('productQna.fail', { defaultValue: '문의를 남기지 못했어요' }))
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error || t('productQna.fail', { defaultValue: '문의를 남기지 못했어요' }))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section ref={ref} id="qna" className="px-5 py-6">
      <div className="flex items-center justify-between mb-4">
        <p className="text-[13px] font-medium text-gray-900 dark:text-white">
          {t('productQna.title', { defaultValue: '상품 문의' })} <span className="text-gray-400 dark:text-gray-500 font-normal">({total})</span>
        </p>
        {!open && (
          <button
            onClick={() => (isLoggedIn ? setOpen(true) : navigate(`/login?returnUrl=${encodeURIComponent(`/products/${productId}#qna`)}`))}
            className="text-[12px] font-medium text-brand-text active:opacity-70"
          >
            {t('productQna.ask', { defaultValue: '문의하기' })}
          </button>
        )}
      </div>

      {open && (
        <div className="mb-5">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={QNA_MAX_LEN}
            rows={3}
            placeholder={t('productQna.placeholder', { defaultValue: '사이즈·배송·재고처럼 궁금한 점을 적어 주세요' })}
            className="w-full px-4 py-3 border border-gray-300 dark:border-[#3A3A3A] rounded-xl text-[15px] text-gray-900 dark:text-white bg-white dark:bg-[#11141C] resize-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          />
          <div className="mt-2 flex items-center justify-between">
            <label className="flex items-center gap-2 text-[13px] text-gray-600 dark:text-gray-300">
              <input type="checkbox" checked={secret} onChange={(e) => setSecret(e.target.checked)} className="h-4 w-4" />
              {t('productQna.secret', { defaultValue: '비밀글 (판매자만 봐요)' })}
            </label>
            <div className="flex gap-2">
              <button onClick={() => setOpen(false)} disabled={busy} className="px-4 py-2 text-[13px] text-gray-600 dark:text-gray-300 rounded-full bg-gray-50 dark:bg-[#1D1F29]">
                {t('common.cancel', { defaultValue: '취소' })}
              </button>
              <button onClick={submit} disabled={busy || text.trim().length < 2} className="px-4 py-2 text-[13px] font-medium text-white rounded-full bg-brand disabled:opacity-50">
                {t('productQna.submit', { defaultValue: '등록' })}
              </button>
            </div>
          </div>
        </div>
      )}

      {state === 'error' && (
        <button onClick={load} className="text-[13px] text-gray-500 dark:text-gray-400 underline">
          {t('productQna.loadFail', { defaultValue: '문의를 불러오지 못했어요 · 다시 시도' })}
        </button>
      )}
      {state === 'ok' && items.length === 0 && (
        <p className="text-[13px] text-gray-500 dark:text-gray-400">{t('productQna.empty', { defaultValue: '아직 문의가 없어요. 궁금한 점을 먼저 물어보세요.' })}</p>
      )}
      {items.length > 0 && (
        <ul className="divide-y divide-gray-100 dark:divide-[#2C2F35]">
          {items.map((q) => (
            <li key={q.id} className="py-4">
              <div className="flex items-center gap-2 text-[12px] text-gray-500 dark:text-gray-400">
                <span className={q.answered ? 'text-brand-text font-medium' : ''}>
                  {q.answered ? t('productQna.answered', { defaultValue: '답변 완료' }) : t('productQna.waiting', { defaultValue: '답변 대기' })}
                </span>
                <span>·</span>
                <span>{q.mine ? t('productQna.mine', { defaultValue: '내 문의' }) : q.asker}</span>
                <span className="ml-auto">{formatKSTDate(q.created_at)}</span>
              </div>
              {q.question == null ? (
                <p className="mt-2 flex items-center gap-1 text-[13px] text-gray-500 dark:text-gray-400">
                  <Lock className="h-3 w-3" aria-hidden="true" /> {t('productQna.secretHidden', { defaultValue: '비밀글이에요' })}
                </p>
              ) : (
                <>
                  <p className="mt-2 text-[15px] text-gray-900 dark:text-white whitespace-pre-wrap break-words">{q.question}</p>
                  {q.answer && (
                    <div className="mt-2 pl-3">
                      <p className="text-[12px] font-medium text-brand-text">{t('productQna.sellerAnswer', { defaultValue: '판매자 답변' })}</p>
                      <p className="mt-1 text-[13px] text-gray-700 dark:text-gray-200 whitespace-pre-wrap break-words">{q.answer}</p>
                    </div>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
