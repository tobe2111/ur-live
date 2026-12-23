/**
 * SellerPinPrompt — 민감 액션 수행 전 PIN 인증 모달.
 *
 * 사용법:
 *   const [pinPrompt, setPinPrompt] = useState(false)
 *   const handleSubmit = async () => {
 *     try { await api.post('/api/seller/settlements/request', ...) }
 *     catch (e) {
 *       if (e.response?.data?.code === 'PIN_REQUIRED') setPinPrompt(true)
 *       else if (e.response?.data?.code === 'PIN_NOT_SET') navigate('/seller/profile?setup_pin=1')
 *     }
 *   }
 *   ...
 *   {pinPrompt && <SellerPinPrompt onVerified={() => { setPinPrompt(false); handleSubmit() }} onCancel={() => setPinPrompt(false)} />}
 */

import { useEffect, useState } from 'react'
import { useTranslation } from '@/lib/i18n-lite'
import api from '@/lib/api'
import { toast } from '@/hooks/useToast'
import { swallow } from '@/shared/utils/swallow'
import { useEscapeKey } from '@/hooks/useEscapeKey'
import { Loader2, X, ShieldCheck } from 'lucide-react'
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) } // 움직임 CSS 를 이 부품이 불러올 때 한 번 꽂는다 — 공유 모듈로 빼면 묶음기가 화면마다 청크를 하나 더 만든다(2026-11-02 실측)
// 🎬 2026-11-03 19차 ① — 숫자를 칠 때마다 아래 여섯 칸이 하나씩 톡 채워지고, 틀리면 칸들이 함께 흔들린다(몇 자리 쳤는지 한눈에).
injectMotionCss('ur-m-pincells', `@keyframes ur-pin-pop { 0% { transform: scale(.4); } 70% { transform: scale(1.2); } 100% { transform: none; } }@keyframes ur-pin-shake { 20%, 60% { transform: translateX(-6px); } 40%, 80% { transform: translateX(6px); } }.ur-pin-dot { animation: ur-pin-pop .2s cubic-bezier(.3,1.5,.5,1); }.ur-pin-bad { animation: ur-pin-shake .4s; }@media (prefers-reduced-motion: reduce){.ur-pin-dot,.ur-pin-bad{animation:none!important}}`)

interface Props {
  onVerified: () => void
  onCancel: () => void
  role?: 'seller'  // 🌇 2026-09-04 에이전시 일몰 — 'agency' 제거
}

