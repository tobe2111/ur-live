/**
 * 🔓 맡긴 사람이 어디까지 하나 (2026-12-23 대표 *"좀 더 복잡한 부분들 해소하고픈데 … 모션그래픽은 넣어주면 좋겠고"*)
 *
 * 종전엔 직원 칸·에이전시 칸이 저마다 설명 두 줄을 달고 나란히 서 있어, 둘이 뭐가 다른지 읽고 견줘야 했다.
 * 이제 [직원 | 에이전시]를 누르면 세 칸이 켜지고 꺼진다. 정산 계좌는 어느 쪽에도 안 열린다(서버 `agency-product-scope` · 운영자 권한과 같은 말).
 */
export type Helper = 'staff' | 'agency'

const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) }
injectMotionCss('ur-m-reach', `@keyframes ur-reach-pop { 0% { transform: scale(.6); opacity: 0; } 60% { transform: scale(1.12); opacity: 1; } 100% { transform: none; opacity: 1; } }.ur-reach-on { animation: ur-reach-pop .36s cubic-bezier(.2,.8,.2,1) both; }.ur-reach-box { transition: background-color .28s, color .28s; }@media (prefers-reduced-motion: reduce){.ur-reach-on{animation:none!important}.ur-reach-box{transition:none!important}}`)

const AREAS = [
  { key: 'voucher', name: '이용권', d: 'M3 8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4zM15 6v12' },
  { key: 'order', name: '주문', d: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6' },
  { key: 'bank', name: '정산 계좌', d: 'M4 10l8-6 8 6M6 10v8M12 10v8M18 10v8M4 20h16' },
] as const

/** 에이전시는 자기가 올린 이용권만 — '전부' 와 다르다는 것을 칸 아래 한마디로 적는다. */
const REACH: Record<Helper, Record<(typeof AREAS)[number]['key'], string | null>> = {
  staff: { voucher: '전부', order: '전부', bank: null },
  agency: { voucher: '올린 것만', order: null, bank: null },
}
const SAY: Record<Helper, string> = {
  staff: '직원은 이용권과 주문을 관리해요. 정산 계좌는 사장님만 봐요.',
  agency: '에이전시는 자기가 올린 이용권만 관리해요. 주문과 정산 계좌는 사장님만 봐요.',
}

export default function ReachPicture({ who }: { who: Helper }) {
  return (
    <div role="img" aria-label={SAY[who]} data-testid="reach-picture" data-who={who} className="grid grid-cols-3 gap-2">
      {AREAS.map((a, i) => {
        const on = REACH[who][a.key]
        return (
          <div key={a.key} className={`ur-reach-box flex flex-col items-center rounded-xl px-2 py-4 ${on ? 'bg-brand text-white' : 'bg-gray-100 text-gray-500'}`} style={{ transitionDelay: `${i * 0.06}s` }}>
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={a.d} /></svg>
            <span className="mt-2 text-[13px] font-medium">{a.name}</span>
            <span key={`${who}-${on ?? 'no'}`} className="ur-reach-on mt-1 flex h-5 items-center text-[12px]" style={{ animationDelay: `${i * 0.06}s` }}>
              {on ?? '사장님만'}
            </span>
          </div>
        )
      })}
    </div>
  )
}
