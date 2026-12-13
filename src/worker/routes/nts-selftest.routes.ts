/**
 * 🔬 국세청 연결 자가 점검 (2026-12-13 — 새벽 자동 노출 켠 뒤 "실제로 붙는지" 확인)
 *
 * 왜: 사장님 가입 자동 노출(`store-auto-visible.ts`)은 국세청이 응답하지 않으면 **조용히 사람 확인**으로 떨어진다.
 *   화면도 정상처럼 보이므로 키가 없거나 거절돼도 아무도 모른다. Cloudflare 시크릿은 값을 볼 수 없고,
 *   세션 컨테이너에서는 공공 API 도메인이 막혀 있다. ⇒ **운영 서버 안에서** 같은 함수를 한 번 불러 결과만 돌려준다.
 *
 * 무엇을 하나(읽기 전용):
 *   • 키 두 자리(PUBLIC_DATA_SERVICE_KEY · NTS_API_KEY) 각각: 있음/없음, 인코딩판 모양인지(`%` 포함 여부만).
 *   • 공개된 사업자번호 하나로 상태조회 + 일부러 틀린 대표자/개업일로 진위확인 → 키가 살아 있으면 `ok:true, valid:'02'`.
 *     (맞는 대표자 정보를 넣지 않는다 — 남의 정보를 다루지 않으려고. '02' 가 나오면 인증·주소·인코딩이 다 맞다는 뜻.)
 *   • 지금까지의 기록: seller_meta `nts_checked` 값별 개수 · 자동 노출 표식 개수(개수만, 매장 정보 없음).
 * 하지 않는 것: DB 쓰기 · 매장 승인/노출 변경 · 키 값 출력(응답 어디에도 키가 들어가지 않는다 — 테스트가 잰다).
 * 인증: `X-Repair-Token`(= REPAIR_SCHEMA_TOKEN, 배포 파이프라인이 쓰는 값). 없거나 틀리면 403.
 * 호출: `.github/workflows/nts-selftest.yml`(트리거 파일 bump).
 */
import { Hono } from 'hono'
import { secretEquals } from '../utils/secret-compare'
import { ntsCheckStatus, ntsValidateBusiness } from '../utils/nts-business-verify'
import { AUTO_VISIBLE_META_KEY } from '@/shared/db/consumer-visible-product'

type Env = { DB?: D1Database; REPAIR_SCHEMA_TOKEN?: string; PUBLIC_DATA_SERVICE_KEY?: string; NTS_API_KEY?: string }

/** 공개된 대기업 사업자번호(계속사업자) — 점검 전용. */
export const NTS_SELFTEST_BNO = '1248100998'
const KEY_SOURCES = ['PUBLIC_DATA_SERVICE_KEY', 'NTS_API_KEY'] as const

export const ntsSelftestRoutes = new Hono<{ Bindings: Env }>()

ntsSelftestRoutes.get('/api/_internal/nts-selftest', async (c) => {
  if (!secretEquals(c.env.REPAIR_SCHEMA_TOKEN, c.req.header('X-Repair-Token'))) return c.json({ success: false, error: 'unauthorized' }, 403)

  const keys: Array<Record<string, unknown>> = []
  for (const name of KEY_SOURCES) {
    const v = String(c.env[name] || '').trim()
    if (!v) { keys.push({ name, present: false }); continue }
    const st = await ntsCheckStatus(v, [NTS_SELFTEST_BNO])
    const va = await ntsValidateBusiness(v, { businessNumber: NTS_SELFTEST_BNO, representative: '점검용', startDate: '19000101' })
    keys.push({
      name, present: true,
      looks_encoded: /%[0-9A-Fa-f]{2}/.test(v),
      status_ok: st.length > 0,
      status_b_stt: st[0]?.b_stt ?? null,
      validate_ok: va.ok,
      validate_valid: va.valid,
      // 메시지는 고정 문구 + HTTP 코드뿐이지만, 혹시 모를 키 조각을 한 번 더 가린다.
      validate_message: String(va.message || '').split(v).join('***').replace(/serviceKey=[^&\s]*/g, 'serviceKey=***').slice(0, 160),
    })
  }
  // 자동 노출 라우트와 같은 순서: PUBLIC_DATA_SERVICE_KEY 가 있으면 그것, 없으면 NTS_API_KEY.
  const usedByAutoVisible = KEY_SOURCES.find((n) => String(c.env[n] || '').trim()) ?? null

  let history: Record<string, unknown> = {}
  const DB = c.env.DB
  if (DB) {
    const checked = await DB.prepare("SELECT COALESCE(value, '') AS v, COUNT(*) AS n FROM seller_meta WHERE key = 'nts_checked' GROUP BY COALESCE(value, '') ORDER BY v")
      .all<{ v: string; n: number }>().catch(() => null)
    const auto = await DB.prepare("SELECT COUNT(*) AS n FROM seller_meta WHERE key = ? AND COALESCE(value, '') != ''")
      .bind(AUTO_VISIBLE_META_KEY).first<{ n: number }>().catch(() => null)
    history = {
      nts_checked: Object.fromEntries((checked?.results || []).map((r) => [r.v === '' ? 'empty' : r.v, Number(r.n)])),
      auto_visible_marked: auto ? Number(auto.n) : null,
    }
  }

  return c.json({ success: true, used_by_auto_visible: usedByAutoVisible, keys, history })
})
