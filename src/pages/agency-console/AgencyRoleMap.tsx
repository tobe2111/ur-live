/**
 * 🤝 우리가 하는 일 · 사장님이 하는 일 (2026-12-23 시안 4번, 대표 *"네 곳 다 실제 화면으로"*)
 *
 * 종전엔 *"주문·정산·사용처리는 사장님 화면에서 해요."* 작은 글 한 줄이었다. 이 기기에서 매장 화면을 처음 볼 때
 * 한 번 펼쳐 두고, 확인하면 접히며 사라진다(2026-12-24 — 늘 서 있던 '역할 보기' 버튼은 뺐다). 서버가 막는 범위(`agency-product-scope`)와 같은 말이다.
 */
import { useState } from 'react'

const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) }
injectMotionCss('ur-m-rolemap', `@keyframes ur-role-trip { 0% { transform: translateX(-216px); } 35%, 50% { transform: translateX(-108px); } 100% { transform: none; } }@keyframes ur-role-in { from { opacity: 0; } to { opacity: 1; } }.ur-role-trip { animation: ur-role-trip 2.4s cubic-bezier(.5,0,.3,1) .3s both; }.ur-role-2 { animation: ur-role-in .3s 1.2s both; }.ur-role-3 { animation: ur-role-in .3s 2.4s both; }.ur-role-fold { display: grid; grid-template-rows: 1fr; transition: grid-template-rows .32s cubic-bezier(.4,0,.2,1), opacity .2s; }.ur-role-fold[data-closing] { grid-template-rows: 0fr; opacity: 0; }@media (prefers-reduced-motion: reduce) { .ur-role-trip, .ur-role-2, .ur-role-3 { animation: none; } .ur-role-fold { transition: none; } }`)

const KEY = 'ur_agency_roles_seen_v1'

/** 이 그림이 차지하는 높이(폰 실측 325px). 처음 온 기기는 이만큼 자리를 더 잡아야 아래 줄이 안 밀린다. */
export const ROLE_MAP_PX = 325
export const roleMapUnseen = () => { try { return localStorage.getItem(KEY) !== '1' } catch { return false } }

export function useRoleMap() {
  const [shown, setShown] = useState(roleMapUnseen)
  return {
    shown,
    close: () => { try { localStorage.setItem(KEY, '1') } catch { /* 저장소가 막힌 창 */ } setShown(false) },
  }
}

const OURS = ['이용권 등록', '판매 내역 보기', '소개비 정하기']
const OWNER = ['손님 QR 찍기', '주문과 환불', '정산 계좌']

export default function AgencyRoleMap({ onClose }: { onClose: () => void }) {
  // 🎬 툭 사라지지 않고 접힌다 — 아래 버튼과 줄이 제자리로 올라오는 게 보인다.
  const [closing, setClosing] = useState(false)
  function confirm() {
    let still = true
    try { still = !window.matchMedia || window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { /* 미지원 */ }
    if (still) { onClose(); return }
    setClosing(true)
    window.setTimeout(onClose, 320)
  }
  return (
    <div className="ur-role-fold" data-closing={closing || undefined}>
    <section aria-label="역할 나누기" data-testid="agency-role-map" className="min-h-0 overflow-hidden px-4">
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-brand p-3 text-white">
          <h3 className="text-[15px] font-medium">우리가 해요</h3>
          <ul className="mt-2">{OURS.map((t) => <li key={t} className="border-t border-white/25 py-2 text-[13px]">{t}</li>)}</ul>
        </div>
        <div className="rounded-xl bg-gray-100 dark:bg-white/5 p-3">
          <h3 className="text-[15px] font-medium text-gray-900 dark:text-white">사장님이 해요</h3>
          <ul className="mt-2">{OWNER.map((t) => <li key={t} className="border-t border-rule py-2 text-[13px] text-gray-700 dark:text-gray-200">{t}</li>)}</ul>
        </div>
      </div>
      <svg viewBox="0 0 340 84" className="mt-3 block w-full" role="img" aria-label="우리가 이용권을 등록하면 손님이 사고, 사장님이 QR을 찍어요">
        <g className="text-gray-300 dark:text-gray-600" stroke="currentColor" fill="currentColor">
          <path d="M62 30H278" strokeWidth="4" strokeLinecap="round" />
          <circle cx="62" cy="30" r="6" /><circle cx="170" cy="30" r="6" /><circle cx="278" cy="30" r="6" />
        </g>
        <g className="ur-role-trip">
          <path d="M252 14h52a4 4 0 0 1 4 4v7a5 5 0 0 0 0 10v7a4 4 0 0 1-4 4h-52a4 4 0 0 1-4-4v-7a5 5 0 0 0 0-10v-7a4 4 0 0 1 4-4z" fill="#1C69EF" />
          <path d="M290 18v24" stroke="#fff" strokeWidth="2" strokeDasharray="3 4" />
          <path d="M258 26h20M258 34h13" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
        </g>
        <g textAnchor="middle" fontSize="13" fontWeight="500" fill="currentColor" className="text-gray-900 dark:text-white">
          <text x="62" y="74">우리가 등록</text>
          <text x="170" y="74" className="ur-role-2">손님이 구매</text>
          <text x="278" y="74" className="ur-role-3">사장님이 QR</text>
        </g>
      </svg>
      <button type="button" onClick={confirm} className="mb-3 mt-2 h-11 w-full rounded-xl text-[15px] font-medium text-brand-text active:opacity-70">확인했어요</button>
    </section>
    </div>
  )
}
