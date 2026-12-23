import FullPage from '../seller-section/FullPage'
import SalesReport from './SalesReport'

/** 📅 마이 — **매출**. 내용은 `SalesReport` 한 벌이고(대시보드 주소 `/seller/analytics` 도 같은 것), 여기는 보통 화면 틀이다. */
export default function MyAnalyticsSheet({ onClose, onOpenPage, onNew, under }: {
  /** 닫으면 돌아갈 창 수 — `FullPage` 의 `under` */
  under?: number
  onClose: () => void
  onOpenPage: (path: string, title: string) => void
  onNew: () => void
}) {
  return (
    <FullPage title="매출" onClose={onClose} under={under}>
      <div data-testid="my-analytics-sheet"><SalesReport onNew={onNew} onStores={() => onOpenPage('/seller/stores', '매장')} /></div>
    </FullPage>
  )
}
