/** 🔗 내 가게 주소 복사 — 단골이 없을 때 할 일은 늘 이것 하나라 단골 손님·단골에게 알림이 같이 쓴다. */
import { getSellerId } from '@/lib/seller-auth'
import { toast } from '@/hooks/useToast'
import { copyText } from '@/lib/copy-text'

export async function copyStoreLink(): Promise<void> {
  try {
    await copyText(`${window.location.origin}/s/${getSellerId()}`)
    toast.success('가게 링크를 복사했어요. 카톡에 붙여 넣으세요')
  } catch { toast.error('복사하지 못했어요') }
}
