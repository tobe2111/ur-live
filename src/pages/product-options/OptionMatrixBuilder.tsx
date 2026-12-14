/**
 * 🧩 2026-12-14 판매자: 두 축(예: 색상 × 사이즈)으로 옵션을 한 번에 만든다.
 *   "블랙, 화이트" × "S, M, L" → 6개 조합 행을 옵션 목록에 더한다(이미 있는 조합은 건너뛴다).
 *   조합 행의 재고·가격 가감은 만든 뒤 목록에서 하나씩 고칠 수 있다. 규칙 SSOT `shared/option-matrix.ts`.
 */
import { useState } from 'react'
import { useTranslation } from '@/lib/i18n-lite'
import { buildOptionCombinations, parseAxisValues, MAX_OPTION_COMBINATIONS } from '@/shared/option-matrix'
import type { ProductOption } from '@/components/ProductOptionForm'

export default function OptionMatrixBuilder({ options, onChange, disabled }: {
  options: ProductOption[]
  onChange: (options: ProductOption[]) => void
  disabled?: boolean
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [axis1, setAxis1] = useState('색상')
  const [values1, setValues1] = useState('')
  const [axis2, setAxis2] = useState('사이즈')
  const [values2, setValues2] = useState('')
  const [stock, setStock] = useState(0)

  const v1 = parseAxisValues(values1)
  const v2 = parseAxisValues(values2)
  const count = Math.min(v1.length * v2.length, MAX_OPTION_COMBINATIONS)

  const add = () => {
    const rows = buildOptionCombinations(axis1, v1, axis2, v2, { stock })
    const have = new Set(options.map((o) => `${o.option_type}\u0000${o.option_value}`))
    onChange([...options, ...rows.filter((r) => !have.has(`${r.option_type}\u0000${r.option_value}`))])
    setValues1(''); setValues2(''); setOpen(false)
  }

  if (!open) {
    return (
      <button type="button" disabled={disabled} onClick={() => setOpen(true)} className="text-[12px] font-medium text-blue-600 underline disabled:opacity-50">
        {t('productOption.matrixOpen', { defaultValue: '두 가지로 조합 만들기 (예: 색상 × 사이즈)' })}
      </button>
    )
  }

  const input = 'w-full px-3 py-2 text-[13px] text-gray-900 bg-white border border-gray-200 rounded-lg'
  return (
    <div className="p-3 bg-gray-50 rounded-lg space-y-2">
      <div className="grid grid-cols-[96px_1fr] gap-2">
        <input value={axis1} onChange={(e) => setAxis1(e.target.value)} maxLength={20} className={input} aria-label={t('productOption.matrixAxis1', { defaultValue: '첫째 이름' })} />
        <input value={values1} onChange={(e) => setValues1(e.target.value)} placeholder={t('productOption.matrixValues1', { defaultValue: '블랙, 화이트' })} className={input} />
        <input value={axis2} onChange={(e) => setAxis2(e.target.value)} maxLength={20} className={input} aria-label={t('productOption.matrixAxis2', { defaultValue: '둘째 이름' })} />
        <input value={values2} onChange={(e) => setValues2(e.target.value)} placeholder={t('productOption.matrixValues2', { defaultValue: 'S, M, L' })} className={input} />
      </div>
      <label className="flex items-center gap-2 text-[12px] text-gray-700">
        {t('productOption.matrixStock', { defaultValue: '조합마다 재고' })}
        <input type="number" min={0} value={stock} onChange={(e) => setStock(Math.max(0, Number(e.target.value) || 0))} className="w-24 px-2 py-1 text-[13px] text-gray-900 bg-white border border-gray-200 rounded-lg" />
      </label>
      <p className="text-[12px] text-gray-500">
        {t('productOption.matrixHint', { defaultValue: '쉼표로 나눠 적어 주세요. {{count}}개 조합이 생겨요.', count })}
      </p>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => setOpen(false)} className="px-3 py-2 text-[12px] text-gray-600 bg-white border border-gray-200 rounded-lg">
          {t('common.cancel', { defaultValue: '취소' })}
        </button>
        <button type="button" disabled={disabled || count === 0} onClick={add} className="px-3 py-2 text-[12px] font-medium text-white bg-blue-600 rounded-lg disabled:opacity-50">
          {t('productOption.matrixAdd', { defaultValue: '조합 추가' })}
        </button>
      </div>
    </div>
  )
}
