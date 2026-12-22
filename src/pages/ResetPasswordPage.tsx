/**
 * 🔑 새 비밀번호 정하기: 재설정 메일의 링크가 여는 화면 (2026-12-22). 서버 짝: `worker/routes/auth-password-reset.ts`
 * 토큰은 `#token=` 으로 온다(서버 기록·분석에 안 남는다). 읽은 뒤 주소에서 바로 지운다.
 */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import SEO from '@/components/SEO'
import UrDealLogo from '@/components/brand/UrDealLogo'
import { validatePasswordComplexity, passwordRuleChecklist } from '@/shared/password-policy'

function tokenFromHash(): string {
  return new URLSearchParams(window.location.hash.replace(/^#/, '')).get('token') || ''
}

export default function ResetPasswordPage() {
  const [token] = useState(tokenFromHash)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState(token ? '' : '링크가 올바르지 않아요. 비밀번호 찾기를 다시 해 주세요')

  useEffect(() => {
    if (window.location.hash) window.history.replaceState(window.history.state, '', window.location.pathname)
  }, [])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const rule = validatePasswordComplexity(password)
    if (!rule.ok) { setError(rule.error); return }
    if (password !== confirm) { setError('두 비밀번호가 달라요'); return }
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, new_password: password }),
      })
      const data = await res.json().catch(() => null) as { success?: boolean; error?: string } | null
      if (!res.ok || !data?.success) throw new Error(data?.error || '비밀번호를 바꾸지 못했어요. 잠시 뒤 다시 해 주세요')
      setDone(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : '비밀번호를 바꾸지 못했어요. 잠시 뒤 다시 해 주세요')
    } finally { setBusy(false) }
  }

  const inputCls = 'w-full h-14 px-4 border border-line rounded-xl bg-surface text-[16px] text-gray-900 dark:text-white focus:outline-none focus:border-brand'
  return (
    <div className="min-h-[100dvh] bg-surface flex flex-col items-center justify-center px-5 py-12">
      <SEO title="비밀번호 재설정 - 유어딜" description="새 비밀번호를 정해 주세요." url="/reset-password" noindex />
      <div className="w-full max-w-[400px]">
        <UrDealLogo size={28} />
        <h1 className="mt-5 text-[20px] font-semibold text-gray-900 dark:text-white">{done ? '비밀번호를 바꿨어요' : '새 비밀번호를 정해 주세요'}</h1>
        {done ? (
          // login-return-ok: 메일 링크로 들어온 화면이라 돌아갈 맥락이 없다.
          <Link to="/login" className="ur-btn ur-btn-lg ur-btn-primary w-full mt-5">로그인하기</Link>
        ) : (
          <form onSubmit={submit} className="mt-5 space-y-3">
            <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="새 비밀번호" aria-label="새 비밀번호" className={inputCls} disabled={!token} />
            <ul className="flex flex-wrap gap-x-3 gap-y-1">
              {passwordRuleChecklist(password).map(({ label, ok }) => (
                <li key={label} className={`text-[12px] ${ok ? 'text-brand-text' : 'text-gray-500 dark:text-gray-400'}`}>{ok ? '✓ ' : ''}{label}</li>
              ))}
            </ul>
            <input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="한 번 더 입력" aria-label="새 비밀번호 확인" className={inputCls} disabled={!token} />
            {error && <p role="alert" className="text-[13px] text-tone-bad">{error}</p>}
            <button type="submit" disabled={busy || !token} className="ur-btn ur-btn-lg ur-btn-primary w-full disabled:opacity-40">{busy ? '저장하는 중…' : '비밀번호 바꾸기'}</button>
            {!token && <Link to="/login" className="block text-center text-[13px] font-medium text-brand-text">로그인 화면으로</Link>}
          </form>
        )}
      </div>
    </div>
  )
}
