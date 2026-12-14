/**
 * 🔎 상품별 **외부 검색(구글·네이버 등) 노출** 켜고 끄기 — 2026-12-14 대표.
 *   끄면 그 상품 상세에 noindex 가 붙고 sitemap 에서 빠진다. 사이트 안 목록·검색·링크 공유는 그대로다.
 *   API `GET/PUT /api/seller/gb/:id/search-visibility` · SSOT `shared/search-visibility.ts`.
 */
import { useEffect, useState } from 'react'
import api from '@/lib/api'
import { isAgencySeatToken } from '@/shared/agency-seat-token'

export default function SearchVisibilityPanel({ productId }: { productId: number }) {
  // 외부 검색 노출은 사장님 결정 — 에이전시 좌석엔 서버가 닫혀 있고(`agency-product-scope`) 칸도 안 그린다.
  if (isAgencySeatToken(localStorage.getItem('seller_token'))) return null
  return <Panel productId={productId} />
}

function Panel({ productId }: { productId: number }) {
  const [hidden, setHidden] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  useEffect(() => {
    api.get(`/api/seller/gb/${productId}/search-visibility`).then((r) => {
      if (r.data?.success) setHidden(r.data.data.hidden === true)
    }).catch(() => setHidden(null))
  }, [productId])

  const save = async (next: boolean) => {
    setBusy(true); setMsg(null)
    try {
      const r = await api.put(`/api/seller/gb/${productId}/search-visibility`, { hidden: next })
      if (r.data?.success) { setHidden(next); setMsg(next ? '구글 등 외부 검색에 안 보이게 했어요. 1분 안에 반영돼요.' : '외부 검색에 다시 보이게 했어요.') }
      else setMsg(r.data?.error || '저장하지 못했어요')
    } catch { setMsg('저장하지 못했어요') } finally { setBusy(false) }
  }

  if (hidden === null) return null
  return (
    <section className="rounded-xl bg-white p-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-[16px] font-semibold text-gray-900">구글 등 외부 검색 노출</h2>
          <p className="mt-1 text-[13px] text-gray-500">끄면 구글·네이버 같은 검색 사이트에 이 상품이 안 나와요. 유어딜 안에서는 그대로 보여요.</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={!hidden}
          aria-label="외부 검색 노출"
          disabled={busy}
          onClick={() => save(!hidden)}
          className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-40 ${hidden ? 'bg-gray-300' : 'bg-brand'}`}
        >
          <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${hidden ? 'left-1' : 'left-6'}`} />
        </button>
      </div>
      {msg && <p className="mt-3 text-[13px] text-gray-600">{msg}</p>}
    </section>
  )
}
