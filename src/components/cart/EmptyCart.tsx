import { ListEmpty } from '@/components/ui/list-empty'
import { useTranslation } from '@/lib/i18n-lite'
import { CART_COPY } from '@/shared/cart-page' // 🧺 2026-11-10 서버 첫 화면(비로그인)과 같은 문구

export function EmptyCart() {
  const { t } = useTranslation()
  return (
    <ListEmpty title={t('cart.empty', { defaultValue: CART_COPY.empty })} desc={t('cart.emptySubtitle', { defaultValue: CART_COPY.emptySubtitle })}
      cta={{ label: t('cart.continueShop', { defaultValue: CART_COPY.continueShop }), to: '/' }} />
  )
}
