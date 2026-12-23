/**
 * 📦 상품 한 줄 (폰) — 누르면 수정, 오른쪽 스위치로 팔기/멈추기 (2026-12-23 대표 *"심플해야하고"*).
 *   종전 한 장에 배지 둘·달러 아이콘·파란 수정·빨간 삭제가 있었다. 삭제는 수정 화면 맨 아래로 옮겼다.
 *   스위치는 누르는 즉시 미끄러지고, 저장이 안 되면 제자리로 돌아온다.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from '@/lib/i18n-lite'
import { cfImage, cfImageOnError } from '@/utils/cf-image'
import { formatNumber } from '@/utils/format'
import SaleSwitch from './SaleSwitch'

export default function ProductRow({ product, onEdit, onToggle }: {
  product: { id: number; name: string; price: number; stock: number; image_url: string; is_active: boolean }
  onEdit: () => void
  /** 바꿨으면 true. 취소·실패면 false — 스위치가 되돌아간다. */
  onToggle: () => Promise<boolean>
}) {
  const { t } = useTranslation()
  const [on, setOn] = useState(!!product.is_active)
  const [busy, setBusy] = useState(false)
  useEffect(() => { setOn(!!product.is_active) }, [product.is_active])
  async function flip() {
    if (busy) return
    const was = on
    setBusy(true); setOn(!was)
    if (!(await onToggle())) setOn(was)
    setBusy(false)
  }
  return (
    <li className="flex items-center gap-3 border-b border-rule py-3 last:border-b-0">
      <button type="button" onClick={onEdit} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <span className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-gray-100">
          {product.image_url?.trim() && <img src={cfImage(product.image_url, { width: 128 })} alt="" loading="lazy" className={`h-full w-full object-cover transition-opacity ${on ? '' : 'opacity-40'}`} onError={(e) => cfImageOnError(e.currentTarget, product.image_url)} />}
        </span>
        <span className="min-w-0 flex-1">
          <span className={`line-clamp-2 text-[15px] font-medium ${on ? 'text-gray-900' : 'text-gray-500'}`}>{product.name}</span>
          <span className="mt-1 block text-[13px] tabular-nums text-gray-500">
            <b className="font-bold text-gray-900">{formatNumber(product.price)}{t('common.won')}</b>
            <span className={`ml-2 ${product.stock > 0 ? '' : 'text-tone-bad'}`}>{product.stock > 0 ? `${t('common.stock')} ${product.stock}` : t('seller.soldOut')}</span>
          </span>
        </span>
      </button>
      <SaleSwitch on={on} disabled={busy} onClick={() => void flip()} label={`${product.name} ${t('seller.onSale')}`}
        caption={on ? t('seller.onSale') : t('seller.notOnSale', { defaultValue: '판매 안 함' })} />
    </li>
  )
}
