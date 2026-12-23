/**
 * 🔑 2026-12-14 공개 API 2단계 — 내 API 키 (`/account/api-keys`)
 *
 * 유저가 자기 서버에서 "내가 소개비를 받는 이용권"과 "내 소개 성과"를 읽을 키를 만들고 지운다.
 * 서버: `features/open-api/open-api-partner.routes.ts`.
 *
 * 보안상 화면이 지키는 것:
 *   - 새 키 원문은 만든 직후 **이 화면 메모리에만** 둔다(localStorage·sessionStorage·URL 에 안 남긴다).
 *     화면을 떠나면 다시 볼 수 없다 — 서버도 해시만 갖고 있다. 그래서 복사 안내를 크게 띄운다.
 *   - 목록에는 앞 8자 꼬리표만 나온다.
 */
import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, Copy, Trash2 } from 'lucide-react'
import SEO from '@/components/SEO'
import api, { getErrorMessage } from '@/lib/api'

/** 서버는 `{ success:false, error:'한글 문장' }` 으로 답한다 — 그 문장을 먼저 쓴다. */
const errText = (e: unknown): string => {
  const msg = (e as { response?: { data?: { error?: unknown } } })?.response?.data?.error
  return typeof msg === 'string' && msg ? msg : getErrorMessage(e)
}
import { useSafeBack } from '@/hooks/useSafeBack'
import { formatKST } from '@/utils/date'
import { confirmDialog } from '@/components/ui/confirm-dialog'
import { copyText } from '@/lib/copy-text'

interface KeyRow {
  id: number
  name: string | null
  key_prefix: string
  created_at: string | null
  last_used_at: string | null
}

