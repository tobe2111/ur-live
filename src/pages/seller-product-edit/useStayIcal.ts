/** 🔗 숙소의 달력 연결 상태: 연결 탭과 달력 탭이 같은 것을 본다. */
import { useApiQuery } from '@/hooks/queries/useApiQuery'

export interface IcalFeed { id: number; label: string; host: string; last_ok_at: string | null; error: string | null }
export interface IcalRoom { id: number; name: string; export_url: string; feeds: IcalFeed[] }
export interface IcalView { rooms: IcalRoom[]; blocks: Array<{ room_id: number; stay_date: string; label: string }> }

export function useStayIcal(productId: number) {
  return useApiQuery<IcalView | null>(['seller', 'stay-ical', productId], `/api/seller/stays/${productId}/ical`, {
    select: (raw) => { const r = raw as { success?: boolean; data?: IcalView } | null; return r?.success ? r.data ?? null : null },
  })
}
