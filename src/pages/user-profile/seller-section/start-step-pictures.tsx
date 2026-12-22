/**
 * 🎬 '시작하기' 세 단계의 그림 (2026-12-23 시안 `docs/design/owner-agency-motion-2026-12-23.md` 1번)
 * 한 번 움직이고 멈춘다. 멈춘 그림만 봐도 무슨 일인지 읽혀야 한다(동작 줄이기 = 멈춘 그림).
 */
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) }
injectMotionCss('ur-m-startsteps', `@keyframes ur-ss-drop { from { transform: translateY(-90px) rotate(-8deg); opacity: 0; } to { transform: none; opacity: 1; } }@keyframes ur-ss-fly { from { transform: translate(-150px, 22px) scale(.6); opacity: 0; } to { transform: none; opacity: 1; } }@keyframes ur-ss-scan { 0% { transform: translateY(-34px); } 50% { transform: translateY(34px); } 100% { transform: none; } }@keyframes ur-ss-ok { from { transform: scale(0); opacity: 0; } to { transform: none; opacity: 1; } }.ur-ss-drop { animation: ur-ss-drop .6s cubic-bezier(.2,.9,.3,1.2) .15s both; }.ur-ss-fly { animation: ur-ss-fly .9s cubic-bezier(.3,.7,.2,1) .15s both; }.ur-ss-scan { animation: ur-ss-scan 1.2s ease-in-out .15s both; }.ur-ss-ok { transform-origin: 248px 112px; animation: ur-ss-ok .4s cubic-bezier(.2,.9,.3,1.4) 1.2s both; }@media (prefers-reduced-motion: reduce) { .ur-ss-drop, .ur-ss-fly, .ur-ss-scan, .ur-ss-ok { animation: none; } }`)

const INK = '#141821'
const BLUE = '#1C69EF'
const LINE = '#B9C3D6'

function Ticket() {
  return (
    <>
      <rect x="88" y="104" width="150" height="26" rx="6" fill={BLUE} />
      <path d="M88 110h150" stroke="#0F4DB8" strokeWidth="5" />
      <g className="ur-ss-drop">
        <g transform="translate(103 38)">
          <path d="M4 0h112a6 6 0 0 1 6 6v16a9 9 0 0 0 0 18v16a6 6 0 0 1-6 6H4a6 6 0 0 1-6-6V40a9 9 0 0 0 0-18V6a6 6 0 0 1 6-6z" fill="#fff" />
          <path d="M86 6v50" stroke="#C9D8F3" strokeWidth="2" strokeDasharray="4 5" />
          <rect x="14" y="14" width="46" height="8" rx="4" fill={INK} />
          <rect x="14" y="30" width="32" height="6" rx="3" fill={LINE} />
          <rect x="14" y="42" width="54" height="8" rx="4" fill={BLUE} />
        </g>
      </g>
    </>
  )
}

function Phone({ x }: { x: number }) {
  return (
    <>
      <rect x={x} y="14" width="78" height="150" rx="14" fill={INK} />
      <rect x={x + 5} y="19" width="68" height="150" rx="10" fill="#fff" />
      <rect x={x + 12} y="34" width="40" height="8" rx="4" fill={LINE} />
    </>
  )
}

function Send() {
  return (
    <>
      <Phone x={38} />
      <rect x="50" y="52" width="54" height="20" rx="6" fill={BLUE} />
      <Phone x={210} />
      <path d="M126 92q42-36 78-24" fill="none" stroke={BLUE} strokeWidth="3" strokeDasharray="1 8" strokeLinecap="round" />
      <g className="ur-ss-fly">
        <rect x="221" y="52" width="56" height="58" rx="8" fill="#DCE8FD" />
        <rect x="227" y="58" width="44" height="26" rx="5" fill={BLUE} />
        <rect x="227" y="92" width="34" height="6" rx="3" fill={INK} />
      </g>
    </>
  )
}

/** 진짜 QR 이 아니라 QR 처럼 보이는 무늬다(찍어도 아무것도 안 나온다). */
const QR_CELLS = Array.from({ length: 49 }, (_, i) => ({ a: i % 7, b: Math.floor(i / 7), i })).filter(({ a, b, i }) => {
  const corner = (a < 3 && b < 3) || (a > 3 && b < 3) || (a < 3 && b > 3)
  return corner ? !(a % 4 === 1 && b % 4 === 1) : ((i * 7) % 5) < 2
})

function Scan() {
  return (
    <>
      <rect x="113" y="20" width="100" height="110" rx="14" fill="#fff" />
      <g fill={INK}>{QR_CELLS.map(({ a, b, i }) => <rect key={i} x={135 + a * 8} y={47 + b * 8} width="8" height="8" />)}</g>
      <path d="M100 40V24a12 12 0 0 1 12-12h16M198 12h16a12 12 0 0 1 12 12v16M226 110v16a12 12 0 0 1-12 12h-16M128 138h-16a12 12 0 0 1-12-12v-16" fill="none" stroke={BLUE} strokeWidth="5" strokeLinecap="round" />
      <rect className="ur-ss-scan" x="106" y="73" width="114" height="4" rx="2" fill={BLUE} />
      <g className="ur-ss-ok">
        <rect x="228" y="92" width="40" height="40" rx="12" fill={BLUE} />
        <path d="M239 112l7 7 12-13" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </>
  )
}

export function StartStepPicture({ step }: { step: 1 | 2 | 3 }) {
  return (
    <svg viewBox="0 0 326 150" className="block h-full w-full" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      {step === 1 ? <Ticket /> : step === 2 ? <Send /> : <Scan />}
    </svg>
  )
}
