/**
 * ✅ 대신 올린 이용권 승인 (2026-05-28 — docs/SERVICE_MODEL.md §6 · 2026-12-24 단순화)
 *   다른 사람이 우리 가게를 대신해 올린 이용권(is_active=0, registration_approved=0)을 사장님이 승인하면 공개, 거절하면 지워진다.
 *   판 돈은 언제나 가게로 들어온다.
 */
import { useState } from 'react'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import api from '@/lib/api'
import SEO from '@/components/SEO'
import SellerLayout from '@/components/SellerLayout'
import { DashboardLoading } from '@/components/dashboard'
import NextStep from '@/pages/owner-kit/NextStep'
import { toast } from '@/hooks/useToast'
import { formatPrice } from '@/utils/format'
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
  const q = useApiQuery<ProxyProduct[]>(['seller', 'proxy-products'], '/api/seller/analytics/proxy-products',
    { select: (r: any) => (r?.success ? r.data || [] : []) })
  const items = q.data ?? []
  const [busy, setBusy] = useState<number | null>(null)

  async function act(id: number, action: 'approve' | 'reject') {
    if (action === 'reject' && !(await confirmDialog({ message: '이 이용권을 거절할까요? 올린 내용이 지워져요.', danger: true }))) return
    setBusy(id)
    try {
      const res = await api.post(`/api/seller/analytics/proxy-products/${id}/${action}`, {})
      if (!res.data?.success) { toast.error(res.data?.error || '처리하지 못했어요. 다시 눌러 주세요'); return }
      toast.success(action === 'approve' ? '승인했어요. 이제 손님에게 보여요' : '거절했어요')
      void q.refetch()
    } catch {
      toast.error('처리하지 못했어요. 다시 눌러 주세요')
    } finally {
      setBusy(null)
    }
  }

  return (
    <SellerLayout title="대신 올린 이용권 승인">
      <SEO title="대신 올린 이용권 승인 - 유어딜" description="대신 올린 이용권 확인" url="/seller/proxy-products" />
      <div className="mx-auto max-w-xl">
        {q.isLoading ? <DashboardLoading /> : q.isError ? (
          <p className="py-12 text-center text-[15px] text-ink-soft">불러오지 못했어요.{' '}
            <button type="button" onClick={() => { void q.refetch() }} className="font-medium text-brand-text">다시 불러오기</button></p>
        ) : items.length === 0 ? (
          <NextStep title="확인할 이용권이 없어요" desc="누가 우리 가게 이용권을 대신 올리면 여기서 승인해요." />
        ) : (
          <ul className="divide-y divide-rule">
            {items.map((p) => (
              <li key={p.id} className="py-5 first:pt-0">
                <div className="flex items-center gap-3">
                  {p.image_url && <img src={p.image_url} alt="" width={64} height={64} onError={(e) => { e.currentTarget.style.display = 'none' }} className="h-16 w-16 shrink-0 rounded-xl object-cover" />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-medium text-ink">{p.name}</p>
                    <p className="mt-1 text-[16px] font-bold tabular-nums text-ink">{formatPrice(p.price)}</p>
                    {p.registrar_handle && <p className="text-[13px] text-ink-soft">@{p.registrar_handle} 님이 올렸어요</p>}
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-[1fr_2fr] gap-2">
                  <button type="button" onClick={() => void act(p.id, 'reject')} disabled={busy !== null} className="ur-btn ur-btn-md ur-btn-secondary">거절</button>
                  <button type="button" onClick={() => void act(p.id, 'approve')} disabled={busy !== null} className="ur-btn ur-btn-md ur-btn-primary">승인하고 팔기</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </SellerLayout>
  )
}
