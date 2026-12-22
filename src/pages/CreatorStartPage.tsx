import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import api from '@/lib/api'
import SEO from '@/components/SEO'

/**
 * 🔗 2026-07-27 소개 시작 페이지 (`/creators/start?ic=CODE`) — 신청 ↔ 가입을 잇는 다리.
 *
 *   온보딩 메일·신청완료 화면·어드민 모집 안내가 전부 이 URL 로 보낸다. 여기서 초대 코드를
 *   내 계정에 연결(`POST /api/creator-claim`)해야 "신청한 사람이 실제로 가입했는가 / 첫 판매를 했는가"가
 *   측정된다(그 전엔 맨 /login 링크라 추적이 끊겼다).
 *
 *   ⚠️ 코드는 **localStorage 에 먼저 저장**한 뒤 로그인으로 보낸다 — returnUrl 의 query 는
 *   safeInternalPath 화이트리스트(ref/aff/invite)에 없어 왕복 중 제거되기 때문(카카오 경로는 잠금 파일이라
 *   화이트리스트를 늘리지 않고 자체 보관으로 해결).
 *   로그인 여부는 클라가 추측하지 않고 **서버 응답(401 need_login)** 으로 판단한다.
 *   라이트 고정 standalone → 루트 div 에 force-light-theme.
 */
const LS_KEY = 'ur_creator_ic'
const CODE_RE = /^[A-Z0-9]{8,32}$/

type Phase = 'checking' | 'need_login' | 'done' | 'error'

export default function CreatorStartPage() {
  const [sp] = useSearchParams()
  const [phase, setPhase] = useState<Phase>('checking')
  const [msg, setMsg] = useState('')
  const fired = useRef(false) // 1회만 — 재렌더/StrictMode 이중실행이 rate-limit 을 갉아먹지 않게

  useEffect(() => {
    if (fired.current) return
    fired.current = true
    const raw = (sp.get('ic') || '').trim().toUpperCase()
    if (CODE_RE.test(raw)) { try { localStorage.setItem(LS_KEY, raw) } catch { /* 사파리 프라이빗 등 — 쿼리값으로 진행 */ } }
    const code = CODE_RE.test(raw) ? raw : (() => { try { return localStorage.getItem(LS_KEY) || '' } catch { return '' } })()
    if (!CODE_RE.test(code)) { setPhase('error'); setMsg('초대 링크가 올바르지 않습니다. 메일에 있는 링크를 다시 눌러주세요.'); return }
    let alive = true
    api.post('/api/creator-claim', { code })
      .then(r => {
        if (!alive) return
        if (r.data?.success) { try { localStorage.removeItem(LS_KEY) } catch { /* noop */ }; setPhase('done') }
        else { setPhase('error'); setMsg(r.data?.error || '연결에 실패했습니다.') }
      })
      .catch((e: unknown) => {
        if (!alive) return
        const ax = e as { response?: { status?: number; data?: { error?: string; need_login?: boolean } } }
        if (ax.response?.status === 401 || ax.response?.data?.need_login) { setPhase('need_login'); return }
        // 409(다른 계정에 연결됨) 등 — 코드는 지우지 않는다(올바른 계정으로 다시 시도 가능).
        setPhase('error'); setMsg(ax.response?.data?.error || '연결에 실패했습니다. 잠시 후 다시 시도해주세요.')
      })
    return () => { alive = false }
  }, [sp])

  const btn = 'inline-block rounded-lg px-5 py-3 text-[15px] font-medium'

  return (
    <div className="force-light-theme min-h-[100dvh] bg-gray-50 py-14 px-4">
      <SEO title="소개 시작하기 - 유어딜" description="유어딜 소개 파트너로 시작합니다. 카카오 로그인만 하면 내 유어샵이 바로 준비돼요." url="/creators/start" />
      <div className="mx-auto max-w-md rounded-xl p-8 text-center">
        {phase === 'checking' && (
          <>
            <div className="text-[15px] font-medium text-gray-900">확인 중입니다…</div>
          </>
        )}

        {phase === 'need_login' && (
          <>
            <h1 className="text-[16px] font-semibold text-gray-900">소개 시작하기</h1>
            <p className="mt-2 text-[15px] text-gray-600">로그인하면 내 유어샵이 만들어지고 신청 내역과 이어져요.</p>
            {/* 코드는 이미 localStorage 에 있으므로 returnUrl 은 경로만으로 충분(돌아오면 자동 연결). */}
            <a href="/login?returnUrl=%2Fcreators%2Fstart" className={`${btn} mt-5 bg-[#FEE500] text-[#3C1E1E]`}>카카오로 시작하기</a>
          </>
        )}

        {phase === 'done' && (
          <>
            <h1 className="text-[16px] font-semibold text-gray-900">시작 준비가 끝났습니다</h1>
            <p className="mt-2 text-[15px] text-gray-600">소개하고 싶은 매장에 소개비를 요청하세요. 사장님이 정해 주면 내 링크로 팔 때마다 받아요.</p>
            <div className="mt-5 flex flex-col gap-2">
              <a href="/influencer/discover" className={`${btn} bg-brand text-white`}>소개할 매장 찾기</a>
              <a href="/u/me" className={`${btn} bg-gray-100 text-gray-900`}>내 유어샵 보기</a>
            </div>
          </>
        )}

        {phase === 'error' && (
          <>
            <h1 className="text-[16px] font-semibold text-gray-900">연결하지 못했습니다</h1>
            <p className="mt-2 text-[15px] text-gray-600">{msg}</p>
            <div className="mt-5 flex flex-col gap-2">
              <a href="/influencer" className={`${btn} bg-brand text-white`}>제휴 안내 보기</a>
              <a href="/creators/apply" className={`${btn} bg-gray-100 text-gray-900`}>제휴 신청하기</a>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
