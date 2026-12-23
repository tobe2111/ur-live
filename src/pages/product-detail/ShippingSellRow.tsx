/**
 * 📦🤝 택배 상품 상세 — "이 상품 팔기 · 딜 N%" 한 줄 (2026-12-13 대표 *"모두 해줘. 기존 유어딜 시스템에서 가져올 수 있는 것들 다 해줘"*)
 *
 * 이용권 상세의 팔기 줄(`SellThisCard`)과 같은 딜 % 조회(`deal-for-seller` — 결제와 같은 판정)·같은 담기 API
 * (`curatorApi.addPin`)·같은 링크 모양(`/u/{handle}/p/{id}`)이다. 누르면 내 유어샵에 담고 링크를 복사한다.
 * 🔴 **왜 `SellThisCard`·`SellThisSheet`·`usePinAction` 을 그대로 쓰지 않나**: 이용권 상세가 그 묶음을 첫 화면에
 *   싣는다. 상품 상세가 같은 모듈을 불러오면 묶음기가 둘이 함께 쓰는 봉투를 새로 쪼개 **이용권 상세 첫 화면 청크가
 *   2개 늘었다**(CI `surface-chunk-runtime` 33 → 35, 2026-12-13 실측). 그래서 여기는 이미 상품 쪽과 나눠 쓰는
 *   `curatorApi` 만 부른다. 체험단(무상 체험)은 이용권 전용이라 이 줄에는 없다.
 */
import { useEffect, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import api from '@/lib/api'
import { getUserIdSync } from '@/utils/auth'
import { toast } from '@/hooks/useToast'
import { curatorApi } from '@/features/curator/api/curator-api'
import { copyText } from '@/lib/copy-text'

type Deal = number | null | 'loading' // null 로그아웃(묻지 않음), 0 약정 없음, N 은 딜 N%

async function copyLink(productId: number, handle: string | null | undefined, userId: string): Promise<boolean> {
  try {
    const url = handle ? `${window.location.origin}/u/${handle}/p/${productId}` : `${window.location.origin}/products/${productId}?ref=${userId}`
    await copyText(url)
    return true
  } catch { return false }
}

export default function ShippingSellRow({ productId, sellerId }: { productId: number; sellerId: number | null }) {
  const [deal, setDeal] = useState<Deal>(() => (getUserIdSync() ? 'loading' : null))
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const id = Number(sellerId)
    if (!Number.isFinite(id) || id <= 0) return
    if (!getUserIdSync()) { setDeal(null); return } // 로그아웃이면 묻지 않는다(401)
    let alive = true
    api.get(`/api/influencer-settlement/deal-for-seller/${id}?product_id=${productId}`)
      .then((r) => { const d = r.data?.data; if (alive) setDeal(d?.active && Number(d.commission_pct) > 0 ? Number(d.commission_pct) : 0) })
      .catch(() => { if (alive) setDeal(0) })
    return () => { alive = false }
  }, [sellerId, productId])

  async function sell() {
    const uid = getUserIdSync()
    if (!uid) { window.location.href = `/login?returnUrl=${encodeURIComponent(window.location.pathname + window.location.search)}&intent=pin`; return }
    if (busy) return
    setBusy(true)
    try {
      const r = await curatorApi.addPin(productId).catch((e) => (e?.response?.data ?? { success: false })) as { success: boolean; code?: string; handle?: string | null }
      if (!r.success && r.code !== 'ALREADY_PINNED') { toast.error('담지 못했어요. 다시 시도해 주세요'); return }
      const copied = await copyLink(productId, r.handle, String(uid))
      toast.success((r.success ? '유어샵에 담았어요' : '이미 담은 상품이에요') + (copied ? ' · 링크 복사됨' : ''))
    } finally { setBusy(false) }
  }

  if (!(productId > 0)) return null
  const pct = typeof deal === 'number' && deal > 0 ? deal : null
  return (
    <button type="button" onClick={sell} disabled={busy} className="block w-full bg-transparent px-4 py-3 text-left">
      <span className="flex items-center gap-3">
        <span className="min-w-0 flex-1 text-[15px] font-medium text-gray-900 dark:text-white">이 상품 팔기</span>
        {deal !== null && (
          <span className={`shrink-0 text-[13px] ${deal === 'loading' ? 'invisible' : ''} ${pct ? 'font-medium text-brand-text' : 'text-gray-500 dark:text-gray-400'}`}>
            {pct ? `소개비 ${pct}%` : deal === 'loading' ? '소개비 00%' : '소개비 없음'}
          </span>
        )}
        <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" strokeWidth={1.6} aria-hidden="true" />
      </span>
      <span className="mt-1 block text-[13px] leading-[1.5] text-gray-500 dark:text-gray-400">
        {pct
          ? `내 유어샵에 담고 링크를 복사해요. 내 링크로 들어온 손님이 사면 결제액(배송비 제외)의 ${pct}%를 받고, 배송 완료 후 반품 기간(7일)이 지나면 확정돼요.`
          : '내 유어샵에 담고 링크를 복사해요.'}
      </span>
    </button>
  )
}
