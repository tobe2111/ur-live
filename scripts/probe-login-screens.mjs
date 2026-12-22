#!/usr/bin/env node
/**
 * 🤖 로그인해야 보이는 화면을 매일 열어 본다 (2026-12-22 — 대표 "페이지마다 에러들이 아직 있는 경우가 최근까지 많았어").
 *
 * 왜: 손님이 보는 공개 화면은 여러 검사가 보지만, 로그인 뒤 화면은 아무도 안 봤다. 그래서 환불 요청·상품 문의·실시간 현황·
 *     매장 원장이 **모든 사장님에게** "불러오지 못했어요" 인 채 있었다. 처음 전부 열어 본 날(2026-12-22) 한 번에 나왔다.
 *
 * 사용:
 *   node scripts/probe-login-screens.mjs                 # 손님 + 사장님 + 에이전시
 *   node scripts/probe-login-screens.mjs --role=사장님    # 한쪽만
 *   node scripts/probe-login-screens.mjs --dark          # 다크 모드로
 *   node scripts/probe-login-screens.mjs --shots=<폴더>   # 문제 난 화면을 그림으로
 * 끝나는 값: 0 깨끗 · 1 문제 있음 · 2 점검기 자신이 로그인하지 못함(화면 문제가 아니다).
 *
 * 계정: `[테스트] 화면점검` 손님(users.id 60) · 매장 35 · 에이전시 6. 진짜 손님·사장님 계정은 쓰지 않는다.
 *   비밀번호는 어디에도 저장하지 않는다 — 세션에 들어오는 `URDEAL_ADMIN_PASSWORD` 에서 계산한다(그 값이 바뀌면 이 계정 비밀번호도 바꾼다).
 * 안전: 화면이 보내는 쓰기(POST·PATCH·DELETE)는 **전부 막는다.** 돈·발송·저장이 일어나지 않는다. TLS 검증은 끄지 않는다.
 *
 * ⚠️ 못 보는 것: 실제 주문이 있어야 채워지는 부분(사용 처리·환불 처리·정산 내역) · 버튼을 눌러야 열리는 창 · 저장이 되는지.
 */
