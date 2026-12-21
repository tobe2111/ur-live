/**
 * ⚙️ 위저드 3단계 — 판매 설정 + 최종 확인
 *   - 목표 인원 입력 제거(2026-08-23 리뉴얼 — 즉시판매 단일가 모델에서 vestigial, 항상 0 전송)
 *   - 유효기간 기본 = 제한 없음(2026-08-22 대표 정책: 미설정 = 무기한). 토글로만 날짜 설정.
 */
import { useTranslation } from '@/lib/i18n-lite'
import UnusableDatesField from './UnusableDatesField'
import { Users } from 'lucide-react'
import CardPreview from './CardPreview'
import type { VoucherForm } from './voucher-form'
import { DateInput } from '@/components/ui/date-input'

interface Props {
  form: VoucherForm
  update: (key: string, value: string | number | string[] | number[]) => void
}

export default function SaleSettingsStep({ form, update }: Props) {
  const { t } = useTranslation()
  const expiryEnabled = !!form.voucher_expiry

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <div className="flex items-center gap-2 mb-4">
          <Users className="w-5 h-5 text-gray-700" />
          <h2 className="text-base font-bold text-gray-900">{t('seller.mealVoucher.groupBuySettings')}</h2>
        </div>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('seller.mealVoucher.stockQuantity')}</label>
              <input
                type="number"
                value={form.stock || ''}
                onChange={e => update('stock', Number(e.target.value))}
                placeholder="100"
                min={1}
                className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm text-gray-900 focus:border-brand focus:outline-none"
              />
            </div>
            {/* 🎯 1인당 구매 수량 제한 (0=무제한) */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">1인당 최대 구매 수량</label>
              <input
                type="number"
                value={form.max_per_person || ''}
                onChange={e => update('max_per_person', Math.max(0, Math.min(99, Number(e.target.value) || 0)))}
                placeholder="0 = 무제한"
                min={0}
                max={99}
                className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm text-gray-900 focus:border-brand focus:outline-none"
              />
              <p className="text-[11px] text-gray-400 mt-1">0 = 제한 없음, 최대 99</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            {/* 🗓️ 2026-09-04 (대표 "마감 개념은 없어"): '판매 마감' 입력 제거.
                남겨 두면 "이 시각까지 판매돼요" 가 지켜지지 않는 약속이 된다(마감은 이제 아무것도 안 막는다). */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('seller.mealVoucher.voucherExpiry')}</label>
              {/* 🗓️ 기본 = 구매일로부터 12개월(2026-11-17 PG 심사 — 종전 '제한 없음'). 끄면 더 짧은 날짜 선택(편의상 90일 후 프리필). 12개월보다 먼 날짜는 발급 때 12개월로 줄어든다(shared/voucher-validity). */}
              <label className="flex items-center gap-2 py-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={!expiryEnabled}
                  onChange={e => {
                    if (e.target.checked) update('voucher_expiry', '')
                    else update('voucher_expiry', new Date(Date.now() + 90 * 24 * 3600 * 1000).toISOString().slice(0, 10))
                  }}
                  className="w-4 h-4 accent-brand"
                />
                <span className="text-sm text-gray-700">{t('seller.mealVoucher.defaultExpiry', { defaultValue: '기본 기한(구매일로부터 12개월)' })}</span>
              </label>
              {expiryEnabled && (
                <DateInput
                  type="date"
                  value={form.voucher_expiry}
                  onChange={e => update('voucher_expiry', e.target.value)}
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm text-gray-900 focus:border-brand focus:outline-none"
                />
              )}
            </div>
          </div>

          {/* 📋 2026-11-29 이용 조건을 접힘 밖으로 — 손님 화면 '유의사항'은 이 칸에서 나온다. 접혀 있어서 사장님들이
              조건을 '설명' 칸(손님 화면 '상품 구성')에 적었고, 유의사항엔 기본 문구만 보였다(휴일도 부산점 실사례). */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('seller.mealVoucher.usageTerms')}</label>
            <textarea
              value={form.voucher_terms}
              onChange={e => update('voucher_terms', e.target.value)}
              placeholder={t('seller.mealVoucher.usageTermsPlaceholder')}
              rows={3}
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm text-gray-900 focus:border-brand focus:outline-none resize-none"
            />
            <p className="mt-1 text-[12px] text-gray-500">{t('seller.mealVoucher.usageTermsHint', { defaultValue: "손님 화면 '유의사항'에 줄마다 보여요." })}</p>
          </div>

          <UnusableDatesField value={form.unusable_dates} onChange={(d) => update('unusable_dates', d)} weekdays={form.unusable_weekdays} onWeekdaysChange={(w) => update('unusable_weekdays', w)} openDates={form.open_dates} onOpenDatesChange={(d) => update('open_dates', d)} />

          {/* ✂️ 2026-12-21 '고급 설정' 접힘 제거 — 펼쳐도 낡은 '공구가는 단일 가격' 안내 한 장뿐이었다(외부 예약 링크는 2026-11-03 예약 방식으로 이사). */}
        </div>
      </div>

      {/* 최종 미리보기 — 소비자 카드 그대로 */}
      <CardPreview form={form} />
    </div>
  )
}
