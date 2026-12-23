import { useTranslation } from '@/lib/i18n-lite'
import { Loader2 } from 'lucide-react'
import Fold from '@/pages/owner-kit/Fold'
import type { BusinessInfo, BusinessFormData } from './types'

type Field = Exclude<keyof BusinessFormData, 'onnuri_merchant'>

/**
 * 🧾 사업자 정보 — 2026-12-23 (대표 *"최대한 심플하고 쉽게. 그렇다고 부연설명을 넣어달라는거 아니야. UX UI 상으로"*).
 *   상자·안내사항·칸 아래 설명을 걷고 **꼭 채우는 칸만** 보인다. 가끔 쓰는 넷(업태·업종·통신판매업신고번호·온누리)은 접는다.
 *   주소는 칸 하나다 — 누르면 주소 검색이 뜨고, 우편번호는 고른 주소 앞에 붙어 보인다(값은 그대로 따로 저장된다).
 *   버튼 이름은 '저장' 하나(종전: 안내는 [저장], 버튼은 '정보 수정하기' 라 어디를 눌러야 할지 몰랐다).
 * 🔴 접힌 칸에 `required` 를 넣지 말 것 — 비어 있으면 브라우저가 저장을 말없이 막는다.
 */
const INPUT = 'w-full min-h-[48px] rounded-xl border border-gray-300 bg-white px-4 text-[15px] text-gray-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 disabled:bg-gray-100 disabled:cursor-not-allowed'
const LABEL = 'mb-2 block text-[13px] font-medium text-gray-700'

export default function BusinessInfoForm({
  businessInfo, formData, editMode, submitting, onSubmit, onChange, onAddressSearch, onEnterEditMode, onCancelEdit, onToggleOnnuri,
}: {
  businessInfo: BusinessInfo | null
  formData: BusinessFormData
  editMode: boolean
  submitting: boolean
  onSubmit: (e: React.FormEvent) => void
  onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void
  onAddressSearch: () => void
  onEnterEditMode: () => void
  onCancelEdit: () => void
  onToggleOnnuri: (v: boolean) => void
}) {
  const { t } = useTranslation()
  const locked = !!businessInfo?.is_verified && !editMode

  const field = (name: Field, label: string, placeholder: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block">
      <span className={LABEL}>{label}</span>
      <input type="text" name={name} value={formData[name]} onChange={onChange} placeholder={placeholder} disabled={locked} className={INPUT} {...extra} />
    </label>
  )

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      {field('business_number', t('seller.businessNumber'), '000-00-00000', { required: true, maxLength: 12, inputMode: 'numeric' })}
      {field('business_name', t('seller.businessName'), t('seller.businessNamePlaceholder'), { required: true })}
      {field('ceo_name', t('seller.representative'), t('seller.representativePlaceholder'), { required: true })}

      <div>
        <span className={LABEL}>{t('seller.businessAddress')}</span>
        <button type="button" onClick={onAddressSearch} disabled={locked} data-testid="biz-address"
          className={`${INPUT} flex items-center gap-2 py-2 text-left`}>
          <span className={`min-w-0 flex-1 ${formData.address ? '' : 'text-gray-400'}`}>
            {formData.address ? `${formData.postal_code ? `(${formData.postal_code}) ` : ''}${formData.address}` : t('seller.addressSearch')}
          </span>
          {!locked && formData.address && <span className="shrink-0 text-[13px] font-medium text-brand-text">{t('common.change', { defaultValue: '바꾸기' })}</span>}
        </button>
        {formData.address && (
          <input type="text" name="address_detail" value={formData.address_detail} onChange={onChange} disabled={locked}
            placeholder={t('seller.detailAddress')} aria-label={t('seller.detailAddress')} className={`${INPUT} mt-2`} />
        )}
      </div>

      {field('phone', t('seller.phoneNumber'), '02-1234-5678', { required: true, type: 'tel', maxLength: 13 })}
      {field('email', t('seller.emailLabel'), 'business@example.com', { required: true, type: 'email' })}

      <Fold title={t('seller.bizMore', { defaultValue: '더 입력하기' })} className="border-y border-rule" testId="biz-more">
        <div className="space-y-5 pt-1">
          <div className="grid grid-cols-2 gap-3">
            {field('business_type', t('seller.businessType'), t('seller.businessTypePlaceholder'))}
            {field('business_category', t('seller.businessCategory'), t('seller.businessCategoryPlaceholder'))}
          </div>
          {/* 전자상거래법 표시 항목 — 유어샵(/u/·/profile) 판매자 정보에 공개된다(2026-07-01). */}
          {field('mail_order_number', t('seller.mailOrderNumber', { defaultValue: '통신판매업신고번호' }), t('seller.mailOrderNumberPlaceholder', { defaultValue: '예: 2026-서울강남-01234' }))}
          {/* 🏪 2026-07-05: 온누리상품권 가맹 여부 — 동네딜 카드/상세·상권관에 뱃지로 공개 표시. */}
          <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-[15px] text-gray-900">
            <input type="checkbox" id="onnuri_merchant" checked={!!formData.onnuri_merchant} disabled={locked}
              onChange={(e) => onToggleOnnuri(e.target.checked)} className="h-5 w-5 accent-blue-600 disabled:cursor-not-allowed" />
            {t('seller.onnuriMerchant', { defaultValue: '온누리상품권 가맹점입니다' })}
          </label>
        </div>
      </Fold>

      {locked ? (
        <button type="button" onClick={onEnterEditMode} className="ur-btn ur-btn-lg w-full bg-gray-100 text-gray-900">
          {t('seller.requestInfoEdit')}
        </button>
      ) : (
        <div className="flex gap-2">
          {editMode && (
            <button type="button" onClick={onCancelEdit} className="ur-btn ur-btn-lg flex-1 bg-gray-100 text-gray-900">{t('common.cancel')}</button>
          )}
          <button type="submit" disabled={submitting} className="ur-btn ur-btn-lg ur-btn-primary flex-[2]">
            {submitting && <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />}
            {submitting ? t('seller.savingInfo') : editMode ? t('seller.requestEdit') : t('common.save')}
          </button>
        </div>
      )}
    </form>
  )
}