import { createHmac } from 'node:crypto'
import { existsSync, readFileSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = 'https://urdeal.kr'
const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.0.0 Mobile Safari/537.36'
const ROBOT = { email: 'page-check-robot@store.invalid', store: 35, product: 3127 }

/** 로그인해야 뜻이 있는 손님 화면. 새 화면을 만들면 한 줄 더한다. */
// import 가 아니라 require 로 읽는다 — import 면 시험(vite)이 CI 에 없는 이 파일을 미리 찾다가 멎는다.
const GLOBAL_PLAYWRIGHT = '/opt/node22/lib/node_modules/playwright/index.js'

export const USER_PAGES = [
  '/user/profile', '/my-orders', '/my-vouchers', '/my-returns', '/my-gifticons', '/my-coupons', '/my-reviews', '/my-commissions',
  '/my-deal-history', '/my-seeding', '/my/follows', '/my/digital', '/mypage/addresses', '/mypage/wishlist', '/mypage/group-buys',
  '/wishlist', '/interest-list', '/following', '/notifications', '/referral', '/checkout', '/account/settings', '/account/api-keys',
  '/u/me/add', '/u/me/manage', '/u/me/earnings', '/influencer/dashboard', '/influencer/settlement', '/influencer/analytics', '/influencer/discover',
  '/store/new', '/store/find', '/store/scan', '/store/seeding', '/store/first-voucher',
]
export const AGENCY_PAGES = ['/agency', '/user/profile']
/** 라우트 파일이 달라 저절로 안 뽑히는 사장님 화면. */
export const OWNER_EXTRA = ['/user/profile', '/store/bank', '/store/biz-cert']

/** 사장님 화면은 라우트 파일에서 뽑는다 — 새 화면이 생기면 저절로 점검 대상이 된다. */
export function sellerPages(source, productId = ROBOT.product) {
  const fill = {
    '/seller/products/:id/edit': `/seller/products/${productId}/edit`,
    '/seller/products/:id/booking-slots': `/seller/products/${productId}/booking-slots`,
    '/seller/group-buy/:productId/content': `/seller/group-buy/${productId}/content`,
  }
  // `/seller/waiting` 은 승인 대기 매장만 본다 — 승인된 점검 매장으로는 쓰기를 보내야 넘어가서 늘 비어 보인다.
  const paths = [...source.matchAll(/<Route\s+[^>]*?path="([^"]+)"/gs)].map((m) => m[1])
  return [...new Set(paths)]
    .filter((p) => p.startsWith('/seller') && !/\*|callback|login|forgot|reset|signup|waiting/.test(p))
    .map((p) => (p.includes(':') ? fill[p] : p)).filter(Boolean)
}

/** 화면에 나오면 안 되는 문장. */
export const BAD_TEXT = /불러오지 못|오류가 발생|에러가 발생|문제가 발생|페이지를 찾|권한이 없|NaN|undefined|\[object Object\]|Something went wrong|Invalid Date/

/** 점검 계정 비밀번호 — 저장하지 않고 계산한다. */
export function robotPassword(seed) {
  return `Pc!${createHmac('sha256', seed).update('urdeal:page-check-robot').digest('base64url').slice(0, 24)}9a`
}

/** 규칙이 일부러 막은 것(화면이 이유를 말해 준다)은 고장이 아니다. 예: 에이전시가 맡은 매장의 파트너 찾기. */
export const isIntendedBlock = (status, body) => (status === 403 || status === 429) && body?.blocked === true && Boolean(body?.code)

class LoginFailed extends Error {}

async function login(seed) {
  const jar = new Map()
  const call = async (method, path, body) => {
    const headers = { 'User-Agent': UA, Origin: BASE, Referer: `${BASE}/`, Accept: 'application/json' }
    if (jar.size) headers.Cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ')
    if (jar.has('csrf_token')) headers['X-CSRF-Token'] = jar.get('csrf_token')
    if (body) headers['Content-Type'] = 'application/json'
    const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined })
    for (const c of res.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar.set(kv.slice(0, i), kv.slice(i + 1)) }
    return { status: res.status, data: await res.json().catch(() => ({})) }
  }
  await call('GET', '/api/csrf-token')
  const user = await call('POST', '/api/auth/login', { email: ROBOT.email, password: robotPassword(seed) })
  if (user.status !== 200) throw new LoginFailed(`손님 로그인 ${user.status} ${user.data?.error ?? ''}`)
  const seat = await call('POST', `/api/seller/stores/${ROBOT.store}/token`, {})
  if (seat.status !== 200) throw new LoginFailed(`사장님 자리 ${seat.status} ${seat.data?.error ?? ''}`)
  const agency = await call('POST', '/api/agency-console/kakao/session', {})
  if (agency.status !== 200) throw new LoginFailed(`에이전시 ${agency.status} ${agency.data?.error ?? ''}`)
  const me = { user_type: 'user', user_id: String(user.data.data.user.id), user_name: '[테스트] 화면점검', user_phone: '01000000000' }
  const s = seat.data.data
  return {
    cookies: [...jar].map(([name, value]) => ({ name, value, domain: 'urdeal.kr', path: '/', secure: true })),
    storage: {
      손님: me,
      사장님: { ...me, seller_token: s.seller_token, seller_id: String(ROBOT.store), seller_username: s.seller.username, seller_name: s.seller.business_name },
      에이전시: { agency_console_token: agency.data.token, agency_console_profile: JSON.stringify({ staff: agency.data.staff, agency: agency.data.agency }) },
    },
  }
}

/** 바탕과 거의 같은 색인 버튼 글자를 찾는다(브라우저 안에서 돈다). 그림·겹친 판 위 글자는 판정하지 않는다. */
function faintButtons() {
  const rgba = (s) => { const m = (s || '').match(/[\d.]+/g); return m ? [+m[0], +m[1], +m[2], m[3] === undefined ? 1 : +m[3]] : [0, 0, 0, 0] }
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]) }
  const out = new Set()
  for (const el of document.querySelectorAll('button')) {
    const text = (el.innerText || '').trim()
    if (text.length < 2 || el.disabled || !el.getClientRects().length) continue
    const style = getComputedStyle(el)
    let node = el, bg = rgba(style.backgroundColor), skip = false
    while (bg[3] < 0.9 && node.parentElement) {
      const s = getComputedStyle(node)
      if (s.backgroundImage !== 'none' || s.position === 'absolute' || s.position === 'fixed' || el.previousElementSibling?.matches('[aria-hidden]')) { skip = true; break }
      node = node.parentElement; bg = rgba(getComputedStyle(node).backgroundColor)
    }
    if (skip || style.backgroundImage !== 'none') continue
    const a = lum(rgba(style.color)), b = lum(bg[3] < 0.9 ? [255, 255, 255] : bg)
    if ((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) < 1.3 && el.childElementCount === 0) out.add(text.slice(0, 30))
  }
  return [...out].slice(0, 5)
}

