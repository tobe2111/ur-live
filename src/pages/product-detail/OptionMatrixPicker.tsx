/**
 * 🧩 2026-12-14 2축 옵션 고르기 — "색상 / 사이즈" 조합 옵션을 두 줄로 나눠 고른다.
 *   축1을 고르면 축2 중 그 조합이 없거나 품절인 값은 잠긴다. 둘 다 고르면 그 조합의 옵션 id 를 올린다
 *   (장바구니·주문은 종전대로 option_id 하나 — `shared/option-matrix.ts`).
 */
import { useState } from 'react'
import { useTranslation } from '@/lib/i18n-lite'
import { formatNumber } from '@/utils/format'
import type { ProductOption } from '@/hooks/useProduct'
import { OPTION_AXIS_SEP, type OptionMatrix } from '@/shared/option-matrix'

const soldOut = (o: ProductOption | undefined) => !o || o.stock === 0

export default function OptionMatrixPicker({ matrix, selectedOptionId, onSelectOption }: {
  matrix: OptionMatrix<ProductOption>
  selectedOptionId?: number
  onSelectOption: (id: number) => void
}) {
  const { t } = useTranslation()
  const [a, setA] = useState<string | null>(() => {
    for (const x of matrix.first) for (const y of matrix.second) if (Number(matrix.find(x, y)?.id) === selectedOptionId) return x
    return null
  })
  const [b, setB] = useState<string | null>(null)
  const chosen = a && b ? matrix.find(a, b) : undefined

  const pickA = (x: string) => {
    setA(x)
    if (b && !soldOut(matrix.find(x, b))) onSelectOption(Number(matrix.find(x, b)!.id))
    else setB(null)
  }
  const pickB = (y: string) => {
    if (!a) return
    const o = matrix.find(a, y)
    if (soldOut(o)) return
    setB(y)
    onSelectOption(Number(o!.id))
  }

  const chip = (label: string, on: boolean, off: boolean, onClick: () => void) => (
    <button
      key={label}
      type="button"
      disabled={off}
      aria-pressed={on}
      onClick={onClick}
      className={`px-4 h-10 rounded-full text-[13px] font-medium transition-colors ${
        on ? 'bg-brand text-white'
          : off ? 'bg-gray-50 dark:bg-surface text-gray-400 dark:text-gray-500 line-through cursor-not-allowed'
            : 'bg-gray-100 dark:bg-surface text-gray-700 dark:text-gray-200'
      }`}
    >
      {label}
    </button>
  )

  // 축1 값 하나가 모든 조합에서 품절이면 그 값도 잠근다
  const firstOff = (x: string) => matrix.second.every((y) => soldOut(matrix.find(x, y)))

  return (
    <div className="space-y-3">
      <div>
        <p className="text-[12px] text-gray-500 dark:text-gray-400 mb-2">{matrix.axes[0]}</p>
        <div className="flex flex-wrap gap-2">{matrix.first.map((x) => chip(x, a === x, firstOff(x), () => pickA(x)))}</div>
      </div>
      <div>
        <p className="text-[12px] text-gray-500 dark:text-gray-400 mb-2">
          {matrix.axes[1]}{!a && <span className="ml-1">{t('productDetail.optionPickFirst', { defaultValue: '{{axis}}을(를) 먼저 골라 주세요', axis: matrix.axes[0] })}</span>}
        </p>
        <div className="flex flex-wrap gap-2">{matrix.second.map((y) => chip(y, b === y, !a || soldOut(matrix.find(a, y)), () => pickB(y)))}</div>
      </div>
      {chosen && (
        <p className="text-[13px] text-gray-900 dark:text-white">
          {String(chosen.option_value).split(OPTION_AXIS_SEP).join(', ')}
          {!!chosen.price_adjustment && (
            <span className="ml-2 text-gray-500 dark:text-gray-400">
              {chosen.price_adjustment > 0 ? '+' : '−'}{formatNumber(Math.abs(chosen.price_adjustment))}원
            </span>
          )}
        </p>
      )}
    </div>
  )
}
