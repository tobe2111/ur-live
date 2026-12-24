/**
 * 🧾 정산 정보 시트 — 받는 방법 · 세금 · 계좌 · 랭킹 공개 (2026-10-13 대표 *"인플루언서 정산이랑 페이지 UI 개선해야겠어"*).
 *
 * 왜 시트인가: 이 폼은 **처음 한 번** 채우고 거의 안 고친다. 그런데 화면 한가운데 입력칸 여섯 개가
 * 늘 펼쳐져 있어서, 정작 매번 보러 오는 것(얼마 받나 · 언제 받나)이 그 아래로 밀려 있었다.
 * 화면엔 요약 줄만 두고, 고칠 때만 아래에서 올라온다(마이 프로필 편집과 같은 손짓).
 *
 * 저장 계약은 종전 그대로다 — `PUT /api/influencer-settlement/me`, 같은 필드.
 */
import Sheet from '@/pages/user-profile/seller-section/Sheet'
import { Select } from '@/components/ui/select'
import { formatBizNo } from '@/utils/format-kr' // 🔢 사업자등록번호 000-00-00000 자동 하이픈(2026-11-03 대표 — 모든 입력란)
import { formatPrice } from '@/utils/format'

export type PayoutMethod = 'cash' | 'deal'
export type TaxType = 'business_income' | 'other_income' | 'unreported'
export interface SettleForm {
  business_number: string
  tax_type: TaxType
  bank_name: string
  bank_account: string
  account_holder: string
  payout_method: PayoutMethod
  ranking_public: boolean
}

const BANKS = ['KB국민은행', '신한은행', '우리은행', '하나은행', 'NH농협은행', 'IBK기업은행', '케이뱅크', '카카오뱅크', '토스뱅크', '새마을금고', '신협', '우체국']
const labelCls = 'block text-[13px] font-medium text-gray-700 dark:text-gray-200 mb-1'
const inputCls = 'w-full h-12 px-3 rounded-xl bg-gray-100 dark:bg-white/[0.06] text-[15px] text-gray-900 dark:text-white placeholder:text-gray-400 outline-none focus:ring-2 focus:ring-brand/40'