async function visit(browser, auth, job, opts) {
  const found = new Set(), pending = []
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'block', userAgent: UA })
  try {
    if (job.role !== '에이전시') await context.addCookies(auth.cookies)
    await context.addInitScript((o) => { try { for (const k in o) localStorage.setItem(k, o[k]) } catch { /* 저장소 막힘 */ } },
      { ...auth.storage[job.role], ur_theme_mode_v1: opts.dark ? 'dark' : 'light' })
    // 쓰기는 하나도 내보내지 않는다.
    await context.route('**/*', (r) => (['GET', 'HEAD', 'OPTIONS'].includes(r.request().method()) ? r.continue() : r.abort()))
    const page = await context.newPage()
    page.on('pageerror', (e) => found.add(`화면 오류: ${String(e.message).slice(0, 160)}`))
    page.on('response', (r) => {
      const u = new URL(r.url())
      if (u.origin === BASE && u.pathname.startsWith('/api/') && r.status() >= 400) pending.push(r.json().catch(() => null).then((body) => {
        if (!isIntendedBlock(r.status(), body)) found.add(`서버 거절 ${r.status()}: ${u.pathname}`)
      }))
    })
    await page.goto(BASE + job.path, { waitUntil: 'domcontentloaded', timeout: 30_000 })
    await page.waitForTimeout(5_500)
    let text = await page.evaluate(() => document.body.innerText)
    if (text.trim().length < 15) { await page.waitForTimeout(6_000); text = await page.evaluate(() => document.body.innerText) }
    if (text.trim().length < 15) found.add('빈 화면')
    await Promise.all(pending)
    for (const line of new Set(text.split('\n').map((l) => l.trim()))) if (line.length < 140 && BAD_TEXT.test(line)) found.add(`문구: ${line}`)
    if (/\/login(\?|$)/.test(page.url())) found.add('로그인 화면으로 튕김')
    if (await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) > 1) found.add('가로로 넘침')
    for (const t of await page.evaluate(faintButtons)) found.add(`안 보이는 버튼 글자: ${t}`)
    if (found.size && opts.shots) await page.screenshot({ path: join(opts.shots, `${job.role}${job.path.replace(/[^a-z0-9]/gi, '_')}.png`) })
  } catch (e) {
    found.add(`열지 못함: ${String(e.message).split('\n')[0].slice(0, 140)}`)
  } finally { await context.close() }
  return [...found]
}

async function main() {
  const args = process.argv.slice(2)
  const opt = (n) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3)
  const seed = process.env.URDEAL_ADMIN_PASSWORD
  if (!seed) throw new LoginFailed('URDEAL_ADMIN_PASSWORD 가 이 세션에 없다')
  const jobs = [
    ...USER_PAGES.map((path) => ({ role: '손님', path })),
    ...[...sellerPages(readFileSync(join(ROOT, 'src/routes/seller.routes.tsx'), 'utf8')), ...OWNER_EXTRA].map((path) => ({ role: '사장님', path })),
    ...AGENCY_PAGES.map((path) => ({ role: '에이전시', path })),
  ].filter((j) => !opt('role') || j.role === opt('role'))
  if (!jobs.length) throw new Error(`볼 화면이 0개다 — --role 은 손님 · 사장님 · 에이전시 중 하나 (받은 값: ${opt('role')})`)
  const shots = opt('shots'); if (shots) mkdirSync(shots, { recursive: true })

  const auth = await login(seed)
  // 원격 세션의 크로미움은 전역 playwright 와 짝이다(레포 안 것은 판이 달라 브라우저를 못 찾는다).
  const require = createRequire(import.meta.url)
  const { chromium } = require(existsSync(GLOBAL_PLAYWRIGHT) ? GLOBAL_PLAYWRIGHT : 'playwright')
  const proxy = process.env.HTTPS_PROXY
  const browser = await chromium.launch(proxy
    ? { proxy: { server: proxy }, args: ['--ssl-version-max=tls1.2', '--disable-features=PostQuantumKyber,EncryptedClientHello'] } : {})
  let next = 0, bad = 0
  await Promise.all(Array.from({ length: 10 }, async () => {
    while (next < jobs.length) {
      const job = jobs[next++]
      let found = await visit(browser, auth, job, { dark: args.includes('--dark'), shots })
      if (found.length) found = await visit(browser, auth, job, { dark: args.includes('--dark'), shots }) // 한 번 더 — 회선 탓인 것을 거른다
      if (found.length) { bad++; console.log(`🔴 ${job.role} ${job.path}\n   ${found.join('\n   ')}`) }
    }
  }))
  await browser.close()
  console.log(`${bad ? '🔴' : '✅'} 로그인 화면 ${jobs.length}개 중 문제 ${bad}개`)
  process.exitCode = bad ? 1 : 0
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e instanceof LoginFailed ? `⚠️ 점검기가 로그인하지 못했다(화면 문제가 아니다): ${e.message}` : e); process.exit(2) })
}
