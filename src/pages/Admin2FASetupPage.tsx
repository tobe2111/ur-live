/**
 * 🛡️ 2026-05-15: 어드민 2FA TOTP 설정 페이지.
 *
 * Seller2FASetupPage 와 동일 로직, AdminLayout 사용 + admin_token.
 */

import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Shield, ShieldCheck, ShieldAlert, KeyRound, Copy, Loader2 } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import api from '@/lib/api'
import { toast } from '@/hooks/useToast'
import AdminLayout from '@/components/AdminLayout'
import { DashboardPageHeader } from '@/components/dashboard'
import { confirmDialog } from '@/components/ui/confirm-dialog'
import { copyText } from '@/lib/copy-text'

export default function Admin2FASetupPage() {
  const navigate = useNavigate()
  const headers = { Authorization: `Bearer ${localStorage.getItem('admin_token') || ''}` }

  const [enabled, setEnabled] = useState(false)
  const [setupData, setSetupData] = useState<{ secret: string; otpauth_url: string } | null>(null)
  const [code, setCode] = useState('')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!localStorage.getItem('admin_token')) { navigate('/admin/login'); return }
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
      else toast.error(res.data?.error || 'setup 실패')
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string } } }
      toast.error(e?.response?.data?.error || 'setup 실패')
    } finally { setSubmitting(false) }
  }

  async function verifyCode() {
    if (!/^\d{6}$/.test(code)) { toast.error('6자리 숫자 코드'); return }
    setSubmitting(true)
    try {
      const res = await api.post('/api/2fa/verify', { code }, { headers })
      if (res.data?.success) {
        toast.success('2FA 활성화 완료! 다음 로그인부터 인증앱 6자리 코드가 필요합니다.')
        setEnabled(true); setSetupData(null); setCode('')
        // 🆕 강제 등록 게이트 해제 + 등록 직후 대시보드로.
        if (localStorage.getItem('admin_must_enroll_2fa')) {
          localStorage.removeItem('admin_must_enroll_2fa')
          setTimeout(() => navigate('/admin', { replace: true }), 800)
        }
      } else toast.error(res.data?.error || '코드 불일치')
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string } } }
      toast.error(e?.response?.data?.error || '검증 실패')
    } finally { setSubmitting(false) }
  }

  async function disable2fa() {
    if (!/^\d{6}$/.test(code)) { toast.error('6자리 숫자 코드'); return }
    if (!(await confirmDialog({ message: '어드민 2FA 를 비활성화하시겠습니까? 환불/분쟁 처리 보안이 약해집니다.', danger: true }))) return
    setSubmitting(true)
    try {
      const res = await api.post('/api/2fa/disable', { code }, { headers })
      if (res.data?.success) {
        toast.success('2FA 비활성화 완료')
        setEnabled(false); setCode('')
      } else toast.error(res.data?.error || '비활성화 실패')
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string } } }
      toast.error(e?.response?.data?.error || '비활성화 실패')
    } finally { setSubmitting(false) }
  }

  if (loading) {
    return <AdminLayout title="2FA"><div className="flex items-center justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-brand-text" /></div></AdminLayout>
  }

  return (
    <AdminLayout title="2단계 인증 (어드민)">
      <div className="mx-auto max-w-2xl space-y-5 p-4 sm:p-6 lg:p-8">
        <DashboardPageHeader
          title="2단계 인증 (어드민)"
          subtitle="지금은 꺼져 있어요. 등록해도 로그인과 송금 때 묻지 않습니다."
          icon={<Shield className="h-5 w-5" />}
        />

        {/* 🔕 2026-11-25: 2단계 인증은 2026-07-19 대표 결정으로 서버에서 꺼져 있다(`require-2fa.ts` TWO_FA_DISABLED · 로그인 게이트).
            이 화면은 "환불/분쟁 보호" 라고 말해 켜면 지켜지는 것처럼 읽혔다. 꺼져 있다는 사실을 먼저 말한다. */}
        <p className="rounded-xl bg-gray-50 px-4 py-3 text-[13px] leading-relaxed text-gray-700" data-testid="twofa-off-notice">
          2단계 인증은 지금 서버에서 꺼져 있습니다. 여기서 인증 앱을 등록해 두어도 로그인, 환불, 송금, 장부 수정 때 인증 번호를 묻지 않습니다.
          다시 켜는 것은 대표 결정 사항입니다. 켜지기 전까지 계정 보호는 비밀번호와 PIN, 단일 세션이 맡습니다.
        </p>

        <div className={`rounded-[var(--dash-radius,16px)] p-5 border-2 flex items-center gap-4 ${enabled ? 'bg-white border-rule' : 'bg-white border-rule'}`}>
          {enabled ? <ShieldCheck className="w-10 h-10 text-tone-ok shrink-0" /> : <ShieldAlert className="w-10 h-10 text-tone-warn shrink-0" />}
          <div className="flex-1">
            <p className={`text-sm font-bold ${enabled ? 'text-tone-ok' : 'text-tone-warn'}`}>
              {enabled ? '2FA 활성화됨' : '2FA 비활성화 — 강력 권장'}
            </p>
            <p className="text-xs text-gray-600 mt-0.5">
              {enabled
                ? '환불/분쟁 처리 시 X-2FA-Code 헤더 자동 추가됩니다.'
                : '환불/분쟁 endpoint 가 비밀번호만으로 동작 — 보안 '}
            </p>
          </div>
        </div>

        {!enabled && !setupData && (
          <div className="bg-white rounded-[var(--dash-radius,16px)] p-6 border border-gray-200 text-center">
            <KeyRound className="w-12 h-12 text-brand-text mx-auto mb-3" />
            <h3 className="text-base font-bold mb-2">어드민 2FA 설정</h3>
            <p className="text-sm text-gray-600 mb-4">Google Authenticator / 1Password / Authy</p>
            <button onClick={startSetup} disabled={submitting} className="ur-btn ur-btn-lg ur-btn-primary disabled:opacity-50 inline-flex items-center gap-2">
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Shield className="w-4 h-4" />}
              설정 시작
            </button>
          </div>
        )}

        {!enabled && setupData && (
          <div className="bg-white rounded-[var(--dash-radius,16px)] p-6 border border-gray-200 space-y-5">
            <div>
              <h3 className="text-base font-bold mb-2">1. QR 코드 스캔</h3>
              <div className="flex justify-center bg-white p-4 rounded-xl border border-gray-100">
                <QRCodeSVG value={setupData.otpauth_url} size={200} />
              </div>
            </div>
            <div>
              <p className="text-xs text-gray-500 mb-2">또는 코드 직접 입력:</p>
              <div className="flex items-center gap-2 bg-gray-50 rounded-lg p-3">
                <code className="flex-1 text-sm font-mono break-all">{setupData.secret}</code>
                <button onClick={() => { copyText(setupData.secret).then(() => toast.success('복사됨'), () => toast.error('복사하지 못했어요')) }} className="p-2 hover:bg-gray-200 rounded-lg" aria-label="복사">
                  <Copy className="w-4 h-4 text-gray-600" />
                </button>
              </div>
            </div>
            <div>
              <h3 className="text-base font-bold mb-2">2. 6자리 코드 입력</h3>
              <input
                type="text" inputMode="numeric" maxLength={6}
                value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl text-2xl font-mono text-center focus:border-brand focus:outline-none tracking-widest"
                autoComplete="one-time-code"
              />
              <button onClick={verifyCode} disabled={submitting || code.length !== 6} className="ur-btn ur-btn-lg ur-btn-primary w-full mt-3 disabled:opacity-50 inline-flex items-center justify-center gap-2">
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />} 활성화
              </button>
            </div>
          </div>
        )}

        {enabled && (
          <div className="bg-white rounded-[var(--dash-radius,16px)] p-6 border border-gray-200 space-y-3">
            <h3 className="text-base font-bold">2FA 비활성화</h3>
            <p className="text-xs text-gray-500">현재 인증 앱의 6자리 코드 입력</p>
            <input
              type="text" inputMode="numeric" maxLength={6}
              value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="000000"
              className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl text-xl font-mono text-center focus:border-brand focus:outline-none tracking-widest"
              autoComplete="one-time-code"
            />
            <button onClick={disable2fa} disabled={submitting || code.length !== 6} className="ur-btn ur-btn-lg ur-btn-danger w-full disabled:opacity-50">
              {submitting ? '처리 중…' : '비활성화'}
            </button>
          </div>
        )}
      </div>
    </AdminLayout>
  )
}
