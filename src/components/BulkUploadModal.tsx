/**
 * 📄 엑셀로 상품 한 번에 올리기 — 파일을 고르면 무엇이 올라갈지 보여 주고, 버튼을 눌러야 등록한다.
 *
 * 2026-12-24 다시 씀: 양식 머리글과 읽는 이름이 달라 사장님 등록은 0건, 어드민은 결과가 빈 상자로 나왔다.
 *   - 읽기는 `lib/product-sheet`(양식·옵션 묶기·고칠 줄), 파일은 `lib/read-table-file`(엑셀 .xlsx · 한글 CSV).
 *   - 사장님 등록은 한 건씩 **상품 등록과 같은 창구**로 보낸다 — 검증·매장 확정이 두 벌이 되지 않게.
 */
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useTranslation } from '@/lib/i18n-lite'
import api from '@/lib/api'
import { readTableFileAsCsv } from '@/lib/read-table-file'
import { readProductSheet, type SheetError, type SheetProduct } from '@/lib/product-sheet'

interface Props {
  open: boolean
  onClose: () => void
  tokenKey: 'admin_token' | 'seller_token'
  onSuccess?: () => void
}
type Failure = { name: string; error: string }

const errOf = (e: unknown, fallback: string) => (e as { response?: { data?: { error?: string } } }).response?.data?.error || fallback

