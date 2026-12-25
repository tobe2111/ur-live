/**
 * 🤝 소개비 제안(`/i/offer/:token`) · 협업 코드(`/i/join/:code`) 첫 화면을 서버가 그린다 (2026-12-25).
 *
 * 라이브 실측(폰 4G · CPU 4배): 코드를 미리 받고 시드를 실어도 첫 글자가 2.1~2.7초 그대로였다. 앱이 다 켜져야
 * 그렸고, 그동안은 이 화면과 상관없는 **목록 모양 회색 칸**이 보였다. 매장 이름과 소개비는 첫 응답에 이미 있다.
 *
 * 모양은 앱의 `LinkLanding` + `CollabOffer` 첫 렌더와 같다(시험이 앱을 진짜로 렌더해 맞대 본다).
 * 이용권 그림은 **출발 자리**에 둔다 — 앱의 움직임이 거기서 시작하므로 이어져 보인다.
 * 로그인 전이면 버튼이 링크다: 앱이 켜지기 전에 눌러도 같은 곳(로그인)으로 간다.
 * 지난 제안 · 이미 수락한 제안 · 못 읽은 시드는 그리지 않는다(`''` → 로더, 종전과 같다). 폰만.
 */
import { introFeeWon } from '../../shared/intro-fee'
import { seedObject } from './life-share-ssr'
import { logoHtml } from './logo-html'

const esc = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const won = (n: number) => n.toLocaleString('ko-KR')

interface Seed {
  seller_name?: string | null; address?: string | null; commission_pct?: number; requires_approval?: boolean
  product_name?: string | null; product_price?: number | null; product_support?: string | null; channels?: string | null; message?: string | null; status?: string
}

const row = (label: string, value: string) =>
  `<div class="flex min-h-[48px] items-center justify-between gap-3 border-t border-rule py-3"><dt class="shrink-0 text-[15px] text-ink-soft">${label}</dt>` +
  `<dd class="min-w-0 text-right text-[15px] font-medium tabular-nums text-ink">${esc(value)}</dd></div>`

const STEPS = ['내가 소개', '손님이 사용', '소개비 적립']
const TRIP =
  '<svg viewBox="0 0 340 84" class="block w-full" role="img" aria-label="내가 소개한 이용권을 손님이 쓰면 소개비가 쌓여요">' +
  '<g class="text-gray-300 dark:text-gray-600" stroke="currentColor" fill="currentColor"><path d="M62 30H278" stroke-width="4" stroke-linecap="round"></path>' +
  '<circle cx="62" cy="30" r="6"></circle><circle cx="170" cy="30" r="6"></circle><circle cx="278" cy="30" r="6"></circle></g>' +
  '<g style="transform:translateX(-216px)"><path d="M252 14h52a4 4 0 0 1 4 4v7a5 5 0 0 0 0 10v7a4 4 0 0 1-4 4h-52a4 4 0 0 1-4-4v-7a5 5 0 0 0 0-10v-7a4 4 0 0 1 4-4z" class="fill-brand"></path>' +
  '<path d="M290 18v24" class="stroke-white" stroke-width="2" stroke-dasharray="3 4"></path><path d="M258 26h20M258 34h13" class="stroke-white" stroke-width="3" stroke-linecap="round"></path></g>' +
  '<g text-anchor="middle" font-size="13" font-weight="500" fill="currentColor" class="text-ink">' +
  `<text x="62" y="74">${STEPS[0]}</text><text x="170" y="74">${STEPS[1]}</text><text x="278" y="74">${STEPS[2]}</text></g></svg>`

function channelsOf(v: unknown): string {
  try { const a = JSON.parse(String(v || '[]')); return Array.isArray(a) ? a.join(', ') : '' } catch { return '' }
}

/** @param authed 세션 쿠키가 있는가 — 버튼 글자만 다르다. */
export function buildCollabFirstScreen(payload: unknown, pathname: string, loaderHtml: string, authed: boolean): string {
  const d = (seedObject(payload) as { data?: Seed } | null)?.data
  const m = /^\/i\/(join|offer)\/([^/]+)$/.exec(pathname)
  if (!d || !m || !d.seller_name) return ''
  const join = m[1] === 'join'
  if (!join && d.status !== 'pending') return ''
  const pct = Number(d.commission_pct) || 0
  const fee = join ? null : introFeeWon(d.product_price, pct)
  const sub = join ? d.address : d.product_name
  const channels = join ? '' : channelsOf(d.channels)
  const rows = join
    ? (d.requires_approval ? row('시작', '매장 승인 후') : '')
    : row('체험 상품', d.product_support === 'free' ? '무료로 받아요' : '직접 구매해요') + (channels ? row('올릴 곳', channels) : '')
  const btn = 'ur-btn ur-btn-lg ur-btn-primary flex w-full min-w-0'
  const back = `/login?returnUrl=${encodeURIComponent(pathname + (join ? '?auto=1' : ''))}`
  const cta = authed
    ? `<button type="button" class="${btn}">${join ? '협업 시작하기' : '수락하기'}</button>`
    : `<a href="${esc(back)}" class="${btn}">${join ? '카카오 로그인하고 시작하기' : '카카오 로그인하고 수락하기'}</a>`
  const body =
    `<div><h1 class="text-[24px] font-bold tracking-[-0.01em] text-ink">${esc(d.seller_name)}</h1>` +
    (sub ? `<p class="mt-1 text-[15px] text-ink-soft">${esc(sub)}</p>` : '') +
    (pct > 0
      ? `<div class="mt-8" data-testid="collab-fee"><p class="text-[15px] text-ink-soft">${fee != null ? '한 장 팔릴 때마다 소개비' : '팔린 값에서 받는 소개비'}</p>` +
        `<p class="mt-1 text-[40px] font-bold leading-tight tracking-[-0.02em] tabular-nums text-ink">${fee != null ? `${won(fee)}원` : `${pct}%`}</p>` +
        (fee != null ? `<p class="mt-1 text-[13px] tabular-nums text-ink-soft">${won(Number(d.product_price))}원의 ${pct}%</p>` : '') +
        `</div><div class="mt-8">${TRIP}</div>`
      : '') +
    (rows ? `<dl class="mt-5">${rows}</dl>` : '') +
    (!join && d.message ? `<p class="border-t border-rule py-5 text-[15px] leading-relaxed whitespace-pre-wrap text-ink">${esc(d.message)}</p>` : '') +
    '</div>'
  return '<div id="ur-first-screen"><div class="min-h-[100dvh] bg-warm"><div class="mx-auto flex min-h-[100dvh] w-full max-w-[480px] flex-col px-5">' +
    `<header class="py-5"><a href="/" aria-label="유어딜 홈" class="inline-flex">${logoHtml(20)}</a></header>` +
    `<main class="flex-1 pb-8 pt-5">${body}</main>` +
    `<div class="sticky bottom-0 bg-warm pb-[calc(20px+env(safe-area-inset-bottom))] pt-3">${cta}</div>` +
    `</div></div></div>${loaderHtml.replace('min-height:100dvh', 'min-height:34dvh')}`
}
