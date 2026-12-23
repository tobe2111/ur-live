/**
 * 🛡️ 2026-05-15: 셀러 2FA TOTP 설정 페이지.
 *
 * Flow:
 *   1. setup 호출 → secret + otpauth:// URL
 *   2. QR 코드 표시 (qrcode.react)
 *   3. 6자리 코드 입력 → verify → 활성화
 *   4. 활성화 후 disable 버튼 표시 (코드 입력 후 비활성화)
 */

import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Shield, ShieldCheck, ShieldAlert, KeyRound, Copy, Loader2 } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import api from '@/lib/api'
import { toast } from '@/hooks/useToast'
import { getSellerToken, isSellerAuthenticated, redirectToLogin } from '@/lib/seller-auth'
import SellerLayout from '@/components/SellerLayout'
import BrandLoader from '@/components/brand/BrandLoader'
import { DashboardPageHeader } from '@/components/dashboard'
import { confirmDialog } from '@/components/ui/confirm-dialog'
import { copyText } from '@/lib/copy-text'

export default function Seller2FASetupPage() {
  const navigate = useNavigate()
  const headers = { Authorization: `Bearer ${getSellerToken()}` }

  const [enabled, setEnabled] = useState(false)
  const [setupData, setSetupData] = useState<{ secret: string; otpauth_url: string } | null>(null)
  const [code, setCode] = useState('')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!isSellerAuthenticated()) { redirectToLogin(navigate); return }
    api.get('/api/2fa/status', { headers })
      .then(r => { if (r.data?.success) setEnabled(!!r.data.data?.enabled) })
      .catch(() => { /* silent */ })
      .finally(() => setLoading(false))
  }, [])

  async function startSetup() {
    setSubmitting(true)
    try {
      const res = await api.post('/api/2fa/setup', {}, { headers })
      if (res.data?.success) setSetupData(res.data.data)
      else toast.error(res.data?.error || '시작하지 못했어요')
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string } } }
      toast.error(e?.response?.data?.error || '시작하지 못했어요')
    } finally { setSubmitting(false) }
  }

  async function verifyCode() {
    if (!/^\d{6}$/.test(code)) { toast.error('여섯 자리 숫자를 넣어 주세요'); return }
    setSubmitting(true)
    try {
      const res = await api.post('/api/2fa/verify', { code }, { headers })
      if (res.data?.success) {
        toast.success('2단계 인증을 켰어요')
        setEnabled(true)
        setSetupData(null)
        setCode('')
      } else toast.error(res.data?.error || '숫자가 맞지 않아요')
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string } } }
      toast.error(e?.response?.data?.error || '숫자가 맞지 않아요')
    } finally { setSubmitting(false) }
  }

  async function disable2fa() {
    if (!/^\d{6}$/.test(code)) { toast.error('여섯 자리 숫자를 넣어 주세요'); return }
    if (!(await confirmDialog({ message: '2단계 인증을 끌까요? 비밀번호만으로 로그인돼요.', danger: true }))) return
    setSubmitting(true)
    try {
      const res = await api.post('/api/2fa/disable', { code }, { headers })
      if (res.data?.success) {
        toast.success('2단계 인증을 껐어요')
        setEnabled(false)
        setCode('')
      } else toast.error(res.data?.error || '끄지 못했어요')
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string } } }
      toast.error(e?.response?.data?.error || '끄지 못했어요')
    } finally { setSubmitting(false) }
  }

  if (loading) {
    return <SellerLayout title="2단계 인증"><BrandLoader /></SellerLayout>
  }

  return (
    <SellerLayout title="2단계 인증">
      <div className="mx-auto max-w-5xl space-y-5">
        <DashboardPageHeader
          title="2단계 인증"
          subtitle="로그인할 때 휴대폰 인증 앱의 숫자를 한 번 더 넣어요"
          icon={<Shield className="h-5 w-5" />}
        />

        {/* 현재 상태 */}
        <div className={`rounded-[var(--dash-radius,16px)] p-5 border-2 flex items-center gap-4 ${enabled ? 'bg-white border-rule' : 'bg-white border-rule'}`}>
          {enabled ? (
            <ShieldCheck className="w-10 h-10 text-tone-ok shrink-0" />
          ) : (
            <ShieldAlert className="w-10 h-10 text-gray-400 shrink-0" />
          )}
          <div className="flex-1">
            <p className={`text-sm font-bold ${enabled ? 'text-tone-ok' : 'text-gray-900'}`}>
              {enabled ? '켜져 있어요' : '꺼져 있어요'}
            </p>
            <p className="text-xs text-gray-600 mt-0.5">
              {enabled
                ? '로그인할 때 인증 앱의 여섯 자리 숫자가 필요해요'
                : '지금은 비밀번호만으로 로그인돼요'}
            </p>
          </div>
        </div>

        {/* setup flow (비활성화 상태) */}
        {!enabled && !setupData && (
          <div className="bg-white rounded-[var(--dash-radius,16px)] p-6 border border-gray-200 text-center">
            <KeyRound className="w-12 h-12 text-brand-text mx-auto mb-3" />
            <h3 className="mb-2 text-[16px] font-semibold text-gray-900">인증 앱이 필요해요</h3>
            <p className="text-sm text-gray-600 mb-4">
              휴대폰에 Google Authenticator 같은<br />
              인증 앱을 먼저 깔아 주세요.
            </p>
            <button
              onClick={startSetup}
              disabled={submitting}
              className="ur-btn ur-btn-lg ur-btn-primary"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Shield className="w-4 h-4" />}
              켜기
            </button>
          </div>
        )}

        {/* QR 코드 + 검증 (setup 진행 중) */}
        {!enabled && setupData && (
          <div className="bg-white rounded-[var(--dash-radius,16px)] p-6 border border-gray-200 space-y-5">
            <div>
              <h3 className="text-base font-bold text-gray-900 mb-2">1. 인증 앱으로 찍기</h3>
              <p className="text-xs text-gray-500 mb-4">인증 앱을 열고 아래 그림을 찍어 주세요.</p>
              <div className="flex justify-center bg-white p-4 rounded-xl border border-gray-100">
                <QRCodeSVG value={setupData.otpauth_url} size={200} />
              </div>
            </div>

            <div>
              <p className="text-xs text-gray-500 mb-2">찍을 수 없으면 이 글자를 앱에 넣어 주세요</p>
              <div className="flex items-center gap-2 bg-gray-50 rounded-lg p-3">
                <code className="flex-1 text-sm font-mono text-gray-900 break-all">{setupData.secret}</code>
                <button
                  onClick={() => { copyText(setupData.secret).then(() => toast.success('복사됨'), () => toast.error('복사하지 못했어요')) }}
                  className="p-2 hover:bg-gray-200 rounded-lg shrink-0"
                  aria-label="글자 복사"
                >
                  <Copy className="w-4 h-4 text-gray-600" />
                </button>
              </div>
            </div>

            <div>
              <h3 className="text-base font-bold text-gray-900 mb-2">2. 앱에 뜬 여섯 자리 숫자 넣기</h3>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                value={code}
                onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl text-2xl font-mono text-center text-gray-900 focus:border-brand focus:outline-none tracking-widest"
                autoComplete="one-time-code"
              />
              <button
                onClick={verifyCode}
                disabled={submitting || code.length !== 6}
                className="ur-btn ur-btn-lg ur-btn-primary w-full mt-3"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                켜기
              </button>
            </div>
          </div>
        )}

        {/* 활성화 상태 — 비활성화 옵션 */}
        {enabled && (
          <div className="bg-white rounded-[var(--dash-radius,16px)] p-6 border border-gray-200 space-y-3">
            <h3 className="text-[16px] font-semibold text-gray-900">끄기</h3>
            <p className="text-xs text-gray-500">
              인증 앱에 뜬 여섯 자리 숫자를 넣어 주세요.
            </p>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={code}
              onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="000000"
              className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl text-xl font-mono text-center text-gray-900 focus:border-brand focus:outline-none tracking-widest"
              autoComplete="one-time-code"
            />
            <button
              onClick={disable2fa}
              disabled={submitting || code.length !== 6}
              className="ur-btn ur-btn-lg ur-btn-danger w-full"
            >
              {submitting ? '끄는 중' : '끄기'}
            </button>
          </div>
        )}
      </div>
    </SellerLayout>
  )
}
