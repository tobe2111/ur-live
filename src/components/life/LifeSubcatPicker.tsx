/**
 * 🏠 생활 이용권 업종 고르기 (2026-10-25 대표 "1번 방식으로 가자" — 사장님이 등록할 때 고른다).
 * 고른 업종은 홈 '생활' 탭 아래 칩(이사·청소·…)에서 그 이용권을 찾게 해 준다.
 * 사장님 화면(라이트 고정)용 — `dark:` 를 쓰지 않는다.
 */
import { LIFE_SUBCATS } from '@/shared/life-deal-subcat'

interface Props {
  value: string
  onChange: (v: string) => void
}

export default function LifeSubcatPicker({ value, onChange }: Props) {
  return (
    <div>
      <p className="text-[16px] font-semibold text-gray-900">어떤 일인가요?</p>
      <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="업종">
        {LIFE_SUBCATS.map((s) => {
          const on = value === s.key
          return (
            <button
              key={s.key}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(s.key)}
              className={`min-h-[44px] rounded-xl px-3 text-[15px] font-medium ${on ? 'bg-brand-tint text-brand-text' : 'bg-gray-100 text-gray-700'}`}
            >
              {s.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
