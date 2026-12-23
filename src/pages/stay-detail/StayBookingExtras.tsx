/** 🏨 예약 창의 두 칸 (2026-12-23): 현장에서 따로 내는 돈 · 반려견 정보. 규칙은 `stay-guide.ts`. */
import { onsiteFeeLines } from './stay-guide'

export function StayOnsiteFee({ texts, title = '위 금액 말고 숙소에서 따로 내는 돈이 있어요' }: { texts: Array<string | null | undefined>; title?: string }) {
  const lines = onsiteFeeLines(...texts)
  if (!lines.length) return null
  return (
    <div data-stay-onsite-fee className="text-[13px] leading-[1.5]">
      <p className="font-medium text-gray-900 dark:text-white">{title}</p>
      {lines.map((l) => <p key={l} className="mt-1 text-gray-600 dark:text-gray-300">{l}</p>)}
    </div>
  )
}

export function StayPetField({ pets, note, onChange }: { pets: number; note: string; onChange: (v: { pets: number; petNote: string }) => void }) {
  return (
    <div>
      <p id="stay-pet-label" className="block text-[12px] font-medium text-gray-700 dark:text-gray-300 mb-1">반려견과 함께 가나요?</p>
      <div role="radiogroup" aria-labelledby="stay-pet-label" className="grid grid-cols-4 gap-2">
        {['아니요', '1마리', '2마리', '3마리'].map((l, n) => (
          <button key={l} type="button" role="radio" aria-checked={pets === n} onClick={() => onChange({ pets: n, petNote: note })}
            className={`h-10 rounded-lg text-[13px] font-medium transition-colors ${pets === n ? 'bg-brand text-white' : 'bg-surface text-gray-700 dark:text-gray-200'}`}>{l}</button>
        ))}
      </div>
      {pets > 0 && (
        <input value={note} onChange={(e) => onChange({ pets, petNote: e.target.value })} maxLength={80} aria-label="견종과 몸무게"
          placeholder="견종과 몸무게. 예) 푸들 5kg" className="mt-2 w-full px-3 py-2 bg-surface border border-rule-strong rounded-lg text-[15px] text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:border-brand focus:outline-none" />
      )}
    </div>
  )
}
