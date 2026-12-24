/**
 * 🎬 이용권 등록·관리 버튼의 그림 — 틈에서 이용권 한 장이 밀려 나온다 (2026-12-24 대표 *"모션그래픽 제대로 넣고"*).
 * 화면을 열 때, 매장을 바꿀 때, 판매 중 개수가 바뀔 때(호출부가 `key` 로 다시 세운다) 한 번 나오고 멈춘다.
 * 멈춘 그림만 봐도 '이용권을 뽑는 곳' 으로 읽힌다 — 동작 줄이기는 멈춘 그림이다.
 */
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) }
injectMotionCss('ur-m-agticket', `@keyframes ur-ag-feed { 0% { transform: translateY(-24px); } 45% { transform: translateY(-11px); } 58% { transform: translateY(-11px); } 100% { transform: none; } }@keyframes ur-ag-ink { from { transform: scaleX(0); } to { transform: none; } }@keyframes ur-ag-count { from { transform: translateY(12px); opacity: 0; } to { transform: none; opacity: 1; } }.ur-ag-feed { animation: ur-ag-feed .9s cubic-bezier(.3,.7,.2,1) .2s both; }.ur-ag-ink { transform-origin: 9px 0; animation: ur-ag-ink .3s ease-out 1s both; }.ur-ag-count { display: inline-block; animation: ur-ag-count .3s cubic-bezier(.2,1,.3,1) .5s both; }@media (prefers-reduced-motion: reduce) { .ur-ag-feed, .ur-ag-ink, .ur-ag-count { animation: none; } }`)

export default function AgencyTicketFeed() {
  return (
    <svg viewBox="0 0 32 32" className="h-8 w-8 shrink-0" aria-hidden="true">
      <svg x="0" y="6" width="32" height="26" viewBox="0 6 32 26">
        <g className="ur-ag-feed">
          <path d="M5 4h22v9a2.5 2.5 0 0 0 0 5v9a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-9a2.5 2.5 0 0 0 0-5z" fill="#fff" />
          <path d="M9 15.5h14" stroke="#1C69EF" strokeWidth="1.5" strokeDasharray="2 2" />
          <path className="ur-ag-ink" d="M9 21h9" stroke="#1C69EF" strokeWidth="2.5" strokeLinecap="round" />
          <path className="ur-ag-ink" d="M9 25h5" stroke="#1C69EF" strokeWidth="2.5" strokeLinecap="round" />
        </g>
      </svg>
      <rect x="1" y="4" width="30" height="4" rx="2" fill="#0F4DB8" />
    </svg>
  )
}
