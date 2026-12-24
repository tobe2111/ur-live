/**
 * 💰 판매가 · 정가 · 재고 — 상품 수정 화면의 가격 블록.
 *
 * 🐛 **왜 생겼나** (2026-09-14 대표 *"이용권 관리 맡아서 해줘"*): 수정 화면에 **정가 칸이 없었다.**
 *   등록 화면(`seller-meal-voucher/VoucherInfoStep`)은 정가와 판매가를 **둘 다** 받는데,
 *   수정 화면은 판매가만 보냈다 — 서버 `PUT /api/seller/products/:id` 는 `original_price` 를
 *   검증(0~1억)하고 저장까지 하는데(seller-orders.routes `original_price = ?`) **화면이 안 보낸 것**이다.
 *   결과: 한 번 등록하면 정가를 영영 못 고치고, 정가가 곧 할인율이라 **표시 할인율이 박제**된다.
 *   라이브 실측(2026-09-14): 셀러 소유 활성 이용권 1건(홍대돈까스 16,500 / 정가 25,000 = 34%).
 *
 * 🔒 **정가는 표시 전용이다 — 청구에 안 닿는다.** 실제 청구액은 판매가(`price`)와 공구 특가로
 *   정해지고, 청구 경로는 정가를 아예 `null` 로 넘긴다(`worker/utils/gb-order-pricing.ts` 의
 *   `resolveGbPricing(s, list, null, …)`). 할인율 표시 규칙 SSOT 는 `shared/price-display.ts`.
 *   ⇒ 이 칸을 잘못 넣어도 사람이 더 내거나 덜 내지 않는다. 틀리면 **할인율 배지가 거짓말**을 한다.
 *
 * ⚠️ 이 파일이 따로 있는 이유는 취향이 아니다 — `SellerProductEditPage.tsx` 가 파일크기 래칫에
 *   **625줄로 동결**돼 있어 그 안에서는 한 줄도 못 늘린다(`scripts/file-size-baseline.json`).
 */
import { useParams } from 'react-router-dom'
import { useTranslation } from '@/lib/i18n-lite'
import NetProceedsCard from '@/pages/seller-meal-voucher/NetProceedsCard'

const INPUT =
  'w-full px-4 py-2 border border-gray-300 rounded-lg text-gray-900 focus:ring-2 focus:ring-blue-500 focus:border-brand'

interface Props {
  price: string
  originalPrice: string
  stock: string
  /** 💰 이용권이면 등록 화면과 같은 마진 계산기를 보인다(2026-10-24). */
  margin?: boolean
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void
}

export default function PriceStockFields({ price, originalPrice, stock, margin, onChange }: Props) {
  const { t } = useTranslation()
  const { id } = useParams<{ id: string }>() // 🧭 계산기가 이 이용권을 맡은 에이전시의 소개비만 보이게(2026-12-14)

  return (
    <>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-[13px] font-medium text-gray-700 mb-2">
            {margin ? t('seller.mealVoucher.sellingPrice') : t('seller.originalPrice')} <span className="text-tone-bad">*</span>
          </label>
          <div className="relative">
            <input
              type="number"
              name="price"
              value={price}
              onChange={onChange}
              placeholder="30000"
              required
              min="0"
              className={INPUT}
            />
          </div>
        </div>

        <div>
          <label className="block text-[13px] font-medium text-gray-700 mb-2">
            {margin ? t('seller.mealVoucher.stockQuantity') : t('seller.stockQuantity')} <span className="text-tone-bad">*</span>
          </label>
          <div className="relative">
            <input
              type="number"
              name="stock"
              value={stock}
              onChange={onChange}
              placeholder="100"
              required
              min="0"
              className={INPUT}
            />
          </div>
        </div>
      </div>

      <div>
        <label className="block text-[13px] font-medium text-gray-700 mb-2">
          {margin ? t('seller.mealVoucher.originalPrice') : t('seller.edit.listPrice', { defaultValue: '정가 (할인 전 가격)' })}
        </label>
        <div className="relative">
          <input
            type="number"
            name="original_price"
            value={originalPrice}
            onChange={onChange}
            placeholder={price || '38000'}
            min="0"
            className={INPUT}
          />
        </div>
        {/* 할인율은 *계산 결과*라 따로 입력받지 않는다 — 어떻게 보이는지는 위 손님 화면 미리보기가 말한다. */}
      </div>
      {margin && <NetProceedsCard price={Number(price) || 0} originalPrice={Number(originalPrice) || 0} productId={Number(id) || undefined} />}
    </>
  )
}
