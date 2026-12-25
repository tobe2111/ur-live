/**
 * 🏪 이용권 상세 "이 가게 사장님이세요?" 한 줄 (2026-12-25)
 *
 * 아직 파는 사람이 없는 이용권(오픈 알림)에만 뜬다. 그 자리에 있던 '이 이용권 팔기' 는 팔 사람이 없어 소개비도 없었다.
 * 가게 이름으로 검색해 들어온 사장님이 **자기 가게가 이미 찾아진 등록 화면**으로 바로 간다.
 * 이미 매장이 있는 사람에게는 안 보인다(`SellOnUrdealRow` 와 같은 신호). 자리도 그 규칙대로 손님이 볼 것을 다 본 아래다.
 */
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'

/** 등록 화면이 읽는 검색어. 동네를 붙여야 같은 이름의 다른 지점이 앞에 오지 않는다. */
export function storeNewSearchPath(name: string, address?: string | null): string {
  const town = String(address || '').trim().split(/\s+/).slice(0, 2).join(' ')
  return `/store/new?q=${encodeURIComponent([town, name.trim()].filter(Boolean).join(' '))}`
}

export default function OwnerOfThisStoreRow({ name, address }: { name?: string | null; address?: string | null }) {
  let isSeller = false
  try { isSeller = !!localStorage.getItem('seller_token') } catch { isSeller = true }
  if (isSeller || !name?.trim()) return null
  return (
    <Link to={storeNewSearchPath(name, address)} rel="nofollow" className="flex h-[52px] w-full items-center gap-3 px-4">
      <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-gray-900 dark:text-white">이 가게 사장님이세요?</span>
      <span className="shrink-0 text-[13px] font-medium text-brand-text">내 가게로 등록</span>
      <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" strokeWidth={1.6} aria-hidden="true" />
    </Link>
  )
}
