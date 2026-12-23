/** 🗑️ 상품 삭제 — 목록의 빨간 버튼 대신 수정 화면 맨 아래 조용한 글자 하나(2026-12-23 대표 *"심플해야하고"*). 확인 창은 그대로 뜬다. */
import { useState } from 'react'
import { useTranslation } from '@/lib/i18n-lite'
import api from '@/lib/api'
import { toast } from '@/hooks/useToast'
import { confirmDialog } from '@/components/ui/confirm-dialog'

export default function DeleteProductLink({ productId, onDeleted }: { productId: number; onDeleted: () => void }) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  async function remove() {
    if (busy || !(await confirmDialog({ message: t('seller.confirmDeleteProduct'), danger: true }))) return
    setBusy(true)
    try {
      const r = await api.delete(`/api/seller/products/${productId}`, { headers: { Authorization: `Bearer ${localStorage.getItem('seller_token')}` } })
      if (!r.data?.success) throw new Error(r.data?.error)
      toast.success(t('seller.productDeleted'))
      onDeleted()
    } catch (e: unknown) {
      const err = e as { response?: { data?: { error?: string } } }
      toast.error(err.response?.data?.error || t('seller.productDeleteFailed'))
    } finally { setBusy(false) }
  }
  return (
    <div className="mt-6 text-center">
      <button type="button" onClick={() => void remove()} disabled={busy} data-testid="product-delete"
        className="min-h-[44px] px-4 text-[13px] text-gray-500 underline underline-offset-2 disabled:opacity-50">
        {t('common.delete')}
      </button>
    </div>
  )
}
