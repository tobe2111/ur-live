/**
 * ⏸️ **도메인 단위 일시정지** (2026-12-02 대표 *"기존 b2b 모집하는 건 보류하고 여기에 집중한다.
 *    유료요금제지만 5달러 치의 이상으로 넘어서면 안돼."*).
 *
 *   `ADS_LANES_PAUSED`(lane-pause.ts)는 **전부** 멈춘다 — 인플루언서까지. 대표가 멈추라고 한 것은 B2B
 *   (업체 풀 `company`) 수집뿐이다. 그래서 도메인 단위 스위치를 따로 둔다.
 *
 *   · 스위치: `platform_settings.ads_paused_domains` = `'company'` (쉼표로 여럿). 어드민 설정 저장(PUT /api/admin/tools/settings)으로 켜고 끈다.
 *     env 가 아니라 설정인 이유: 세션·대표가 재배포 없이 바로 켜고 끈다(카페 게이트와 같은 이유).
 *   · 멈추는 곳 두 군데 — DO 알람(`lane-alarm.ts`)과 cron kick(`index.ts`). 둘 다 체인·등록은 살린다.
 *   · 🔗 면제: `collect-commerce` — 이 레인 뒤에 **광고주 사업자번호 단건 조회**(company-bizno-queue.ts)가 붙어 있다.
 *     B2B 가 멈춰 있으면 그 레인은 수집을 건너뛰고 단건 조회만 한다(lane-alarm-runners.ts).
 *     `silence-digest` 는 관측이라 면제(멈춘 이유를 볼 창을 같이 닫지 않는다 — lane-pause.ts 와 같은 원칙).
 *   · 침묵 감시: 정지 표식(`ads:lanes-paused`)에 `paused_domains=` 를 싣고, 감시가 그 도메인 레인의 침묵을
 *     경보가 아니라 '일시정지 중' 으로 분류한다(cron-heartbeat.ts `isPausedAdsBeat`).
 */
import { ADS_DOMAINS, laneDomain, laneKey, type AdsDomain } from './lane-domains'

export const DOMAIN_PAUSE_KEY = 'ads_paused_domains'
export const DOMAIN_PAUSE_EXEMPT_LANES: ReadonlySet<string> = new Set(['collect-commerce', 'silence-digest'])

export function parsePausedDomains(v: unknown): Set<AdsDomain> {
  const out = new Set<AdsDomain>()
  for (const p of String(v ?? '').split(',')) {
    const d = p.trim().toLowerCase()
    if ((ADS_DOMAINS as readonly string[]).includes(d)) out.add(d as AdsDomain)
  }
  return out
}

/** 설정 한 줄 읽기(본진 DB). 못 읽으면 **아무것도 안 멈춘다**(읽기 실패가 수집 전체를 세우면 안 된다). */
export async function readPausedDomains(env: unknown): Promise<Set<AdsDomain>> {
  const DB = (env as { DB?: D1Database } | undefined)?.DB
  if (!DB) return new Set()
  const row = await DB.prepare('SELECT value FROM platform_settings WHERE key = ?').bind(DOMAIN_PAUSE_KEY)
    .first<{ value: string }>().catch(() => null)
  return parsePausedDomains(row?.value)
}

export function laneDomainPaused(lane: string, paused: ReadonlySet<AdsDomain>): boolean {
  if (!paused.size) return false
  const k = laneKey(String(lane).replace(/^\/__ads\//, '').replace(/^ads:/, ''))
  if (DOMAIN_PAUSE_EXEMPT_LANES.has(k)) return false
  return paused.has(laneDomain(k))
}