export default function ApiKeysPage() {
  const goBack = useSafeBack('/user/profile')
  const [keys, setKeys] = useState<KeyRow[] | null>(null)
  const [maxActive, setMaxActive] = useState(3)
  const [loadError, setLoadError] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [fresh, setFresh] = useState<{ key: string; name: string } | null>(null)
  const [copied, setCopied] = useState(false)

  const load = useCallback(async () => {
    setLoadError(false)
    try {
      const r = await api.get('/api/open/keys')
      setKeys((r.data?.data as KeyRow[]) ?? [])
      setMaxActive(Number(r.data?.max_active) || 3)
    } catch {
      setLoadError(true)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  const create = async () => {
    if (busy) return
    setBusy(true)
    setMessage(null)
    try {
      const r = await api.post('/api/open/keys', { name: name.trim() })
      const d = r.data?.data as (KeyRow & { key: string }) | undefined
      if (d?.key) setFresh({ key: d.key, name: d.name || '내 API 키' })
      setCopied(false)
      setName('')
      await load()
    } catch (e) {
      setMessage(errText(e))
    } finally {
      setBusy(false)
    }
  }

  const revoke = async (k: KeyRow) => {
    const ok = await confirmDialog({ title: '키를 지울까요?', message: `"${k.name || k.key_prefix}" 키를 쓰는 프로그램은 바로 멈춥니다.`, danger: true })
    if (!ok) return
    setMessage(null)
    try {
      await api.delete(`/api/open/keys/${k.id}`)
      await load()
    } catch (e) {
      setMessage(errText(e))
    }
  }

  const copyFresh = async () => {
    if (!fresh) return
    try {
      await copyText(fresh.key)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  const full = (keys?.length ?? 0) >= maxActive

  return (
    <div className="min-h-[100dvh] bg-warm">
      <SEO title="내 API 키 - 유어딜" description="유어딜 파트너 API 키 관리" url="/account/api-keys" />

      <header className="sticky top-0 md:top-14 z-40 bg-warm border-b border-rule">
        <div className="ur-content-narrow flex items-center justify-between px-5 lg:px-8 h-[52px]">
          <button onClick={goBack} className="w-9 h-9 flex items-center justify-center" aria-label="뒤로가기">
            <ArrowLeft className="h-5 w-5 text-ink" />
          </button>
          <h1 className="text-[15px] font-medium text-ink">내 API 키</h1>
          <div className="w-9" />
        </div>
      </header>

      <main className="ur-content-narrow px-5 lg:px-8 pb-20 pt-4">
        <p className="text-[13px] text-ink-soft leading-relaxed">
          내 서버나 앱에서 소개비를 받는 이용권과 소개 링크, 내 소개 성과를 불러올 때 씁니다. 키로는 읽기만 할 수 있고 주문이나 결제는 할 수 없어요.{' '}
          <a href="/developers#partner" className="text-brand-text underline">사용법 보기</a>
        </p>

        {fresh && (
          <section className="mt-5 rounded-2xl bg-surface p-5" aria-live="polite">
            <p className="text-[15px] font-medium text-ink">새 키가 만들어졌어요</p>
            <p className="mt-1 text-[13px] text-tone-warn">지금 복사해 두세요. 이 화면을 떠나면 다시 볼 수 없어요.</p>
            <code className="mt-3 block break-all rounded-xl bg-wash px-3 py-2 text-[13px] text-ink">{fresh.key}</code>
            <div className="mt-3 flex gap-2">
              <button onClick={copyFresh} className="ur-btn-primary inline-flex items-center gap-1 rounded-full px-4 py-2 text-[13px] font-medium">
                <Copy className="h-4 w-4" /> {copied ? '복사됨' : '키 복사'}
              </button>
              <button onClick={() => setFresh(null)} className="rounded-full px-4 py-2 text-[13px] text-ink-soft">
                저장했어요
              </button>
            </div>
            <p className="mt-3 text-[12px] text-ink-faint">키는 서버에만 두세요. 웹페이지 코드나 깃허브에 올리면 누구나 쓸 수 있어요. 새었다면 바로 지우고 새로 만드세요.</p>
          </section>
        )}

        <section className="mt-8">
          <h2 className="text-[16px] font-semibold text-ink">새 키 만들기</h2>
          <div className="mt-3 flex gap-2">
            <input
              value={name}
              onChange={(e) => setName(e.target.value.slice(0, 40))}
              placeholder="키 이름 (예: 내 블로그)"
              maxLength={40}
              className="flex-1 min-w-0 rounded-xl border border-rule bg-surface px-3 py-2 text-[15px] text-ink placeholder:text-ink-faint"
            />
            <button
              onClick={create}
              disabled={busy || full}
              className="ur-btn-primary rounded-xl px-4 py-2 text-[15px] font-medium disabled:opacity-40"
            >
              만들기
            </button>
          </div>
          {full && <p className="mt-2 text-[12px] text-ink-soft">키는 {maxActive}개까지 만들 수 있어요. 안 쓰는 키를 지운 뒤 만들어 주세요.</p>}
          {message && <p className="mt-2 text-[13px] text-tone-bad">{message}</p>}
        </section>

        <section className="mt-8">
          <h2 className="text-[16px] font-semibold text-ink">사용 중인 키</h2>
          {loadError ? (
            <div className="py-10 text-center">
              <p className="text-[15px] text-ink">키 목록을 불러오지 못했어요</p>
              <button onClick={() => load()} className="mt-3 rounded-full bg-brand px-5 py-2 text-[15px] font-medium text-white">다시 시도</button>
            </div>
          ) : keys === null ? (
            <p className="py-10 text-center text-[13px] text-ink-faint">불러오는 중</p>
          ) : keys.length === 0 ? (
            <p className="py-10 text-center text-[13px] text-ink-soft">아직 만든 키가 없어요</p>
          ) : (
            <ul className="mt-2">
              {keys.map((k) => (
                <li key={k.id} className="flex items-center justify-between border-b border-rule py-3">
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-medium text-ink">{k.name || '내 API 키'}</p>
                    <p className="text-[12px] text-ink-faint">
                      {k.key_prefix}… · {k.last_used_at ? `마지막 사용 ${formatKST(k.last_used_at)}` : '아직 사용 안 함'}
                    </p>
                  </div>
                  <button onClick={() => revoke(k)} className="ml-3 flex h-9 w-9 items-center justify-center text-ink-soft" aria-label={`${k.name || k.key_prefix} 키 지우기`}>
                    <Trash2 className="h-5 w-5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  )
}
