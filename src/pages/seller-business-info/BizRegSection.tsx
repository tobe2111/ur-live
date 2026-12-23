import { Loader2 } from 'lucide-react'
import DocPhoto from './DocPhoto'

const STATUS = {
  none: null,
  pending: { text: '확인하고 있어요', tone: 'text-tone-warn' },
  verified: { text: '확인됐어요', tone: 'text-tone-ok' },
  rejected: { text: '다시 올려 주세요', tone: 'text-tone-bad' },
} as const

/** 🪪 사업자등록증 — 제목 옆에 지금 상태, 아래에 사진 한 장, 올린 뒤 [제출하기] (2026-12-23 설명 상자 제거). */
export default function BizRegSection({ imageUrl, status, rejectReason, uploading, submitting, onFileChange, onSubmit }: {
  imageUrl: string
  status: 'none' | 'pending' | 'verified' | 'rejected'
  rejectReason: string
  uploading: boolean
  submitting: boolean
  onFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void
  onSubmit: () => void
}) {
  const now = STATUS[status]
  return (
    <section className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[16px] font-semibold text-gray-900">사업자등록증</h2>
        {now && <span className={`text-[13px] font-medium ${now.tone}`}>{now.text}</span>}
      </div>
      {status === 'rejected' && rejectReason && <p className="text-[13px] text-tone-bad">{rejectReason}</p>}
      {/* 확인이 끝난 등록증은 바꾸지 못한다 */}
      <DocPhoto label="사업자등록증" url={imageUrl} busy={uploading} disabled={status === 'verified'} onFile={onFileChange} />
      {status !== 'verified' && imageUrl && (
        <button type="button" onClick={onSubmit} disabled={submitting} className="ur-btn ur-btn-lg ur-btn-primary w-full">
          {submitting && <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />}
          {submitting ? '제출하는 중' : '제출하기'}
        </button>
      )}
    </section>
  )
}
