/** 💗 로그인 전에 누른 찜·담기를 마저 한다. 적는 쪽과 이유는 `after-login.ts`. App 이 필요할 때만 받는다. */
import { AFTER_LOGIN_KEY, WISHED_EVENT, type AfterLogin } from './after-login'

/** 30분이 지나면 잊는다. 며칠 뒤 로그인했는데 갑자기 찜이 생기면 이상하다. */
const TTL_MS = 30 * 60 * 1000

/** 꺼내면 지운다(두 번 하지 않는다). */
export function takeAfterLogin(now = Date.now()): AfterLogin | null {
  try {
    const raw = localStorage.getItem(AFTER_LOGIN_KEY)
    if (!raw) return null
    localStorage.removeItem(AFTER_LOGIN_KEY)
    const v = JSON.parse(raw) as AfterLogin & { at?: number }
    const fresh = typeof v.at === 'number' && now - v.at <= TTL_MS
    return fresh && (v.do === 'wish' || v.do === 'pin') && Number.isInteger(v.id) && v.id > 0 ? { do: v.do, id: v.id } : null
  } catch { return null }
}

export async function runAfterLogin(): Promise<void> {
  const job = takeAfterLogin()
  if (!job) return
  const { toast } = await import('@/hooks/useToast')
  try {
    if (job.do === 'pin') {
      const { curatorApi } = await import('@/features/curator/api/curator-api')
      const r = await curatorApi.addPin(job.id)
      if (r.success) toast.success(r.handle_just_created && r.handle ? `내 유어샵이 생겼어요 · /u/${r.handle}` : '유어샵에 담았어요')
      return
    }
    const [{ default: api }, { queryClient }, { queryKeys }] = await Promise.all([import('@/lib/api'), import('@/lib/react-query'), import('@/hooks/queries/queryKeys')])
    // 켜기만 하는 주소를 쓴다. `/toggle` 은 이미 찜해 둔 것이면 거꾸로 꺼 버린다.
    await api.post('/api/wishlists', { productId: job.id })
    window.dispatchEvent(new CustomEvent(WISHED_EVENT, { detail: job.id }))
    void queryClient.invalidateQueries({ queryKey: queryKeys.wishlist() })
    toast.success('찜했어요')
  } catch (err) {
    const code = (err as { response?: { status?: number } })?.response?.status
    if (code === 409) { if (job.do === 'wish') window.dispatchEvent(new CustomEvent(WISHED_EVENT, { detail: job.id })); return } // 이미 되어 있다
    toast.error(job.do === 'pin' ? '담지 못했어요. 다시 눌러 주세요' : '찜하지 못했어요. 다시 눌러 주세요')
  }
}
