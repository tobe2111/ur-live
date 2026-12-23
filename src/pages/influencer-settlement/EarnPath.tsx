/**
 * 🧭 소개비를 받기까지 네 걸음 — 지금 어디까지 왔는지 한 줄로 (2026-12-23 대표 *"심플하게 보여야하고, 세련되게"* · *"모션그래픽도 잘 넣어야하고"*)
 *   종전 첫 화면은 '0원' 과 메뉴 아홉 줄뿐이라, 처음 온 사람이 무엇부터 해야 하는지 알 수 없었다.
 *   🔴 걸음은 실제 상태로만 정한다(협업 목록) — 안 한 일을 한 것처럼 칠하지 않는다. 첫 판매가 나면 부르는 쪽이 감춘다.
 */
export type EarnStep = 0 | 1 | 2 | 3

const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) }
injectMotionCss('ur-m-earnpath', `@keyframes ur-ep-in { from { transform: scale(0); opacity: 0; } to { transform: none; opacity: 1; } }@keyframes ur-ep-line { from { transform: scaleX(0); } to { transform: none; } }@keyframes ur-ep-ring { 0% { transform: scale(1); opacity: .45; } 100% { transform: scale(1.9); opacity: 0; } }.ur-ep-in { animation: ur-ep-in .35s cubic-bezier(.2,.8,.2,1) both; }.ur-ep-line { transform-origin: left; animation: ur-ep-line .5s .2s cubic-bezier(.2,.8,.2,1) both; }.ur-ep-ring { opacity: 0; animation: ur-ep-ring 1.4s .9s ease-out 3; }@media (prefers-reduced-motion: reduce) { .ur-ep-in, .ur-ep-line, .ur-ep-ring { animation: none; } }`)

const ICONS = [
  'M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4', // 매장 찾기
  'M7 17L17 7M8.5 6.5a2 2 0 100 4 2 2 0 000-4zM15.5 13.5a2 2 0 100 4 2 2 0 000-4z', // 소개비 정하기
  'M9.5 14.5l5-5M8 11l-2 2a3.5 3.5 0 005 5l2-2M16 13l2-2a3.5 3.5 0 00-5-5l-2 2', // 링크 공유
  'M4 7h16v11H4zM4 11h16M8 15h3', // 입금
]

export default function EarnPath({ step, payDay }: { step: EarnStep; payDay: string }) {
  const stops = [['매장 찾기', '요청 보내기'], ['소개비 정하기', '사장님이 제안'], ['링크 공유', '팔리면 쌓임'], ['입금', payDay]]
  return (
    <div className="relative px-4" data-testid="earn-path" data-step={step}>
      <div className="absolute left-[12.5%] right-[12.5%] top-[15px] h-0.5 bg-gray-200 dark:bg-white/10" aria-hidden="true">
        {step > 0 && <span className="ur-ep-line block h-full bg-brand" style={{ width: `${(step / 3) * 100}%` }} />}
      </div>
      <ol className="relative grid grid-cols-4 text-center">
        {stops.map(([name, sub], i) => (
          <li key={name} className="min-w-0" aria-current={i === step ? 'step' : undefined}>
            <span className="relative mx-auto flex h-8 w-8 items-center justify-center" aria-hidden="true">
              {i === step && <span className="ur-ep-ring absolute inset-0 rounded-full bg-brand" />}
              <span className={`ur-ep-in relative flex h-8 w-8 items-center justify-center rounded-full ${i <= step ? 'bg-brand text-white' : 'bg-gray-200 text-gray-500 dark:bg-gray-700 dark:text-gray-300'}`} style={{ animationDelay: `${i * 0.12}s` }}>
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={i < step ? 'M5 12l5 5 9-10' : ICONS[i]} /></svg>
              </span>
            </span>
            <span className={`mt-2 block text-[13px] font-medium ${i === step ? 'text-brand-text' : 'text-gray-900 dark:text-white'}`}>{name}</span>
            <span className="mt-1 block text-[12px] text-gray-500 dark:text-gray-400">{sub}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}
