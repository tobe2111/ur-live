import { useState } from 'react'
import { HeartIcon } from '@/components/icons/urdeal-icons'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import api from '@/lib/api'
import { isLoggedInSync } from '@/utils/auth'
import { useWishlist } from '@/hooks/queries/useWishlist'
import { queryKeys } from '@/hooks/queries/queryKeys'
import { toast } from '@/hooks/useToast'
import { loginThen } from '@/utils/after-login'

/**
 * 💗 2026-08-19 (대표 시안 — 그루폰 카드 우상단 하트): 카드에서 바로 찜하기.
 *
 * - 목록은 `useWishlist`(기존 훅) 재사용 → 카드가 50개여도 **네트워크는 1회**(React Query dedupe).
 * - 토글은 낙관적으로 먼저 칠하고, 실패하면 되돌린다 — 찜은 실패해도 되돌리기 쉬운 동작이라
 *   기다리게 하는 편이 더 나쁘다.
 * - **비로그인은 막지 않고 로그인으로 보낸다**(returnUrl 유지) — 여기서 조용히 실패하면
 *   "눌러도 아무 일도 안 일어난다" 가 된다.
 *
 * ⚠️ 카드의 `<Link>` **안**에 놓이므로 `preventDefault + stopPropagation` 이 필수다.
 *    빠지면 찜하려던 클릭이 상세 페이지로 튄다(캐러셀 화살표와 같은 함정).
 */
/**
 * `variant` — `overlay`(기본): 사진 위 동그란 버튼(hover 에 나타남). `plain`: 사진 **밖** 글자 칸에 서는 맨 하트
 * (2026-11-01 대표 *"이용권 사진 안에 하트도 있잖아. 그것도 옮기는게 좋겠는데?"* — 폰 줄 목록, 당근식).
 * plain 은 늘 보이고(손가락엔 hover 가 없다) 바탕·그림자가 없다. 누를 자리는 44px.
 */
type HeartVariant = 'overlay' | 'plain'
type HeartProps = { productId: number; className?: string; variant?: HeartVariant }

/**
 * ⚡ 2026-10-12 비로그인 방문자는 찜 목록 구독 자체를 안 한다. 카드마다 `useWishlist()` 가 쿼리 옵저버를
 * 만들고 구독하는데(비로그인은 `enabled:false` 라 받을 것도 없다) 홈 첫 렌더에서 하트들만 약 100ms
 * (CPU 4배 재생)였다. 비로그인 하트는 모양만 같고 누르면 로그인으로 보낸다 — 로그인은 페이지를 다시
 * 불러오므로 그 뒤엔 구독하는 쪽(`LiveHeart`)이 그린다.
 */
export default function WishlistHeart(props: HeartProps) {
  return isLoggedInSync() ? <LiveHeart {...props} /> : <GuestHeart {...props} />
}

function GuestHeart({ productId, className = '', variant }: HeartProps) {
  const navigate = useNavigate()
  return (
    <HeartButton
      on={false}
      popping={false}
      variant={variant}
      className={className}
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        navigate(loginThen('wish', productId)) // 로그인하면 마저 찜한다(utils/after-login)
      }}
    />
  )
}

function LiveHeart({ productId, className = '', variant }: HeartProps) {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { data: items } = useWishlist()
  const serverOn = (items ?? []).some((i) => Number(i.product_id) === Number(productId))
  const [override, setOverride] = useState<boolean | null>(null)
  const [popping, setPopping] = useState(false)
  const on = override ?? serverOn

  async function toggle(e: React.MouseEvent) {
    e.preventDefault()
    e.stopPropagation()
    if (!isLoggedInSync()) {
      navigate(loginThen('wish', productId)) // 로그인하면 마저 찜한다(utils/after-login)
      return
    }
    const next = !on
    setOverride(next)
    // 🎬 2026-11-02 시안 A1: 채울 때만 톡 + 점 여섯 개 + "찜했어요". 비울 땐 조용히(되돌리는 동작이라 축하할 일이 아니다).
    if (next) { setPopping(true); window.setTimeout(() => setPopping(false), 560); toast.success('찜했어요') }
    if (next) { try { if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) navigator.vibrate?.(12) } catch { /* 진동 없음 */ } } // 📳 20차 ⑧ — 찜은 가장 짧게(0.012초). 아이폰 사파리는 진동이 없어 화면만 움직인다.
    try {
      await api.post('/api/wishlists/toggle', { product_id: productId })
      qc.invalidateQueries({ queryKey: queryKeys.wishlist() })
    } catch {
      setOverride(!next) // 실패 → 되돌린다(칠해 놓고 저장 안 된 상태가 제일 나쁘다)
      toast.error('찜 처리에 실패했어요. 잠시 후 다시 시도해주세요')
    }
  }

  return <HeartButton on={on} popping={popping} variant={variant} className={className} onClick={toggle} />
}

function HeartButton({ on, popping, className, onClick, variant = 'overlay' }: { on: boolean; popping: boolean; className: string; variant?: HeartVariant; onClick: (e: React.MouseEvent) => void }) {
  const plain = variant === 'plain'
  // 💗 2026-12-22 부르는 쪽이 자리(`absolute`)를 정했으면 `relative` 를 붙이지 않는다. 둘이 같이 있으면 CSS 순서상 `relative` 가 이겨서
  //   오른쪽 위에 있어야 할 하트가 카드 왼쪽 밖으로 8px 삐져나왔다(라이브 실측 left 12px). 터지는 점은 absolute 도 기준이 된다.
  const pos = /(^|\s)absolute(\s|$)/.test(className) ? '' : 'relative '
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={on ? '찜 해제' : '찜하기'}
      aria-pressed={on}
      /* 찜된 카드의 하트는 **항상 보인다**(is-on) — 안 그러면 내가 찜했는지 hover 해야 알 수 있다. */
      className={plain
        ? `${pos}w-11 h-11 flex items-center justify-center ${className}`
        : `${pos}ur-appear ${on ? 'is-on' : ''} w-8 h-8 rounded-full bg-white/85 dark:bg-black/55 backdrop-blur-sm shadow-sm flex items-center justify-center hover:bg-white dark:hover:bg-black/75 ${className}`}
    >
      <HeartIcon
        className={`${plain ? 'w-5 h-5' : 'w-[17px] h-[17px]'} ${popping ? 'ur-pop' : ''} ${on ? 'text-brand' : plain ? 'text-gray-400 dark:text-gray-500' : 'text-gray-500 dark:text-gray-300'}`} filled={on}
        aria-hidden="true"
      />
      {popping && (
        <span className="ur-burst text-brand" aria-hidden="true">
          {[0, 60, 120, 180, 240, 300].map((a) => <i key={a} style={{ ['--a' as string]: `${a}deg` }} />)}
        </span>
      )}
    </button>
  )
}
