/**
 * 💳 교환권 카드 결제 시작 (2026-12-23). 이용권과 같은 길(`/join` payment_method='toss' → 결제 화면 → `/confirm-toss`)을 쓴다.
 * 살 수 있는지는 전부 서버(`exchange-card.ts`)가 정한다. 여기서는 결과를 화면 행동으로만 옮긴다.
 */
import api from '@/lib/api'
import { resolveTossFlow } from '@/lib/toss-key-type'
import { appendPaySummary } from '@/shared/pay-summary'

type Result = { kind: 'pay'; to: string } | { kind: 'phone' } | { kind: 'error'; message: string }
const FAIL = '카드 결제를 시작하지 못했어요. 잠시 뒤 다시 시도해 주세요'

export async function startExchangeCardPay({ product, quantity }: {
  product: { id: number; name: string; image_url?: string | null; restaurant_name?: string | null }; quantity: number
}): Promise<Result> {
  try {
    // 딜은 쓰지 않는다(0) — 안 보내면 서버가 가진 딜을 최대한 먼저 뺀다. 카드를 고른 사람의 뜻이 아니다.
    const res = await api.post(`/api/group-buy/join/${product.id}`, { quantity, payment_method: 'toss', deal_use: 0 })
    if (!res.data?.success) return { kind: 'error', message: res.data?.error || FAIL }
    const { orderId, amount, orderName, clientKey, flow } = res.data.data as { orderId: string; amount: number; orderName: string; clientKey: string; flow?: 'redirect' | 'widget' | 'invalid' }
    if (!clientKey || resolveTossFlow(flow, clientKey) === 'invalid') return { kind: 'error', message: FAIL }
    const params = new URLSearchParams({
      orderId, amount: String(amount), orderName, clientKey,
      successUrl: `/group-buy/confirm-payment?gift=1&productId=${product.id}&qty=${quantity}`,
      failUrl: `/vouchers/${product.id}?fail=1`,
    })
    appendPaySummary(params, { image: product.image_url || undefined, merchant: product.restaurant_name || undefined, qty: quantity })
    return { kind: 'pay', to: `/pay/widget?${params.toString()}` }
  } catch (err) {
    const d = (err as { response?: { data?: { error?: string; code?: string } } })?.response?.data
    if (d?.code === 'PHONE_REQUIRED') return { kind: 'phone' }
    return { kind: 'error', message: d?.error || FAIL }
  }
}
