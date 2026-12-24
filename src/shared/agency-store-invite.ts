/**
 * 🔗 에이전시 매장 영입 링크 — 문구 단일 소스 (2026-10-31 대표)
 *   대표: *"매장 영입 링크 만들기 이렇게 버튼 필요하지 않을까? 카카오톡으로 보면 예쁘게 보이게끔 하거나.
 *   매장이 있어도 계속 초대가 필요해"* · *"그 링크로 들어와서 가입하면 바로 에이전시와 매장이 연동되게 하면 되잖아."*
 *
 * 같은 링크가 두 길로 카톡에 들어간다 — 둘 다 이 파일의 문구를 쓴다(두 벌이면 카드가 길마다 다르게 말한다).
 *   ① [카카오톡으로 보내기] — SDK 가 우리가 정한 카드를 보낸다(에이전시 이름이 들어간다).
 *   ② 주소를 복사해 붙여 넣기 — 카톡 스크래퍼가 서버 메타로 카드를 만든다. 워커는 **조회를 하지 않으므로**
 *      에이전시 이름 없이 같은 뜻을 말한다. 종전엔 이 길이 **유어딜 홈 카드**(`index, follow`)였다.
 *
 * 링크 모양(`/store/agency/<64자리 16진수>`)은 서버 `storeInviteUrl` 이 만든다.
 */
export const AGENCY_INVITE_PATH_PREFIX = '/store/agency/'

/** 가입 흐름에서 초대 토큰을 실어 나르는 쿼리 이름 — 초대 화면과 매장 등록 화면이 같은 이름을 쓴다. */
export const AGENCY_INVITE_QUERY = 'agency_invite'

const TOKEN_RE = /^[0-9a-f]{64}$/

/**
 * 🏷️ 문장 속 에이전시 이름(2026-12-25) — 이름이 이미 '에이전시' 로 끝나면 덧붙이지 않는다.
 *   종전엔 열 몇 곳이 `${name} 에이전시` 를 손으로 적어 *"부산로컬 에이전시 에이전시가 …"* 라고 말했다.
 *   늘 '에이전시' 로 끝나므로 뒤 조사는 '가 · 를 · 에' 하나로 맞다.
 */
export function agencyLabel(name?: string | null): string {
  const n = (name || '').trim()
  if (!n) return '에이전시'
  return n.endsWith('에이전시') ? n : `${n} 에이전시`
}

/** 맡긴 매장에서 누가 무엇을 하나 — 에이전시 화면과 사장님 초대 화면이 같은 목록을 말한다(서버가 여는 범위 = `agency-product-scope`). */
export const AGENCY_DOES = ['이용권 등록', '판매 내역 보기', '소개비 정하기'] as const
export const OWNER_DOES = ['손님 QR 찍기', '주문과 환불', '정산 계좌'] as const

/** 초대 토큰 모양인가 — 서버(`store-agency-invite.routes`)와 같은 규칙. 쿼리로 들어온 값을 그대로 믿지 않는다. */
export function isAgencyInviteToken(v: unknown): v is string {
  return typeof v === 'string' && TOKEN_RE.test(v)
}

/**
 * 💰 사장님이 낼 비용 한 줄(2026-11-11 대표 확정 — 총 마케팅 비용 상한). 카드·초대 화면·등록 띠가 같은 문장을 쓴다.
 *   수수료만 → "에이전시 수수료 판매액의 3%. " · 소개비까지 → "에이전시 수수료 판매액의 3% · 인플루언서 소개비 최대 12%. "
 *   둘 다 0 이면 빈 문자열(종전 문장 그대로).
 */
export function agencyCostLine(feePct?: number | null, budgetPct?: number | null): string {
  const fee = Number(feePct)
  const budget = Number(budgetPct)
  const f = Number.isFinite(fee) && fee > 0 ? fee : 0
  const b = Number.isFinite(budget) && budget > 0 ? budget : 0
  const parts: string[] = []
  if (f > 0) parts.push(`에이전시 수수료 판매액의 ${f}%`)
  // 🧭 2026-12-25 — 에이전시가 고르는 숫자가 '소개비' 로 바뀌었다 → 사장님도 **같은 숫자**를 본다(합친 값을 다시 빼 보게 하지 않는다).
  //   저장·동의되는 값은 그대로 합계(b)다. 합계가 수수료 이하면 소개비 몫이 없으므로 말하지 않는다.
  const intro = Math.round((b - f) * 10) / 10
  if (b > 0 && intro > 0) parts.push(`인플루언서 소개비 최대 ${intro}%`)
  return parts.length ? `${parts.join(' · ')}. ` : ''
}