export function SellerPinPrompt({ onVerified, onCancel, role = 'seller' }: Props) {
  const { t } = useTranslation()
  const [pin, setPin] = useState('')
  const [loading, setLoading] = useState(false)
  const [badN, setBadN] = useState(0) // 🎬 19차 ① — 틀릴 때마다 +1(칸을 다시 흔든다)
  const basePath = '/api/seller'
  useEscapeKey(onCancel)

  async function submit() {
    if (!/^\d{4,6}$/.test(pin)) {
      toast.error(t('auth.pin.invalidFormat'))
      return
    }
    setLoading(true)
    try {
      const res = await api.post(`${basePath}/verify-pin`, { pin })
      if (res.data?.success) {
        toast.success(t('auth.pin.verified'))
        onVerified()
      } else {
        toast.error(res.data?.error || t('auth.pin.verifyFailed'))
        setBadN((n) => n + 1)
      }
    } catch (e: unknown) {
      const err = e as { response?: { data?: { error?: string; code?: string } } }
      if (err.response?.data?.code === 'PIN_NOT_SET') {
        toast.error(t('auth.pin.notSet'))
        onCancel()
        return
      }
      toast.error(err.response?.data?.error || t('auth.pin.verifyFailed'))
      setBadN((n) => n + 1)
    } finally { setLoading(false) }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={onCancel} role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="seller-pin-prompt-title"
        className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-green-600" aria-hidden="true" />
            <h3 id="seller-pin-prompt-title" className="text-lg font-bold text-gray-900">{t('sellerPin.confirmTitle')}</h3>
          </div>
          <button type="button" onClick={onCancel} aria-label="PIN 입력 취소" className="text-gray-400 hover:text-gray-700 p-1">
            <X className="w-5 h-5" />
          </button>
        </div>
        <p className="text-xs text-gray-500 leading-relaxed">
          계좌와 정산을 지키려고 한 번 더 확인해요.<br />
          숫자를 넣으면 15분 동안은 다시 묻지 않아요.
        </p>
        <input
          type="password"
          inputMode="numeric"
          pattern="\d*"
          maxLength={6}
          value={pin}
          onChange={e => setPin(e.target.value.replace(/\D/g, ''))}
          placeholder="PIN 입력 (4~6자리)"
          autoFocus
          onKeyDown={e => { if (e.key === 'Enter') submit() }}
          className="w-full px-4 py-3 border border-gray-300 rounded-xl text-lg text-center font-mono tracking-widest text-gray-900"
        />
        <div key={badN} aria-hidden="true" className={`flex justify-center gap-2 ${badN ? 'ur-pin-bad' : ''}`}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <span key={i} className={`w-3 h-3 rounded-full border ${i < pin.length ? 'bg-gray-900 border-gray-900 ur-pin-dot' : 'border-gray-300'}`} />
          ))}
        </div>
        <div className="flex gap-2">
          <button onClick={onCancel}
            className="flex-1 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-sm font-semibold">
            취소
          </button>
          <button onClick={submit} disabled={loading || !pin}
            className="flex-1 py-2.5 bg-gray-900 hover:bg-gray-900 disabled:opacity-50 text-white rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5">
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            {loading ? t('sellerPin.checking') : t('sellerPin.confirm')}
          </button>
        </div>

        {/* 카카오 재인증 대안 (카카오 연동된 경우) */}
        <div className="pt-3 border-t border-gray-100 dark:border-[#2C2F35] text-center">
          <p className="text-[11px] text-gray-400 mb-2">PIN 대신 카카오로 재인증</p>
          <button
            onClick={async () => {
              try {
                const res = await api.post(`${basePath}/request-kakao-stepup`)
                if (res.data?.success) {
                  toast.success(t('auth.pin.kakaoReverified'))
                  onVerified()
                } else {
                  toast.error(res.data?.error || t('auth.pin.kakaoReverifyFailed'))
                }
              } catch (e: unknown) {
                const err = e as { response?: { data?: { error?: string } } }
                toast.error(err.response?.data?.error || t('auth.pin.kakaoReverifyFailedGeneric'))
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#FEE500] hover:bg-[#FDD800] text-[#3C1E1E] text-xs font-semibold rounded-lg">
            카카오로 재인증
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * SellerPinSetup — '로그인과 보안' 의 PIN 줄. 누르면 그 자리에서 열린다.
 *
 * 🔑 2026-12-24: 비밀번호가 필요한 가게인지는 서버만 안다. 종전엔 카카오로 만든 가게에도 '현재 비밀번호' 칸이
 *   늘 떠 있어서, 비밀번호가 없는 사장님은 무엇을 적어야 할지 알 수 없었다. 먼저 그냥 보내고, 서버가
 *   `PASSWORD_REQUIRED` 를 줄 때만 칸을 연다(마이의 `PinSheet` 와 같은 방식 · 문장으로 분기하지 않는다).
 */
export function SellerPinSetup() {
  const { t } = useTranslation()
  const [pinSet, setPinSet] = useState<boolean | null>(null)
  // 정산 화면이 `?setup_pin=1` 로 보내면 바로 열려 있다(종전엔 그 값을 아무도 안 읽었다).
  const [open, setOpen] = useState(() => { try { return new URLSearchParams(window.location.search).has('setup_pin') } catch { return false } })
  const [needPassword, setNeedPassword] = useState(false)
  const [form, setForm] = useState({ password: '', pin: '', again: '' })
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    api.get('/api/seller/pin-status').then(res => {
      if (res.data?.success) setPinSet(res.data.data.pin_set)
    }).catch(swallow('pin:status-load'))
  }, [])

  const close = () => { setOpen(false); setNeedPassword(false); setForm({ password: '', pin: '', again: '' }) }

  async function save() {
    if (!/^\d{4,6}$/.test(form.pin)) { toast.error(t('auth.pin.invalidFormat')); return }
    if (form.pin !== form.again) { toast.error(t('auth.pin.mismatch')); return }
    setLoading(true)
    try {
      const body: Record<string, string> = { pin: form.pin }
      if (needPassword) body.current_password = form.password
      const res = await api.post('/api/seller/set-pin', body)
      if (!res.data?.success) { toast.error(res.data?.error || t('auth.pin.setFailed')); return }
      toast.success(t('auth.pin.set'))
      setPinSet(true)
      close()
    } catch (e: unknown) {
      const err = e as { response?: { data?: { error?: string; code?: string } } }
      if (err.response?.data?.code === 'PASSWORD_REQUIRED' && !needPassword) { setNeedPassword(true); return }
      toast.error(err.response?.data?.error || t('auth.pin.setFailed'))
    } finally { setLoading(false) }
  }

  const field = 'mt-2 h-12 w-full rounded-xl border border-rule-strong bg-white px-3 text-[16px] text-gray-900 focus:border-brand focus:outline-none'
  const ready = form.pin.length >= 4 && form.again.length >= 4 && (!needPassword || form.password.length > 0)

  return (
    <div className="border-b border-rule">
      <button type="button" aria-expanded={open} disabled={pinSet === null} onClick={() => (open ? close() : setOpen(true))}
        className="flex min-h-[64px] w-full items-center gap-3 text-left">
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-medium text-ink">PIN</span>
          <span className="block text-[13px] text-ink-soft">{t('sellerPin.setupDesc')}</span>
        </span>
        {pinSet !== null && <span className="shrink-0 text-[15px] font-medium text-brand-text">{open ? '닫기' : pinSet ? t('sellerPin.reset') : t('sellerPin.setupAction')}</span>}
      </button>
      {open && (
        <form className="space-y-3 pb-5" onSubmit={(e) => { e.preventDefault(); void save() }}>
          <div className="grid grid-cols-2 gap-3">
            {([['pin', t('sellerPin.newPin')], ['again', t('sellerPin.again', { defaultValue: '한 번 더' })]] as const).map(([key, label]) => (
              <label key={key} className="block text-[13px] font-medium text-ink">{label}
                <input type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={form[key]} autoFocus={key === 'pin'}
                  onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value.replace(/\D/g, '') }))} className={`${field} tracking-widest`} />
              </label>
            ))}
          </div>
          {needPassword && (
            <label className="block text-[13px] font-medium text-ink">{t('sellerPin.currentPassword')}
              <input type="password" autoComplete="current-password" value={form.password} autoFocus
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} className={field} />
            </label>
          )}
          <button type="submit" disabled={loading || !ready} className="ur-btn ur-btn-md ur-btn-block ur-btn-primary">
            {loading ? t('sellerPin.saving') : t('sellerPin.save')}
          </button>
        </form>
      )}
    </div>
  )
}
