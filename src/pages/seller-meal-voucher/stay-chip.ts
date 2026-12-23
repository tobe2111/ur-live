/** 고르는 칩 — 숙소 등록·수정이 같은 모양을 쓴다(폼 안의 나머지 칩과 같은 결). */
export const stayChip = (on: boolean) => `min-h-[44px] rounded-xl px-3 text-[15px] font-medium transition-colors ${on ? 'bg-brand-tint text-brand-text' : 'bg-gray-100 text-gray-700'}`
