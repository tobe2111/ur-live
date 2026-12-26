/**
 * 🔔 판매 알림 — 사장님 마이와 에이전시가 같은 화면을 쓴다 (2026-12-26).
 *
 * 종전엔 반투명 창이 역할마다 한 벌씩 있었고, 창 뒤 화면이 비쳐 글자와 겹쳤다. 오래 훑어보는 목록이라 보통 화면(`FullPage`)이 맞다.
 * '모두 읽음' 버튼은 없다 — **여는 것이 곧 읽은 것**이다. 이번에 새로 온 줄은 점으로 남아 있고, 다음에 열면 사라진다.
 * 읽음 처리·이동은 부르는 쪽이 한다(`StoreNotifications` · `AgencyStoresPanel`).
 */
import { useEffect, useRef, useState } from 'react'
import FullPage from '@/pages/user-profile/seller-section/FullPage'
import NotifDays from '@/components/notifications/NotifDays'
import { ListEmpty } from '@/components/ui/list-empty'
import { ListLoadError } from '@/components/ui/list-load-error'
import BrandLoader from '@/components/brand/BrandLoader'
import { formatPrice } from '@/utils/format'

export interface SalesNotif {
  id: number
  sellerId: number
  storeName: string | null
  type?: string
  title: string
  message: string | null
  /** 판매면 이름 · 장수 · 금액(서버가 나눠 준다). 없으면 제목·설명을 그대로 쓴다. */
  sale?: { name: string; qty: number; amount: number } | null
  link: string | null
  isRead: boolean
  createdAt: string
}

export default function SalesNotifPage({ items, failed = false, onRetry = () => {}, onSeen, onPick, onClose }: {
  items: SalesNotif[] | null
  failed?: boolean
  onRetry?: () => void
  /** 목록을 봤다 — 새 알림이 있을 때 한 번만 부른다 */
  onSeen: () => void
  onPick: (n: SalesNotif) => void
  onClose: () => void
}) {
  const [fresh, setFresh] = useState<Set<number>>(() => new Set())
  const told = useRef(false)
  useEffect(() => {
    if (told.current || !items) return
    const ids = items.filter((n) => !n.isRead).map((n) => n.id)
    if (ids.length === 0) return
    told.current = true
    setFresh(new Set(ids))
    onSeen()
  }, [items, onSeen])

  const manyStores = new Set((items ?? []).map((n) => n.sellerId)).size > 1
  return (
    <FullPage title="판매 알림" onClose={onClose} keepsDraft>
      {failed && items === null ? (
        <ListLoadError title="알림을 불러오지 못했어요" onRetry={onRetry} className="px-5 py-20" />
      ) : items === null ? (
        <BrandLoader />
      ) : items.length === 0 ? (
        <ListEmpty mood="notFound" title="아직 알림이 없어요" desc="이용권이 팔리면 여기에 쌓여요" />
      ) : (
        <div className="px-4 py-5">
          <NotifDays
            rows={items.map((n) => ({
              id: n.id, at: n.createdAt, fresh: fresh.has(n.id) || !n.isRead,
              title: n.sale ? n.sale.name : n.title,
              sub: [manyStores ? n.storeName : null, n.sale ? `${n.sale.qty}장` : n.message].filter(Boolean).join(' · ') || null,
              amount: n.sale ? formatPrice(n.sale.amount) : undefined,
            }))}
            onPick={(id) => { const n = items.find((x) => x.id === id); if (n) onPick(n) }}
          />
        </div>
      )}
    </FullPage>
  )
}