/**
 * 🧮 사장님이 판매액에서 내는 돈 한눈에(2026-12-13 대표 *"헷갈려하는 문제도 해결해줘"*).
 *   에이전시가 영입 링크 화면에서 "상한 = 인플루언서 몫인가?" · "유어딜 수수료는 따로인가?" 를 물었다.
 *   화면이 두 칸(우리 수수료 · 상한)만 보여 줘서 **유어딜 수수료가 아예 안 보였고**, 상한이 수수료를 포함하는지도 안 보였다.
 *   ⇒ 세 줄(유어딜 · 우리 · 인플루언서 최대)과 합계를 같은 화면에 그린다. 계산은 이 함수 하나.
 *
 * - `urdealPct` = 그 에이전시가 맡은 매장의 유어딜 수수료(서버가 준다 — 보통 중개 5%, 운영사 에이전시는 직접 10%).
 * - 상한이 수수료 이하이거나 미정이면 인플루언서 몫은 0 이고 `hasBudget=false`(소개비마다 사장님 승인).
 * - 소수 한 자리로 반올림(입력이 0.5 단위다 — 5.1+2.2 같은 부동소수 잔여물을 화면에 내지 않는다).
 */
export function agencyCostBreakdown(urdealPct: number, feePct: number, budgetPct: number): {
  urdeal: number; fee: number; influencerMax: number; hasBudget: boolean; totalMax: number
} {
  const n = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0)
  const r1 = (v: number) => Math.round(v * 10) / 10
  const u = n(urdealPct), f = n(feePct), b = n(budgetPct)
  const hasBudget = b > 0 && b >= f
  const influencerMax = hasBudget ? r1(b - f) : 0
  return { urdeal: r1(u), fee: r1(f), influencerMax, hasBudget, totalMax: r1(u + f + influencerMax) }
}

/**
 * 사장님이 받는 카드의 글. `agencyName` 이 없으면(스크래퍼 길) 이름 없이 같은 말을 한다.
 * 🧾 2026-11-11 대표 *"매장 초대하는 링크에 에이전시 수수료 표기도 해야겠는데? 에이전시 몫이라고 표현하지 말고"* —
 *   에이전시가 정해 둔 수수료가 있으면 카드 첫머리에 적는다(맡기기 전에 사장님이 알아야 하는 숫자다). 0 이면 안 적는다.
 */
export function agencyInviteCardCopy(agencyName?: string | null, feePct?: number | null, budgetPct?: number | null): { title: string; description: string; button: string } {
  const feeText = agencyCostLine(feePct, budgetPct)
  return {
    title: `${agencyLabel(agencyName)}가 매장 운영을 맡겠다고 해요`,
    description: `${feeText}링크를 열어 [맡기기] 한 번이면 이용권 등록과 판매를 대신 해 드려요. 아직 유어딜에 없는 매장도 등록하면 바로 연결돼요.`,
    button: '매장 맡기기',
  }
}

/**
 * 워커 동적 표면 메타(`registerDynamicSurfaceSeo`) — 초대 링크 주소에만 답한다.
 * 🔴 `noindex` 필수 — 토큰이 든 주소는 그 에이전시만의 열쇠다. 검색에 뜨면 안 된다(종전 `index, follow`).
 */
export function agencyInviteSurfaceSeo(path: string): { title: string; description: string; path: string; noindex: true } | null {
  if (!path.startsWith(AGENCY_INVITE_PATH_PREFIX)) return null
  if (!isAgencyInviteToken(path.slice(AGENCY_INVITE_PATH_PREFIX.length))) return null
  const c = agencyInviteCardCopy(null)
  return { title: c.title, description: c.description, path, noindex: true }
}
