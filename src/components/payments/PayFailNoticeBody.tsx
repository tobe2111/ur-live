/** `PayFailNotice` 의 속. 결제가 실패했을 때만 받는다(평소 첫 화면에 안 싣는다). */
import { X } from 'lucide-react'
import { payFail } from '@/shared/pay-fail'

export default function PayFailNoticeBody({ code, message, close, className = '' }: { code: string | null; message: string | null; close: () => void; className?: string }) {
  const info = payFail(code, message)
  return (
    <div role="alert" className={`flex items-start gap-2 ${className}`}>
      <p className="min-w-0 flex-1 break-keep text-[13px] leading-[1.5] text-gray-600 dark:text-gray-300">
        <b className="block text-[15px] font-medium text-gray-900 dark:text-white">{info.reason}</b>
        {info.next}
      </p>
      <button type="button" onClick={close} aria-label="안내 닫기" className="-mr-3 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center text-gray-400 dark:text-gray-500">
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}
