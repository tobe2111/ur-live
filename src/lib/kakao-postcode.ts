/**
 * 📮 카카오 우편번호 — 주소를 받는 모든 화면이 쓰는 한 벌 (2026-12-24 대표 *"모두 공용 주소 입력 칸으로 바꿔줘. 카카오 우편번호로"*)
 *
 * 종전엔 화면 다섯이 스크립트를 저마다 불러왔고(셋은 못 불러오면 아무 일도 안 일어났다) 여섯은 손으로 적게 했다.
 * 손으로 적은 주소는 오타 한 글자로 지도에서 사라진다 — 고른 주소만 저장되게 여기로 모은다.
 */
import api from '@/lib/api'

const SRC = 'https://t1.kakaocdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js'

export interface PostcodeData {
  zonecode?: string
  sido: string; sigungu: string; bname: string
  roadAddress: string; jibunAddress: string
  buildingName?: string
}
type Options = { oncomplete: (d: PostcodeData) => void; width: string; height: string; hideMapBtn?: boolean; hideEngBtn?: boolean; theme?: Record<string, string> }
type DaumWindow = Window & { daum?: { Postcode?: new (o: Options) => { embed: (el: HTMLElement) => void } } }

export const postcodeCtor = () => (window as DaumWindow).daum?.Postcode

let loading: Promise<void> | null = null
/** 한 번만 불러온다. 실패하면 비워 다음에 다시 시도하게 한다. */
export function loadPostcode(): Promise<void> {
  if (postcodeCtor()) return Promise.resolve()
  if (loading) return loading
  loading = new Promise<void>((resolve, reject) => {
    const s = document.createElement('script')
    const fail = () => { loading = null; s.remove(); reject(new Error('postcode')) }
    const timer = setTimeout(fail, 8000)
    s.src = SRC
    s.async = true
    s.onload = () => { clearTimeout(timer); if (postcodeCtor()) resolve(); else fail() }
    s.onerror = () => { clearTimeout(timer); fail() }
    document.head.appendChild(s)
  })
  return loading
}

export const roadOf = (d: PostcodeData) => d.roadAddress || d.jibunAddress

export interface Coords { lat: number; lng: number }
/** 주소 → 지도 위치. 못 찾거나 막히면 null(저장은 막지 않는다). */
export async function coordsOf(address: string): Promise<Coords | null> {
  try {
    const r = await api.get('/api/kakao/place/address', { params: { query: address } })
    const doc = r.data?.data?.documents?.[0]
    const lat = Number(doc?.y), lng = Number(doc?.x)
    return Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 ? { lat, lng } : null
  } catch { return null }
}
