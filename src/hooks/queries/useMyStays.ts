/**
 * 🛡️ 2026-06-01 Tier2 RQ 이전 — 내 숙소 예약 목록 (read; cancel/review 후 refetch).
 * 기존 MyStaysPage 의 수동 useState+useEffect+fetch → React Query.
 */

import { useQuery } from '@tanstack/react-query'
import api from '@/lib/api'
import { queryKeys } from './queryKeys'
import { writeCache, cachedInitialData, cacheOrRethrow } from './localCache'
import { isLoggedInSync } from '@/utils/auth'

export interface MyBooking {
  id: number
  product_id: number
  product_name: string
  room_id: number
  room_name: string
  image_url: string | null
  check_in_date: string | null
  check_out_date: string | null
  nights: number
  guest_count: number
  total_amount: number
  status: string
  check_in_code: string | null
  /** 🏡 2026-10-25 숙소=이용권 통일 — 묶인 이용권(지갑 QR). 게이트 OFF 시절 예약엔 없다. */
  voucher_code?: string | null
  voucher_status?: string | null
  created_at: string
  sale_mode?: 'date' | 'voucher'
  voucher_type?: 'weekday' | 'weekend' | null
  voucher_expires_at?: string | null
  voucher_used_at?: string | null
  /** 🏨 2026-11-24 매장 전화(먼저 산 숙소 이용권의 날짜 잡기 버튼용). */
  store_phone?: string | null
  /** 💬 2026-12-20 매장 카카오톡 채널·오픈채팅 링크(sellers.kakao_chat_url) — 손님 연락 버튼. */
  store_kakao_chat?: string | null
  order_id?: number | null
  special_request?: string | null
  /** 🗺️ 2026-12-23 찾아가는 데 필요한 것. 상세 주소는 확정된 예약에만 온다. */
  stay_address?: string | null
  stay_address_detail?: string | null
  check_in_time?: string | null
  check_out_time?: string | null
  check_in_instructions?: string | null
  house_rules?: string | null
  reviewed?: number | null
  /** 💸 취소하고 실제로 돌아간 돈(2026-12-26) — 돌려준 시각이 있을 때만 말한다. */
  refund_amount?: number | null
  refunded_at?: string | null
  /** 💬 2026-12-21 지금 취소하면 돌아갈 금액(서버 계산 — 취소 라우트와 같은 함수). 취소 가능한 예약에만. */
  cancel_quote?: { rate: number; amount: number; expired: boolean } | null
}

const CACHE_KEY = 'my-stays'

function authHeader(): Record<string, string> {
  const token = localStorage.getItem('access_token') || localStorage.getItem('firebase_token') || ''
  return token ? { Authorization: `Bearer ${token}` } : {}
}

export function useMyStays() {
  return useQuery<MyBooking[]>({
    queryKey: queryKeys.myStays(),
    queryFn: () =>
      api
        .get('/api/group-buy/stays/my-bookings', { headers: authHeader() })
        .then((r) => {
          const arr = (r.data?.success && Array.isArray(r.data.data) ? r.data.data : []) as MyBooking[]
          writeCache(CACHE_KEY, arr)
          return arr
        })
        .catch((err) => cacheOrRethrow<MyBooking[]>(CACHE_KEY, err)),
    initialData: () => cachedInitialData<MyBooking[]>(CACHE_KEY),
    enabled: isLoggedInSync(),
    staleTime: 2 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: 'always',
  })
}
