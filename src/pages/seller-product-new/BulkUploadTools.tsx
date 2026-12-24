import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from '@/lib/i18n-lite'
import BulkUploadModal from '@/components/BulkUploadModal'
import { downloadSellerTemplate } from '@/utils/product-template'

/** 양식 받기 → 적은 파일 올리기. 읽고 등록하는 일은 상품 목록과 같은 창(`BulkUploadModal`)이 한다. */
export default function BulkUploadTools() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [added, setAdded] = useState(false)
  return (
    <div className="grid grid-cols-2 gap-2">
      <button type="button" onClick={downloadSellerTemplate} className="ur-btn ur-btn-lg bg-gray-100 text-gray-700">{t('seller.bulkUploadTemplate')}</button>
      <button type="button" onClick={() => setOpen(true)} className="ur-btn ur-btn-lg bg-gray-100 text-gray-700">{t('seller.products.csvBulkUpload')}</button>
      <BulkUploadModal open={open} tokenKey="seller_token" onSuccess={() => setAdded(true)}
        onClose={() => { setOpen(false); if (added) navigate('/seller/products') }} />
    </div>
  )
}
