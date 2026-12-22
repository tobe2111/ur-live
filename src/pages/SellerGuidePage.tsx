import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronDown } from 'lucide-react'
import SellerLayout from '@/components/SellerLayout'
import SellerSupportContact from '@/pages/user-profile/seller-section/SellerSupportContact'
import { isSellerAuthenticated } from '@/lib/seller-auth'
import { OWNER_HELP } from './seller-guide/owner-help'

/** 📖 사장님 사용 방법 — 자주 묻는 것만 짧게. 내용은 `seller-guide/owner-help.ts`. */
export default function SellerGuidePage() {
  const navigate = useNavigate()
  useEffect(() => {
    if (!isSellerAuthenticated()) navigate('/seller/login')
  }, [navigate])

  return (
    <SellerLayout title="사용 방법">
      <div className="mx-auto max-w-2xl">
        <div className="overflow-hidden rounded-xl bg-white shadow-lift" data-testid="owner-help">
          {OWNER_HELP.map((h) => (
            <details key={h.key} className="group border-b border-rule last:border-b-0">
              <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-3 px-4 py-3 text-[15px] font-medium text-gray-900 [&::-webkit-details-marker]:hidden">
                <span className="min-w-0 flex-1">{h.q}</span>
                <ChevronDown className="h-4 w-4 shrink-0 text-gray-400 transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <div className="flex flex-col gap-2 px-4 pb-4 text-[15px] leading-relaxed text-gray-700">
                {h.a.map((line) => <p key={line}>{line}</p>)}
                {h.to && (
                  <button type="button" onClick={() => navigate(h.to!.path)} className="min-h-[44px] self-start text-[15px] font-medium text-brand-text active:opacity-70">
                    {h.to.label}
                  </button>
                )}
              </div>
            </details>
          ))}
        </div>
        <SellerSupportContact />
      </div>
    </SellerLayout>
  )
}
