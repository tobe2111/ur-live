/**
 * 🧳 로그인할 때 이 기기에 **남기는 것** (2026-12-25)
 *
 * 카카오 로그인 착지(`auth-callback-bootstrap`)는 앞사람 정보가 새지 않게 저장소를 비우고 목록에 있는 것만 남긴다(2026-05-01).
 * 그 뒤로 생긴 값들이 목록에 안 올라와 로그인하는 순간 조용히 사라졌다. 실측(라이브, 14개 값을 넣고 착지): 14개 전부 지워짐.
 *   - 소개 링크: `affiliate_ref` 는 남는데 들어온 시각(`_at`)이 지워져 24시간 규칙이 '7일 전 링크' 로 읽고 버렸다 → 새로 가입한 손님의 소개비가 안 잡힌다.
 *   - 담기·생활 요청서·소개 시작 코드: "로그인하면 이어진다" 고 만들어 놓고 한 번도 이어지지 않았다.
 * ⇒ 로그인 너머로 살아야 하는 값을 새로 만들면 **여기에 적는다**. 시험이 실제 착지 함수를 돌려 확인한다.
 */

/** 기기 설정과 "어떻게 들어왔나". 누가 로그인하든 남긴다(개인정보 아님). */
const DEVICE = new Set([
  'feature_flags', 'ur_theme_mode_v1',
  'affiliate_ref', 'affiliate_ref_expires', 'affiliate_ref_at', // 소개 링크 셋은 한 벌이다. 하나라도 빠지면 만료로 읽힌다
  'ur_touch_v1', 'ur_acq_src_v1', 'ur_anon_id_v1', 'ur_inflow_sent_v1', 'ur_inflow_bound_v1', 'ur_fid', 'ur_creator_ic',
])
const DEVICE_PREFIX = ['ur_pwa_', 'ur_kakao_external_', 'i18n']

/** 로그인 전에 하던 일. 로그인 안 한 사람(또는 같은 사람)이 이어 갈 때만 남기고, 다른 계정으로 바뀌면 지운다. */
const MINE = new Set([
  'ur_after_login', 'ur_store_new_draft_v1', 'gb_recently_viewed_v1', 'recent_searches_v1',
  'ur_last_loc_v1', 'ur_home_pick_v1', 'ur_home_region_v1', 'ur_home_region',
])
const MINE_PREFIX = ['ur_life_draft_v1:']

export function keepsOnLogin(key: string, samePerson: boolean): boolean {
  if (DEVICE.has(key) || DEVICE_PREFIX.some((p) => key.startsWith(p))) return true
  return samePerson && (MINE.has(key) || MINE_PREFIX.some((p) => key.startsWith(p)))
}

/** 이 탭에서만 사는 값 중 로그인을 건너야 하는 것: 매장 영입인 · 매장 공유 링크 · 생활 업체 가입 미리 채움 · 온 가게 · 방문 1회 셈. */
export const SESSION_KEEP = ['ur_store_ref_v1', 'ur_tracking_seller_v1', 'ur_life_pro_join', 'ur_mall_origin', 'ur_funnel_opened']

/** 로그아웃할 때 지울 '하던 일'. 같은 폰의 다음 사람에게 앞사람 요청서(주소)가 보이지 않게. */
export function draftKeys(keys: string[]): string[] {
  return keys.filter((k) => k === 'ur_after_login' || k === 'ur_store_new_draft_v1' || MINE_PREFIX.some((p) => k.startsWith(p)))
}
