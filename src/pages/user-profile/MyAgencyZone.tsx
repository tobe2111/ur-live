import { lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from 'react'
import { toast } from '@/hooks/useToast'
import { runAfterLoad } from '@/lib/after-load'
import { announceAgencyPresence, hasAgencyLogin } from '@/lib/agency-presence'
import { agencyAutoConnectBlocked } from '@/lib/agency-presence'
import { useAgencyPresence } from './useAgencyPresence'

export { hasAgencyLogin }

/**
 * 🏢 마이 안 '에이전시' 구역의 문 — 2026-10-26 대표 확정 **안 A**(*"안 A · 구역"*).
 *
 * 이 브라우저에 에이전시 로그인(`agency_console_token`)이 있을 때만 구역을 받는다(lazy) —
 * 에이전시가 아닌 손님 대다수는 그 코드를 한 바이트도 안 받는다.
 * 로그인이 끊기거나 에이전시에서 로그아웃하면 구역만 접는다(손님 마이는 그대로).
 *
 * 🟡 카카오로 만든 에이전시(2026-10-26 대표 *"카카오 로그인으로 해도 되고"*) — 에이전시 로그인이 없으면
 *   이 카카오 계정과 이어진 에이전시가 있는지 **한 탭에 한 번** 묻는다(첫 화면을 다 그린 뒤). 있으면 그 자리에서
 *   로그인해 구역을 연다 — 카카오로 들어온 사람이 에이전시 로그인을 따로 할 일이 없다.
 */
/** 🏃 마이 첫 렌더에서 미리 부르는 같은 함수(`warmAgencyZone`) — import() 는 한 번만 받는다. */
export const loadAgencySection = () => import('@/pages/agency-console/AgencySection')
const AgencySection = lazy(loadAgencySection)

/** ⚠️ 짝: `pages/agency-console/agency-kakao-client.ts` `KAKAO_AGENCY_PROBE_KEY` — 시험이 대조한다. */
const KAKAO_PROBE_KEY_MIRROR = 'ur_agency_kakao_probe'

function probedThisTab(uid: string): boolean {
  try { return sessionStorage.getItem(KAKAO_PROBE_KEY_MIRROR) === uid } catch { return true }
}

/**
 * @param inHead 폰 '에이전시' 탭 — 이름은 머리에 있고, 구역은 토스 참고 안(판)으로 그린다(2026-11-03).
 * @param ownSellerIds 이 사람이 운영자로 맡은 매장(위 '내 가게' 판). 있으면 **합친 구역**으로 그린다
 *   (2026-11-02 통합 시안 v2) — 제목은 판 위의 `AgencyMergedTitle` 이 이미 세웠으므로 여기서는 '에이전시'
 *   묶음 라벨과 할 일 줄만, 그리고 그 매장들은 다시 그리지 않는다.
 */
export default function MyAgencyZone({ ownSellerIds, inHead = false, mineSlot }: { ownSellerIds?: number[]; inHead?: boolean; mineSlot?: ReactNode } = {}) {
  const presence = useAgencyPresence()
  const [on, setOnState] = useState(hasAgencyLogin)
  /**
   * 🐢 2026-11-03 대표 *"마이페이지도 확인해주고"* — 화면이 뜬 **뒤** 카카오 자동 연결(아래 probe)이 성공하면 이 구역이
   *   흐름 한가운데 끼어들어 아래를 밀었고(#2090), 폰 탭(#2128 '에이전시 기본')까지 붙자 보던 '나' 화면이 통째로 사라졌다.
   *   실사용 CLS 원인 기록: `div.ur-content-medium.lg:px-4 | y657→0 h70→0 | t1376`(설정 줄이 1.4초에 사라짐).
   *   ⇒ 이번 화면에선 **아무것도 바꾸지 않는다** — 연결은 저장되므로 다음에 마이를 열면 처음부터 탭·구역이 있다.
   *   사람이 직접 하는 일(로그아웃·세션 만료)은 그대로 즉시 반영된다.
   */
  const [lateConnected, setLateConnected] = useState(false)
  const setOn = useCallback((v: boolean) => { setOnState(v); announceAgencyPresence() }, [])
  useEffect(() => { setOnState(presence.on) }, [presence.on])
  const onSessionEnd = useCallback((why: 'expired' | 'logout') => {
    if (why === 'expired') toast.error('에이전시 로그인이 끝났어요. 에이전시 화면은 다시 로그인하면 보여요.')
    setOn(false)
  }, [setOn])

  useEffect(() => {
    if (on) return
    let uid = ''
    try { uid = localStorage.getItem('user_id') || '' } catch { /* 막힘 */ }
    if (!uid || probedThisTab(uid)) return
    // 🚪 직접 로그아웃한 사람은 자동으로 다시 잇지 않는다(2026-11-03 — `agency-presence.ts` AGENCY_OPTOUT_KEY).
    if (agencyAutoConnectBlocked(uid)) return
    return runAfterLoad(() => {
      try { sessionStorage.setItem(KAKAO_PROBE_KEY_MIRROR, uid) } catch { /* 막힘 */ }
      void import('@/pages/agency-console/agency-kakao-client')
        .then((m) => m.connectKakaoAgency())
        .then((ok) => { if (ok) { setLateConnected(true); setOn(true) } })
        .catch(() => { /* 없으면 그만 */ })
    })
  }, [on, setOn])

  // 🏪 구역을 접어도 내 가게 판(폰 '에이전시' 탭이 맡긴 것)은 남는다.
  if (!on || lateConnected) return mineSlot ? <div className="mx-3 mt-3">{mineSlot}</div> : null
  const merged = !!ownSellerIds && ownSellerIds.length > 0
  return (
    <Suspense fallback={mineSlot ? <div className="mx-3 mt-3">{mineSlot}</div> : null}>
      {/* 🗂️ 2026-11-03 — 폰 '에이전시' 탭(`inHead`)이면 에이전시 이름은 맨 위 머리가 갖는다 → 여기는 '에이전시 운영' 제목만. */}
      {/* 🧾 2026-11-03 폰 '에이전시' 탭(`inHead`)은 토스 참고 안 — 판(카드)이 스스로 묶으니 구역 제목을 세우지 않는다. */}
      {!inHead && merged && <p className="px-4 mt-8 mb-1 text-[12px] font-medium text-gray-500 dark:text-gray-400">에이전시</p>}
      <AgencySection stacked headless={merged || inHead} toss={inHead} ownSellerIds={merged ? ownSellerIds : undefined} onSessionEnd={onSessionEnd} mineSlot={mineSlot} />
    </Suspense>
  )
}
