/**
 * 🎟️ 이용권 전용 입력 묶음 (SellerProductEditPage 에서 추출 — 2026-08-22, 파일 크기 래칫)
 *
 * ⚠️ **이용권 4종 공통**이다. 예전엔 호출부가 `category === 'meal_voucher'` 로 게이트돼 있어
 *    뷰티·숙박·기타 이용권은 1인당 한도를 처음부터 끝까지 설정할 수 없었다(대표 신고 2026-08-22).
 *    게이트를 다시 좁히지 말 것 — 가드: `src/tests/unit/seller-voucher-limit.test.ts`.
 * ⚠️ 라벨은 "식당"이 아니라 "매장"이다. 뷰티·숙박 이용권에 "식당명"은 거짓말이다.
 */
import AddressField from '@/components/address/AddressField'
import { useTranslation } from '@/lib/i18n-lite'
import { DateInput } from '@/components/ui/date-input'
import { useParams } from 'react-router-dom'
import UnusableDatesField from '../seller-meal-voucher/UnusableDatesField'

type VoucherFormData = {
  restaurant_name: string
  restaurant_address: string
  restaurant_phone: string
  voucher_terms: string
  voucher_expiry: string
  max_per_person: string | number
  group_buy_deadline: string
  store_verify_pin: string
}

export default function VoucherFields({
  formData,
  onChange,
}: {
  formData: VoucherFormData
  onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => void
}) {
  const { t } = useTranslation()
  const { id: productId } = useParams<{ id: string }>()
  const handleChange = onChange
  return (
    <div className="space-y-5">
      <div>
        <label className="block text-[13px] font-medium text-gray-700 mb-1">{t('seller.products.storeName', { defaultValue: '매장명' })}</label>
        <input name="restaurant_name" value={formData.restaurant_name} onChange={handleChange} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-[15px] text-gray-900" />
      </div>
      <div>
        <p className="block text-[13px] font-medium text-gray-700 mb-1">{t('seller.products.storeAddress', { defaultValue: '매장 주소' })}</p>
        <AddressField detail label={t('seller.products.storeAddress', { defaultValue: '매장 주소' })} value={formData.restaurant_address} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-[15px] text-gray-900"
          onChange={(v) => handleChange({ target: { name: 'restaurant_address', value: v } } as React.ChangeEvent<HTMLInputElement>)} />
      </div>
      <div>
        <label className="block text-[13px] font-medium text-gray-700 mb-1">{t('seller.products.storePhone', { defaultValue: '매장 전화번호' })}</label>
        <input name="restaurant_phone" value={formData.restaurant_phone} onChange={handleChange} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-[15px] text-gray-900" />
      </div>
      <div>
        <label className="block text-[13px] font-medium text-gray-700 mb-1">{t('seller.products.voucherTerms')}</label>
        <input name="voucher_terms" value={formData.voucher_terms} onChange={handleChange} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-[15px] text-gray-900" />
      </div>
      {/* 🚫📅 2026-11-29 사용 불가 날짜 — 이 칸은 넣고 빼는 즉시 저장된다(상품 저장 버튼과 별개). */}
      <UnusableDatesField productId={Number(productId) || null} />
      {/* 🧹 2026-12-23: '공구 목표 인원' 칸 제거 — 이용권은 모여서 사는 것이 아니다. 저장된 값은 그대로 보낸다. */}
      <div>
        <label className="block text-[13px] font-medium text-gray-700 mb-1">{t('seller.products.expiryDate')}</label>
        <DateInput type="date" name="voucher_expiry" value={formData.voucher_expiry} onChange={handleChange} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-[15px] text-gray-900" />
      </div>
      {/* 🎯 2026-07-01 (대표 "결제 최대 한도 갯수 1인 당"): 1인당 구매 수량 제한 (0=무제한). */}
      <div>
        <label className="block text-[13px] font-medium text-gray-700 mb-1">1인당 최대 구매 수량</label>
        <input type="number" name="max_per_person" value={formData.max_per_person} onChange={handleChange} min={0} max={99} placeholder="0 = 무제한" className="w-full px-3 py-2 border border-gray-300 rounded-lg text-[15px] text-gray-900" />
        {/* 문구는 서버가 실제로 하는 판정과 같아야 한다 — 서버는 이번 주문 수량이 아니라
            **이미 보유한 이용권(미사용+사용)까지 합쳐** 한도를 넘는지 본다
            (`group-buy.routes.ts /join`). "한 번에 N개"로 읽히면 셀러가 오해한다. */}
        <p className="text-[11px] text-gray-400 mt-1">
          이미 보유한 이용권까지 합쳐서 세요.
        </p>
      </div>
      {/* 🗓️ 2026-09-04 (대표 "마감 개념은 없어"): '판매 마감' 입력 제거. */}
      <div>
        <label className="block text-[13px] font-medium text-gray-700 mb-1">{t('seller.products.storeVerifyPin')}</label>
        <input name="store_verify_pin" value={formData.store_verify_pin} onChange={handleChange} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-[15px] text-gray-900" />
      </div>
    </div>
  )
}
