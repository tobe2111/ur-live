/**
 * 🔔 오픈 알림 발송 (2026-12-22 대표 "응 추천한 대로 세 가지 모두 진행해줘").
 *
 * 시범 상품의 버튼은 "오픈 알림 받기" 다. 화면이 "이 동네에 이용권이 열리면 알려드려요" 라고 약속하므로 그 약속을 지키는 코드다.
 * 신청(`fcfs_applications.status='demo'`)한 상품과 **같은 시군구 · 같은 카테고리**에 실제 입점 매장의 이용권이 팔리고 있으면
 * 앱 안 알림과 푸시를 한 번 보내고 신청을 'notified' 로 닫는다. 다시 받고 싶으면 버튼을 다시 누르면 된다.
 *
 * - 한 사람이 같은 동네를 여러 개 신청했어도 한 회차에 알림은 하나다. 같은 상품으로 두 번 보내지 않는다.
 * - 먼저 신청을 닫고(claim) 보낸다. 두 회차가 겹쳐도 두 번 가지 않는다.
 * - 밤 9시~아침 9시(한국시간)에는 보내지 않는다. 신청은 남아 있어 아침 회차가 보낸다.
 * ⚠️ 주소를 못 읽는 상품(시군구 없음)은 짝을 못 찾는다. 추측해서 보내지 않는다.
 */
import type { Env } from '../types/env'
import { notifyUser } from '../../lib/notifications'
import { sendSystemPush } from '../../lib/system-push'
import { addressTokens } from '../../shared/korean-address'
import { demoSlugSql } from '../../shared/constants/demo-products'
import { VOUCHER_CATEGORIES } from '../../shared/constants/voucher-categories'
import { activeSellerProductSql, approvedSellerProductSql } from '../../shared/db/consumer-visible-product'
import { demoSrcSql } from '../utils/demo-store-alias'
import { swallow } from '../utils/swallow'

const CAP = 300
const CATS = VOUCHER_CATEGORIES.map(() => '?').join(',') // d1-bind-ok: 카테고리 상수 다섯 개
export const OPEN_ALERT_TYPE = 'open_alert'

interface Wait { id: number; user_id: string; category: string; address: string | null }
interface Live { id: number; name: string; category: string; restaurant_name: string | null; address: string | null }

/** 같은 동네인지 견주는 열쇠: "부산 연제구|meal_voucher". 시군구를 못 읽으면 null. */
export function townKey(address: string | null | undefined, category: string): string | null {
  const t = addressTokens(address)
  return t.sido && t.sigungu ? `${t.sido} ${t.sigungu}|${category}` : null
}

export async function handleOpenAlertNotify(env: Env, nowMs: number = Date.now()): Promise<{ notified: number; closed: number; quiet?: true }> {
  const kstHour = new Date(nowMs + 9 * 3600_000).getUTCHours()
  if (kstHour < 9 || kstHour >= 21) return { notified: 0, closed: 0, quiet: true }
  const DB = env.DB
  const { results: lives } = await DB.prepare(
    `SELECT p.id, p.name, p.category, p.restaurant_name, p.restaurant_address AS address
       FROM products p
      WHERE p.is_active = 1 AND p.seller_id IS NOT NULL AND NOT (${demoSlugSql('p')})
        AND p.category IN (${CATS})
        AND ${approvedSellerProductSql('p')} AND ${activeSellerProductSql('p')}
        AND NOT EXISTS (SELECT 1 FROM product_supply_meta pl WHERE pl.product_id = p.id AND pl.key = 'prelaunch' AND pl.value = '1')
      ORDER BY p.created_at DESC LIMIT 1000`,
  ).bind(...VOUCHER_CATEGORIES).all<Live>()
  const byTown = new Map<string, Live[]>()
  for (const l of lives || []) {
    const k = townKey(l.address, l.category)
    if (k) byTown.set(k, [...(byTown.get(k) || []), l])
  }
  if (byTown.size === 0) return { notified: 0, closed: 0 }

  // 오래 기다린 신청부터. 짝이 없는 신청이 앞을 막지 않게 한 번에 훑을 만큼 넉넉히 읽는다.
  const { results: waits } = await DB.prepare(
    `SELECT a.id, a.user_id, p.category, ${demoSrcSql('restaurant_address')} AS address
       FROM fcfs_applications a JOIN products p ON p.id = a.product_id
      WHERE a.status = 'demo' ORDER BY a.created_at LIMIT 5000`,
  ).all<Wait>()
  const groups = new Map<string, { user: string; town: string; ids: number[] }>()
  for (const w of waits || []) {
    const town = townKey(w.address, w.category)
    if (!town || !byTown.has(town)) continue
    const g = groups.get(`${w.user_id}|${town}`) || { user: String(w.user_id), town, ids: [] }
    g.ids.push(w.id)
    groups.set(`${w.user_id}|${town}`, g)
  }

  let notified = 0
  let closed = 0
  for (const g of [...groups.values()].slice(0, CAP)) {
    const { results: sent } = await DB.prepare(
      'SELECT link FROM user_notifications WHERE user_id = ? AND type = ?',
    ).bind(g.user, OPEN_ALERT_TYPE).all<{ link: string | null }>()
    const seen = new Set((sent || []).map((r) => r.link))
    const live = (byTown.get(g.town) || []).find((l) => !seen.has(`/pass/${l.id}`))
    if (!live) continue // 이미 알린 상품뿐이다. 새로 열릴 때까지 신청을 그대로 둔다.
    let won = 0
    for (const id of g.ids) {
      const r = await DB.prepare("UPDATE fcfs_applications SET status = 'notified' WHERE id = ? AND status = 'demo'").bind(id).run()
      won += r.meta?.changes || 0
    }
    if (won === 0) continue
    closed += won
    const place = g.town.split('|')[0]
    const link = `/pass/${live.id}`
    const title = `${place}에 이용권이 열렸어요`
    const body = [live.restaurant_name, live.name].filter(Boolean).join(' · ')
    await notifyUser(DB, g.user, OPEN_ALERT_TYPE, title, body, link)
    await sendSystemPush(env, 'user', g.user, { title, body, url: link }).catch(swallow('open-alert-notify'))
    notified++
  }
  return { notified, closed }
}
