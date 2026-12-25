/**
 * 🤝 소개비 협업 — 제안 메일(`/i/offer/:token`)과 협업 코드(`/i/join/:code`)가 같은 모양으로 말한다 (2026-12-25).
 *   종전엔 둘이 따로 그려 회색 상자 여섯 개가 화면 가운데 떠 있었고, "7%" 가 얼마인지는 받는 사람이 계산해야 했다.
 */
import { useState, type ReactNode } from 'react'
import { copyText } from '@/lib/copy-text'
import { toast } from '@/hooks/useToast'
import { formatNumber } from '@/utils/format'
import LinkLanding, { LandingButton, LandingNotice, LandingTextLink, TicketTrip } from './LinkLanding'

/** 한 장 팔릴 때 소개비(원) — 값을 모르거나 0% 면 null(지어내지 않는다). */
export function introFeeWon(price?: number | null, pct?: number | null): number | null {
  const p = Number(price), r = Number(pct)
  if (!Number.isFinite(p) || !Number.isFinite(r) || p <= 0 || r <= 0) return null
  return Math.floor((p * r) / 100)
}

export function CollabOffer({ store, address, product, price, pct, rows, message, foot }: {
  store: string; address?: string | null; product?: string | null; price?: number | null; pct: number
  rows?: ReactNode; message?: string | null; foot: ReactNode
}) {
  const won = introFeeWon(price, pct)
  return (
    <LinkLanding foot={foot}>
      <div className="ur-ll-in">
        <h1 className="text-[24px] font-bold tracking-[-0.01em] text-ink">{store}</h1>
        {(product || address) && <p className="mt-1 text-[15px] text-ink-soft">{product || address}</p>}
        {pct > 0 && (
          <div className="mt-8" data-testid="collab-fee">
            <p className="text-[15px] text-ink-soft">{won != null ? '한 장 팔릴 때마다 소개비' : '팔린 값에서 받는 소개비'}</p>
            <p className="mt-1 text-[40px] font-bold leading-tight tracking-[-0.02em] tabular-nums text-ink">
              {won != null ? `${formatNumber(won)}원` : `${pct}%`}
            </p>
            {won != null && <p className="mt-1 text-[13px] tabular-nums text-ink-soft">{formatNumber(Number(price))}원의 {pct}%</p>}
          </div>
        )}
        {pct > 0 && <div className="mt-8"><TicketTrip steps={['내가 소개', '손님이 사용', '소개비 적립']} label="내가 소개한 이용권을 손님이 쓰면 소개비가 쌓여요" /></div>}
        {rows && <dl className="mt-5">{rows}</dl>}
        {message && <p className="border-t border-rule py-5 text-[15px] leading-relaxed whitespace-pre-wrap text-ink">{message}</p>}
      </div>
    </LinkLanding>
  )
}

const MY_COLLAB = '/influencer/settlement'

export function CollabStarted({ title, store, pct, link, waiting = false }: {
  title: string; store?: string | null; pct?: number; link?: string | null
  /** 매장 승인을 기다리는 중 — 아직 팔려도 소개비가 안 쌓이므로 링크를 먼저 권하지 않는다. */
  waiting?: boolean
}) {
  const [copied, setCopied] = useState(false)
  const showLink = !!link && !waiting
  return (
    <LinkLanding foot={showLink ? (
      <>
        <LandingButton onClick={() => { copyText(link).then(() => setCopied(true), () => toast.error('복사하지 못했어요')) }}>{copied ? '복사됐어요' : '내 링크 복사하기'}</LandingButton>
        <LandingTextLink to={MY_COLLAB}>판매와 소개비 보기</LandingTextLink>
      </>
    ) : <LandingButton to={MY_COLLAB}>판매와 소개비 보기</LandingButton>}>
      <svg viewBox="0 0 24 24" className="ur-ll-pop h-14 w-14 text-brand-text" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />{waiting ? <path d="M12 7.5V12l3 2" /> : <path className="ur-ll-tick" d="M8 12.4l2.8 2.8L16 9.6" />}
      </svg>
      <div className="mt-5">
        <LandingNotice title={title}>{waiting ? '매장이 승인하면 알림으로 알려 드려요' : store ? `${store}, 소개비 ${pct}%` : null}</LandingNotice>
      </div>
      {showLink && <p className="mt-8 border-t border-rule py-5 text-[15px] break-all text-ink">{link}</p>}
    </LinkLanding>
  )
}

/** 못 여는 제안·코드 — 이유와 다음 할 일. */
export function CollabClosed({ title, reason }: { title: string; reason?: string | null }) {
  return (
    <LinkLanding foot={<><LandingButton to="/influencer/discover">소개할 매장 찾기</LandingButton><LandingTextLink to={MY_COLLAB}>내 협업 보기</LandingTextLink></>}>
      <LandingNotice title={title}>{reason}</LandingNotice>
    </LinkLanding>
  )
}
