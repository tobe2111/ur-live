/**
 * 🛡️ 2026-05-28 (대신 올린 이용권 승인 — docs/SERVICE_MODEL.md §6):
 *   크리에이터/에이전시가 우리 매장 공구를 대행 등록 (is_active=0, registration_approved=0).
 *   매장 사장님이 검토 후 승인 → 공개 / 거부 → 삭제.
 *
 * 라이트 테마 고정 (대시보드 룰 — 다크 variant 금지).
 */

import { useState } from 'react'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import api from '@/lib/api'
import SEO from '@/components/SEO'
import SellerLayout from '@/components/SellerLayout'
import { toast } from '@/hooks/useToast'
import { formatWon } from '@/utils/format'
import { confirmDialog } from '@/components/ui/confirm-dialog'

interface ProxyProduct {
  id: number
  name: string
  price: number
  stock: number | null
  category: string | null
  image_url: string | null
  created_at: string
  registered_by_user_id: number | null
  registrar_handle: string | null
}

export default function SellerProxyProductsPage() {
  // 🛡️ 2026-06-03 Tier2(대시보드): 수동 페칭 → useApiQuery.
  const { data: items = [], isLoading: loading, refetch } = useApiQuery<ProxyProduct[]>(
    ['seller', 'proxy-products'], '/api/seller/analytics/proxy-products',
    { select: (r: any) => (r?.success ? r.data || [] : []) },
  )
  const [busy, setBusy] = useState<number | null>(null)
  const load = () => refetch()

  async function act(id: number, action: 'approve' | 'reject') {
    if (action === 'reject' && !(await confirmDialog({ message: '이 이용권을 거절할까요? 올린 내용이 지워져요.', danger: true }))) return
    setBusy(id)
    try {
      const res = await api.post(`/api/seller/analytics/proxy-products/${id}/${action}`, {})
      if (res.data?.success) {
        toast.success(action === 'approve' ? '승인했어요. 이제 손님에게 보여요' : '거절했어요')
        refetch()
      } else {
        toast.error(res.data?.error || '처리 실패')
      }
    } catch {
      toast.error('처리 중 오류')
    } finally {
      setBusy(null)
    }
  }

  return (
    <SellerLayout title="대신 올린 이용권 승인">
      <SEO title="대신 올린 이용권 승인 - 유어딜" description="대신 올린 이용권 확인" url="/seller/proxy-products" />

        <div className="max-w-3xl mx-auto px-4 py-4">
          <div className="bg-white border border-rule rounded-xl p-3 text-xs text-gray-700 leading-relaxed">
            다른 사람이 우리 가게를 대신해 올린 이용권이에요. 확인하고 승인하면 손님에게 보여요.
            판매한 돈은 언제나 우리 가게로 들어와요.
          </div>
        </div>

        <div className="max-w-3xl mx-auto px-4 space-y-2">
          {loading ? (
            <div className="text-center py-12 text-gray-400 text-sm">로딩 중...</div>
          ) : items.length === 0 ? (
            <div className="text-center py-16 text-gray-400 text-sm">확인할 이용권이 없어요.</div>
          ) : (
            items.map((p) => (
              <div key={p.id} className="bg-white rounded-xl border border-gray-200 p-4">
                <div className="flex gap-3">
                  {p.image_url && (
                    <img src={p.image_url} alt="" className="w-16 h-16 rounded-lg object-cover shrink-0" />
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-gray-900 truncate">{p.name}</p>
                    <p className="text-sm text-gray-700">{formatWon(p.price)}{p.stock != null && <span className="text-gray-400"> · 재고 {p.stock}</span>}</p>
                    <p className="text-xs text-gray-400 mt-0.5">
                      {p.category || '카테고리 없음'} · 등록자 {p.registrar_handle ? '@' + p.registrar_handle : `#${p.registered_by_user_id}`}
                    </p>
                  </div>
                </div>
                <div className="flex gap-2 mt-3">
                  <button onClick={() => act(p.id, 'approve')} disabled={busy === p.id} className="ur-btn ur-btn-md ur-btn-primary flex-1">
                    승인하고 공개
                  </button>
                  <button onClick={() => act(p.id, 'reject')} disabled={busy === p.id} className="px-4 py-2 border border-gray-300 text-gray-600 text-sm font-bold rounded-lg disabled:opacity-50">
                    거절
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
    </SellerLayout>
  )
}
