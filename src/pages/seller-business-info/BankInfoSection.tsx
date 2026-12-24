import { useTranslation } from '@/lib/i18n-lite'
import { noEnterSubmit } from '@/lib/no-enter-submit'
import { Button } from '@/components/ui/button'
import { Loader2 } from 'lucide-react'
import type { BankInfo } from './types'
import { Select } from '@/components/ui/select'

const INPUT = 'w-full min-h-[48px] rounded-xl border border-gray-300 bg-white px-4 text-[15px] text-gray-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20'

// 🛡️ 2026-06-10: SellerBusinessInfoPage 탭화 분해 — 순수 이동 (동작 변화 0).
// 🛡️ 2026-04-22 배치 128: 계좌 정보 섹션 (정산용)
export default function BankInfoSection({ bankInfo, setBankInfo, submitting, onSubmit }: {
  bankInfo: BankInfo
  setBankInfo: React.Dispatch<React.SetStateAction<BankInfo>>
  submitting: boolean
  onSubmit: (e: React.FormEvent) => void
}) {
  const { t } = useTranslation()

  return (
      <form onSubmit={onSubmit} onKeyDown={noEnterSubmit} className="space-y-5" id="bank-info-section">
        <div>
          <label className="mb-2 block text-[13px] font-medium text-gray-700">
            {t('seller.bankName', { defaultValue: '은행명' })}
          </label>
          <Select
            value={bankInfo.bank_name}
            onChange={e => setBankInfo(prev => ({ ...prev, bank_name: e.target.value }))}
            className={INPUT}
          >
            <option value="">{t('seller.bankNameSelect', { defaultValue: '은행을 선택해주세요' })}</option>
            {['KB국민은행','신한은행','우리은행','하나은행','NH농협은행','IBK기업은행','SC제일은행','한국씨티은행','케이뱅크','카카오뱅크','토스뱅크','새마을금고','신협','우체국','부산은행','경남은행','대구은행','광주은행','전북은행','제주은행','수협은행','산업은행'].map(b => (
              <option key={b} value={b}>{b}</option>
            ))}
          </Select>
        </div>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div>
            <label className="mb-2 block text-[13px] font-medium text-gray-700">
              {t('seller.accountNumber', { defaultValue: '계좌번호' })}
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={bankInfo.bank_account}
              onChange={e => setBankInfo(prev => ({ ...prev, bank_account: e.target.value.replace(/[^\d-]/g, '') }))}
              placeholder="000-000-0000000"
              className={INPUT}
            />
          </div>
          <div>
            <label className="mb-2 block text-[13px] font-medium text-gray-700">
              {t('seller.accountHolder', { defaultValue: '예금주' })}
            </label>
            <input
              type="text"
              value={bankInfo.account_holder}
              onChange={e => setBankInfo(prev => ({ ...prev, account_holder: e.target.value }))}
              placeholder={t('seller.bizInfo.holderPlaceholder', { defaultValue: '홍길동' })}
              className={INPUT}
            />
          </div>
        </div>
        <Button
          type="submit"
          disabled={submitting}
          className="ur-btn ur-btn-lg ur-btn-primary w-full transition-colors disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? (
            <span className="flex items-center justify-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              {t('seller.savingInfo')}
            </span>
          ) : (
            t('common.save')
          )}
        </Button>
      </form>
  )
}
