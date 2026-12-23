/**
 * 📸 마이 첫 화면 스크립트 — 배경·규칙은 `shared/my-snapshot.ts`. 앱보다 먼저 도는 ES5 한 덩어리다(실패하면 종전 로더).
 *
 *  ① (`/seller/*` 주소) 사장님이면 주소를 마이로 바꾼다 — 앱이 하던 이동(`sellerEntryRedirect`)을 부팅 전에. 에이전시 직원이면 그대로 둔다.
 *  ② 로그인 흔적이 있으면 서버가 그린 로그인 전 화면을 걷어낸다.
 *  ③ 사장님·에이전시면 그 화면 코드를 미리 받는다(종전엔 앱이 뜬 뒤에야 출발).
 *  ④ 저장해 둔 내 화면을 띄운다 — 앱 CSS 가 붙은 뒤에만(스타일 없는 글자가 번쩍이지 않게).
 *     열 화면이 정해진 주소(`?tool=`·`?atool=`)면 마이가 아니라 **그 화면의 틀**(← 와 빈 머리)을 띄운다 — 마이가 스쳐 지나가지 않게.
 */
import { MY_SNAP_KEY, MY_SNAP_MAX_AGE_MS, MY_SNAP_MAX_WIDTH } from '../../shared/my-snapshot'
import { HOME_LIKE, OWN_PATH, RENDER_BARE, TOOL_PARAM } from '../../shared/seller-tool-paths'

export const MY_PATHNAME = '/user/profile'

/** 부팅 전에 마이로 바꿔도 되는 `/seller/*` 주소의 도착지. 아니면 null(종전 경로). 규칙은 `lib/seller-deep-link.ts` 와 같다(시험 대조). */
export function ownerMyTarget(pathname: string, search: string, authed: boolean): string | null {
  if (!authed || !(pathname === '/seller' || pathname.startsWith('/seller/'))) return null
  // 로그인·가입·콜백처럼 자기 화면이 있는 주소는 손대지 않는다.
  if (RENDER_BARE.has(pathname) || /^\/seller\/(?:login|relink|register|signup|waiting|forgot-password|reset-password|tiktok-callback)(?:\/|$)/.test(pathname)) return null
  if (HOME_LIKE.has(pathname)) return MY_PATHNAME
  if (OWN_PATH[pathname] === 'scan') return null
  return `${MY_PATHNAME}?${TOOL_PARAM}=${encodeURIComponent(pathname + (search === '?' ? '' : search))}`
}

/** 에이전시 주소(`/agency?tool=…`)의 도착지 — `AgencyHomePage` → `agencyMyPath` 와 같다(시험 대조). 하위 주소는 자기 화면이 있다. */
export function agencyMyTarget(pathname: string, search: string): string | null {
  if (pathname !== '/agency') return null
  const tool = new URLSearchParams(search).get(TOOL_PARAM)
  return tool ? `${MY_PATHNAME}?atool=${encodeURIComponent(tool)}` : MY_PATHNAME
}

/** `FullPage` 의 머리와 같은 모양(제목은 앱이 채운다). */
const TOOL_FRAME = '<div class="bg-surface fixed inset-0 flex flex-col"><header class="shrink-0 border-b border-rule pt-[env(safe-area-inset-top)]"><div class="w-full mx-auto flex h-14 items-center px-1"><span class="flex h-11 w-11 shrink-0 items-center justify-center text-gray-900 dark:text-white"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="h-6 w-6" aria-hidden="true"><path d="m15 18-6-6 6-6"></path></svg></span></div></header><div class="flex-1 min-h-0 overflow-hidden"></div></div>'

const js = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, '')

export function mySnapshotBootScript(nonce: string, opts: { target?: string | null; agencyTarget?: string | null; owner?: readonly string[]; agency?: readonly string[] } = {}): string {
  const body = `(function(){try{var d=document,L=localStorage,S=sessionStorage,T=${js(opts.target ?? null)},G=${js(opts.agencyTarget ?? null)};
var id=L.getItem('user_id')||'',u=id||L.getItem('session_login')||'',a=L.getItem('agency_console_token')||'',a2=a||S.getItem('agency_console_token')||'',k=L.getItem('seller_token')||'';
if(T){var ag=false;try{ag=JSON.parse(atob(k.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).agency_staff_id!=null}catch(e){}
if(!id||ag)return;history.replaceState(null,'',T)}
if(G){if(!a2)return;history.replaceState(null,'',G)}
if(!u&&!a2)return;
var g=d.getElementById('ur-first-screen');if(g)g.parentNode.removeChild(g);
function css(){var c=d.querySelector('link[rel="stylesheet"][href*="/assets/index-"]');return !c||(c.sheet&&c.media!=='print')}
var P=(k?${js(opts.owner ?? [])}:[]).concat(a2?${js(opts.agency ?? [])}:[]),r=css()?'modulepreload':'ur-modulepreload';
for(var i=0;i<P.length;i++){var l=d.createElement('link');l.rel=r;l.crossOrigin='';l.setAttribute('href',P[i]);d.head.appendChild(l)}
if(innerWidth>=${MY_SNAP_MAX_WIDTH})return;
var tool=/[?&]a?tool=/.test(location.search),h=0,m=${js(TOOL_FRAME)};
if(!tool){var s=JSON.parse(L.getItem('${MY_SNAP_KEY}')||'null');
if(!s||!s.html||s.w!==id+'|'+a2.slice(-16)||Date.now()-s.t>${MY_SNAP_MAX_AGE_MS})return;h=s.h;m=s.html}
var on=0;function show(){if(on||!css())return;on=1;var R=d.getElementById('root');if(!R)return;
var n=d.createElement('div'),b=R.querySelector('[style*="min-height:100dvh"]');n.id='ur-first-screen';n.setAttribute('data-snap',tool?'tool':String(h));n.innerHTML=m;if(tool&&b)n.querySelector('header').nextSibling.appendChild(b);R.textContent='';R.appendChild(n)}
show();if(!on)d.addEventListener('load',show,true)}catch(e){}})()`
  return `<script nonce="${nonce.replace(/"/g, '')}">${body}</script>`
}