export default function BulkUploadModal({ open, onClose, tokenKey, onSuccess }: Props) {
  const { t } = useTranslation()
  const fileRef = useRef<HTMLInputElement>(null)
  const [sheet, setSheet] = useState<{ products: SheetProduct[]; errors: SheetError[] } | null>(null)
  const [readError, setReadError] = useState('')
  const [sent, setSent] = useState<number | null>(null)
  const [result, setResult] = useState<{ ok: number; failed: Failure[] } | null>(null)
  const busy = sent !== null

  const close = () => {
    if (busy) return
    setSheet(null); setReadError(''); setResult(null)
    onClose()
  }
  const closeRef = useRef(close)
  closeRef.current = close
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setSheet(null); setResult(null); setReadError('')
    try {
      const read = readProductSheet(await readTableFileAsCsv(file))
      if (!read.products.length && !read.errors.length) setReadError(t('bulkUpload.emptyFile', { defaultValue: '적힌 상품이 없어요' }))
      else setSheet(read)
    } catch (err) {
      setReadError((err as Error).message || t('bulkUpload.unreadable', { defaultValue: '이 파일은 읽을 수 없어요' }))
    }
  }

  async function register() {
    if (!sheet?.products.length || busy) return
    const items = sheet.products
    const headers = { Authorization: `Bearer ${localStorage.getItem(tokenKey)}` }
    const fallback = t('bulkUpload.uploadFailed', { defaultValue: '저장하지 못했어요' })
    const failed: Failure[] = []
    let ok = 0
    setSent(0)
    if (tokenKey === 'admin_token') {
      try {
        const r = await api.post('/api/bulk-upload/upload', {
          products: items.map((p) => ({
            name: p.name, description: p.description, price: String(p.price), original_price: p.original_price ? String(p.original_price) : '',
            stock: String(p.stock), category_main: p.category, main_image_1: p.image_url,
            option_type: p.options[0]?.option_type || '', option_values: p.options.map((o) => o.option_value).join(','),
          })),
        }, { headers })
        const rows = (r.data?.data?.results || []) as Array<{ status: string; name?: string; error?: string }>
        rows.forEach((x) => { if (x.status === 'success') ok++; else failed.push({ name: x.name || '', error: x.error || fallback }) })
      } catch (e) { items.forEach((p) => failed.push({ name: p.name, error: errOf(e, fallback) })) }
    } else {
      for (let i = 0; i < items.length; i++) {
        const { options, ...p } = items[i]
        try {
          const r = await api.post('/api/seller/products', { ...p, original_price: p.original_price ?? undefined }, { headers })
          ok++
          const id = r.data?.data?.id || r.data?.data?.productId
          if (options.length && id) {
            try { await api.post(`/api/seller/products/${id}/options`, { options }, { headers }) } catch {
              failed.push({ name: p.name, error: t('bulkUpload.optionsFailed', { defaultValue: '상품은 올라갔고 옵션만 빠졌어요' }) })
            }
          }
        } catch (e) { failed.push({ name: p.name, error: errOf(e, fallback) }) }
        setSent(i + 1)
      }
    }
    setSent(null)
    setSheet(null)
    setResult({ ok, failed })
    onSuccess?.()
  }

  if (!open) return null
  const total = sheet?.products.length ?? 0
  const errText: Record<SheetError['code'], string> = {
    noName: t('bulkUpload.errNoName', { defaultValue: '상품명이 비었어요' }),
    noPrice: t('bulkUpload.errNoPrice', { defaultValue: '판매가격을 숫자로 적어 주세요' }),
    badStock: t('bulkUpload.errStock', { defaultValue: '재고수량을 숫자로 적어 주세요' }),
    badCategory: t('bulkUpload.errCategory', { defaultValue: '카테고리는 패션·뷰티·식품·전자기기·라이프스타일 중 하나예요' }),
    badImage: t('bulkUpload.errImage', { defaultValue: '이미지 주소는 https:// 로 시작해야 해요' }),
  }

  // 등록 화면 안(움직이는 칸)에서 열려도 화면 전체를 덮게 body 에 그린다.
  return createPortal(
    <div className="fixed inset-0 z-[10700] flex items-end justify-center bg-black/50 sm:items-center sm:p-4" onClick={close} role="presentation">
      <div role="dialog" aria-modal="true" aria-label={t('bulkUpload.title', { defaultValue: '엑셀로 상품 올리기' })} onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90dvh] w-full max-w-lg flex-col rounded-t-xl bg-white p-5 sm:rounded-xl">
        <div className="flex shrink-0 items-center justify-between">
          <h2 className="text-[20px] font-semibold text-gray-900">{t('bulkUpload.title', { defaultValue: '엑셀로 상품 올리기' })}</h2>
          <button type="button" onClick={close} disabled={busy} aria-label={t('bulkUpload.closeAria', { defaultValue: '닫기' })}
            className="-mr-2 flex h-11 w-11 items-center justify-center text-gray-500 disabled:opacity-40"><X className="h-5 w-5" /></button>
        </div>
        <input ref={fileRef} type="file" accept=".xlsx,.csv" onChange={pick} className="hidden" data-testid="bulk-file" />

        <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
          {readError && <p role="alert" className="py-3 text-[15px] text-tone-bad">{readError}</p>}
          {sheet && (
            <>
              <ul className="divide-y divide-rule">
                {sheet.products.map((p) => (
                  <li key={p.name} className="flex items-baseline justify-between gap-3 py-3">
                    <span className="min-w-0 truncate text-[15px] font-medium text-gray-900">{p.name}</span>
                    <span className="flex shrink-0 gap-3 text-[13px] text-gray-500 tabular-nums">
                      {p.options.length > 0 && <span>{t('bulkUpload.optionCount', { count: p.options.length, defaultValue: `옵션 ${p.options.length}개` })}</span>}
                      <span className="text-gray-900">{p.price.toLocaleString('ko-KR')}원</span>
                    </span>
                  </li>
                ))}
              </ul>
              {sheet.errors.length > 0 && (
                <ul className="mt-3 space-y-1 text-[13px] text-tone-bad">
                  {sheet.errors.map((e) => (
                    <li key={e.line}>{t('bulkUpload.line', { line: e.line, defaultValue: `${e.line}번째 줄` })}: {errText[e.code]}</li>
                  ))}
                </ul>
              )}
            </>
          )}
          {result && (
            <div role="status" className="py-3">
              <p className="text-[16px] font-semibold text-gray-900">{t('bulkUpload.done', { count: result.ok, defaultValue: `${result.ok}개 등록했어요` })}</p>
              {result.failed.length > 0 && (
                <ul className="mt-3 space-y-1 text-[13px] text-tone-bad">
                  {result.failed.map((f, i) => <li key={i}>{f.name}: {f.error}</li>)}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="mt-5 flex shrink-0 gap-2">
          {result ? (
            <button type="button" onClick={close} className="ur-btn ur-btn-lg ur-btn-block ur-btn-primary">{t('bulkUpload.close', { defaultValue: '닫기' })}</button>
          ) : (
            <>
              <button type="button" onClick={() => fileRef.current?.click()} disabled={busy}
                className={`ur-btn ur-btn-lg flex-1 ${total ? 'bg-gray-100 text-gray-700' : 'ur-btn-primary'}`}>
                {total ? t('bulkUpload.reselect', { defaultValue: '다른 파일' }) : t('bulkUpload.selectFile', { defaultValue: '파일 고르기' })}
              </button>
              {total > 0 && (
                <button type="button" onClick={() => void register()} disabled={busy} className="ur-btn ur-btn-lg ur-btn-primary relative flex-[2] overflow-hidden disabled:opacity-100">
                  {busy && <span aria-hidden className="absolute inset-y-0 left-0 w-full origin-left bg-white/25 transition-transform duration-300 motion-reduce:transition-none" style={{ transform: `scaleX(${(sent ?? 0) / total})` }} />}
                  <span className="relative tabular-nums">
                    {busy ? t('bulkUpload.uploading', { done: sent ?? 0, total, defaultValue: `등록 중 ${sent ?? 0} / ${total}` })
                      : t('bulkUpload.register', { count: total, defaultValue: `${total}개 등록하기` })}
                  </span>
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
