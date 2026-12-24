/**
 * 🧰 전체 도구 — 도구마다 제 그림 (2026-12-24).
 *   사이드바 색인은 묶음 하나에 그림 하나라 '환불·리뷰·문의' 가 모두 같은 가방이었고, 사용 방법은 종, 예약은 막대그래프였다.
 *   그림이 같으면 글자를 하나씩 읽어야 한다. 여기 없는 도구(검색으로만 나오는 것)는 색인의 그림을 그대로 쓴다.
 */
import type { ComponentType, SVGProps } from 'react'
import { Plus } from 'lucide-react'
import {
  BoxIcon, ChartIcon, ClockIcon, InfoIcon, MessageIcon, OrdersIcon, PeopleIcon, ProposeIcon, ReceiptIcon,
  ReviewIcon, ScanIcon, ShopPlusIcon, StoreIcon, TicketStubIcon, WalletIcon, WonCoinIcon,
} from '@/components/icons/urdeal-icons'

export type ToolIcon = ComponentType<Omit<SVGProps<SVGSVGElement>, 'size'> & { size?: number | string }>

export const TOOL_ICONS: Record<string, ToolIcon> = {
  '/seller/orders': OrdersIcon,
  '/seller/bookings': ClockIcon,
  '/seller/returns': WalletIcon,
  '/seller/reviews': ReviewIcon,
  '/seller/product-questions': MessageIcon,
  '/seller/meal-voucher/new': Plus,
  '/seller/group-buy': TicketStubIcon,
  '/seller/scan': ScanIcon,
  '/seller/products': BoxIcon,
  '/seller/settlements': WonCoinIcon,
  '/seller/analytics': ChartIcon,
  '/seller/store': StoreIcon,
  '/seller/business-info': ReceiptIcon,
  '/seller/operators': PeopleIcon,
  '/seller/stores': ShopPlusIcon,
  '/seller/influencer-deals': ProposeIcon,
  '/seller/guide': InfoIcon,
}