export default function SettleInfoSheet({ form, setForm, dealBonusPct = 0, payoutMin = 0, saving, onSave, onClose, onOverseas }: {
  form: SettleForm
  setForm: (f: (prev: SettleForm) => SettleForm) => void
  /** 딜 수령 보너스 %(서버 설정값). 0 이면 '+N%' 를 적지 않는다 — 2026-11-25 까지 상수 '+20%' 였다(설정은 0). */
  dealBonusPct?: number
  /** 현금 최소 송금액(서버 설정값). 0(모름)이면 금액을 적지 않는다. */
  payoutMin?: number
  saving: boolean
  onSave: () => void
  onClose: () => void
  /** 해외에 사는 사람은 국내 계좌 대신 이쪽 — 이미 등록했으면 화면에 줄로 서 있다. */
  onOverseas?: () => void
}) {
  const choice = (on: boolean) =>
    `p-3 rounded-xl text-left transition-colors ${on ? 'bg-brand-tint ring-2 ring-inset ring-brand' : 'bg-gray-100 dark:bg-white/[0.06]'}`
  return (
    <Sheet
      title="정산 정보"
      onClose={onClose}
      footer={
        <button
          type="button"
          onClick={onSave}
          disabled={saving}
          className="w-full h-12 rounded-xl bg-brand text-white text-[15px] font-bold disabled:opacity-50 active:opacity-80"
        >
          {saving ? '저장 중…' : '저장'}
        </button>
      }
    >
      <div className="space-y-5 px-5 pb-5">
        <div>
          <p className={labelCls}>받는 방법</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setForm(f => ({ ...f, payout_method: 'cash' }))} className={choice(form.payout_method === 'cash')}>
              <p className="text-[15px] font-bold text-gray-900 dark:text-white">현금</p>
              {/* 💎 2026-08-31 대표: 최소 금액은 현금에만 적용된다 — 고르는 자리에 그 차이를 적는다. */}
              <p className="text-[12px] text-gray-500 dark:text-gray-400 mt-1">세금 떼고 계좌로{payoutMin > 0 && ` · ${formatPrice(payoutMin)}부터`}</p>
            </button>
            <button type="button" onClick={() => setForm(f => ({ ...f, payout_method: 'deal' }))} className={choice(form.payout_method === 'deal')}>
              <p className="text-[15px] font-bold text-gray-900 dark:text-white">딜{dealBonusPct > 0 && <span className="text-brand-text"> +{dealBonusPct}%</span>}</p>
              <p className="text-[12px] text-gray-500 dark:text-gray-400 mt-1">유어딜에서 쓰기 · 1원부터 · 현금으로 못 바꿔요</p>
            </button>
          </div>
        </div>

        <div>
          <label className={labelCls} htmlFor="settle-tax">세금</label>
          <Select id="settle-tax" value={form.tax_type} onChange={(e) => setForm(f => ({ ...f, tax_type: e.target.value as TaxType }))} className={inputCls}>
            {/* 🧾 2026-11-25 지급 경로(`influencer-payout-math.ts`)와 같은 말만 적는다 — 기본은 사업소득 3.3%, 기타소득을 고르면 8.8%.
                '원천징수 안 함' 은 2026-11-18 부터 서버가 3.3% 를 떼므로 선택지에서 뺐다(고른 사람은 3.3% 로 보인다). */}
            <option value="business_income">사업소득 3.3% (꾸준히 활동, 기본)</option>
            <option value="other_income">기타소득 8.8% (한 번만 하는 협업)</option>
          </Select>
          {form.tax_type === 'business_income' && (
            <input
              value={form.business_number}
              onChange={(e) => setForm(f => ({ ...f, business_number: formatBizNo(e.target.value) }))}
              placeholder="사업자번호 000-00-00000 (있으면)"
              inputMode="numeric"
              className={`${inputCls} mt-2 tabular-nums`}
            />
          )}
        </div>

        <div className="space-y-2">
          <p className={labelCls}>받을 계좌</p>
          <Select value={form.bank_name} onChange={(e) => setForm(f => ({ ...f, bank_name: e.target.value }))} className={inputCls} aria-label="은행">
            <option value="">은행 선택</option>
            {BANKS.map(b => <option key={b} value={b}>{b}</option>)}
          </Select>
          <input
            value={form.bank_account}
            onChange={(e) => setForm(f => ({ ...f, bank_account: e.target.value.replace(/[^\d-]/g, '') }))}
            placeholder="계좌번호"
            inputMode="numeric"
            aria-label="계좌번호"
            className={`${inputCls} tabular-nums`}
          />
          <input
            value={form.account_holder}
            onChange={(e) => setForm(f => ({ ...f, account_holder: e.target.value }))}
            placeholder="예금주"
            aria-label="예금주"
            className={inputCls}
          />
          {onOverseas && <button type="button" onClick={onOverseas} data-testid="settle-overseas-link" className="flex h-11 items-center text-[13px] font-medium text-brand-text">해외 계좌로 받기</button>}
        </div>

        <label className="flex items-center justify-between gap-3 cursor-pointer">
          <span className="min-w-0">
            <span className="block text-[15px] font-medium text-gray-900 dark:text-white">순위에 이름 공개</span>
            <span className="block text-[12px] text-gray-500 dark:text-gray-400 mt-1">소개자 프로필도 공개했을 때만 나와요</span>
          </span>
          <input
            type="checkbox"
            checked={form.ranking_public}
            onChange={() => setForm(f => ({ ...f, ranking_public: !f.ranking_public }))}
            className="w-5 h-5 accent-brand shrink-0"
          />
        </label>
      </div>
    </Sheet>
  )
}
