/**
 * KakaoLinkButton — 이메일/비번으로 로그인한 셀러/에이전시가
 * 자신의 계정을 카카오에 연동하는 재사용 버튼.
 *
 * 동작:
 *  1. 현재 연동 상태 조회 (GET .../kakao-link-status)
 *  2. 미연동: "카카오 계정 연동하기" 버튼 → 지금 로그인한 카카오 세션으로 POST .../link-kakao (2026-11-25 — 팝업 없음)
 *  3. 카카오 로그인이 없으면 로그인하고 이 화면으로 돌아온다
 *  4. 성공 시 "연동됨" 상태로 전환 (user 정보 표시 + 해제 버튼)
 */

import { useEffect, useState, useCallback } from 'react'
import { useTranslation } from '@/lib/i18n-lite'
import api from '@/lib/api'
import { toast } from '@/hooks/useToast'
import { confirmDialog, promptDialog } from '@/components/ui/confirm-dialog'

interface Props {
  /** 🌇 2026-09-04 에이전시 일몰 — 'agency' 제거. 셀러 전용이다. */
  role: 'seller'
}

interface LinkStatus {
  linked: boolean
  user?: { id: number; name?: string; email?: string; profile_image?: string }
}

export function KakaoLinkButton({ role }: Props) {
  const { t } = useTranslation()
  const [status, setStatus] = useState<LinkStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [working, setWorking] = useState(false)
  const basePath = '/api/seller'

  const refresh = useCallback(async () => {
    try {
      const res = await api.get(`${basePath}/kakao-link-status`)
      if (res.data?.success) setStatus(res.data.data)
    } catch { /* silent */ }
    finally { setLoading(false) }
  }, [basePath])

  useEffect(() => { refresh() }, [refresh])

  async function startLink() {
    // 🔗 2026-11-25: 종전엔 팝업으로 카카오 로그인을 다시 시키고 `/auth/kakao/link/callback` 으로 돌아오게 했다.
    //   로그인 복귀 주소 검사가 `/auth/` 로 시작하는 주소를 전부 막아서 팝업은 홈에 떨어졌고, 이 버튼은 30초 뒤 조용히 포기했다.
    //   셀러 화면은 카카오 로그인으로 들어오므로 로그인은 이미 돼 있다. 그 세션으로 바로 연결한다(서버 `link-kakao` 의 세션 방식).
    setWorking(true)
    try {
      const res = await api.post(`${basePath}/link-kakao`, {})
      if (res.data?.success) {
        toast.success(t('auth.kakao.linked'))
        await refresh()
      } else {
        toast.error(res.data?.error || t('kakaoLink.linkFailed'))
      }
    } catch (e: unknown) {
      const err = e as { response?: { data?: { error?: string; code?: string } } }
      if (err.response?.data?.code === 'LOGIN_REQUIRED') {
        // 이 브라우저에 카카오 로그인이 없다 — 로그인하고 이 화면으로 돌아온다(돌아와서 한 번 더 누른다).
        window.location.href = `/auth/kakao/start?redirect=${encodeURIComponent(window.location.pathname)}`
        return
      }
      toast.error(err.response?.data?.error || t('kakaoLink.linkFailed'))
    } finally { setWorking(false) }
  }

  async function unlink() {
    if (!(await confirmDialog(t('kakaoLink.unlinkConfirm')))) return
    const pw = (await promptDialog({ message: t('kakaoLink.unlinkPasswordPrompt', { defaultValue: '본인 확인을 위해 비밀번호를 입력해주세요.\n(비밀번호가 없는 매장은 해제할 수 없어요)' }), prompt: {} }))
    if (!pw) return
    setWorking(true)
    try {
      const res = await api.post(`${basePath}/unlink-kakao`, { current_password: pw })
      if (res.data?.success) {
        toast.success(t('auth.kakao.unlinked'))
        await refresh()
      } else {
        toast.error(res.data?.error || t('auth.pin.verifyFailed'))
      }
    } catch (e: unknown) {
      const err = e as { response?: { data?: { error?: string; code?: string } } }
      if (err.response?.data?.code === 'PASSWORD_REQUIRED') {
        toast.error(t('auth.kakao.passwordRequired'))
      } else {
        toast.error(err.response?.data?.error || t('auth.pin.verifyFailed'))
      }
    } finally { setWorking(false) }
  }

  // 🧹 2026-12-24: 상자 안의 상자(제목·혜택·버튼·안내 두 줄)였다. 줄 하나로 — 연결됐는지, 누르면 무엇이 되는지만 보인다.
  const linked = !!status?.linked
  return (
    <div className="flex min-h-[64px] items-center gap-3 border-b border-rule">
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium text-ink">{t('kakaoLink.title')}</span>
        <span className="block truncate text-[13px] text-ink-soft">
          {loading ? t('kakaoLink.checkingStatus') : linked ? status?.user?.name || t('kakaoLink.linkedStatus') : t('kakaoLink.benefit')}
        </span>
      </span>
      {!loading && (
        <button type="button" onClick={linked ? unlink : startLink} disabled={working}
          className={`min-h-[44px] shrink-0 pl-3 text-[15px] font-medium disabled:opacity-40 ${linked ? 'text-ink-soft' : 'text-brand-text'}`}>
          {working ? t('kakaoLink.processing') : linked ? t('kakaoLink.unlinkBtn') : t('kakaoLink.connectCta')}
        </button>
      )}
    </div>
  )
}
