/**
 * 🍽️ 영업신고증 업로드 — 셀러 대시보드 '서류' 탭.
 *
 * 2026-09-16 (대표 *"영업신고증도 사진 크기 문제 없지? 남은거 다 해줘"*).
 *
 * ## 사업자등록증과 무엇이 다른가
 * - **사업자등록증**(`sellers.business_registration_image_url`) = 세무서가 준 것. 현금 정산·원천징수
 *   면제의 근거라 **정산 대상자**를 정한다.
 * - **영업신고증**(이 파일) = 구청이 준 것. *"이 소재지에서 음식을 팔아도 된다"* 를 증명한다.
 *   정산과 무관하고, 대신 **공개 인허가 원장(`store_prospects`)에 관리번호가 실려 있어** 대조가 된다.
 *
 * ## 🚚 저장 자리 — `seller_meta` K-V (sellers ALTER 금지)
 * `sellers` 는 **정확히 100컬럼 = D1 결과셋 한도**다(CLAUDE.md). 새 셀러 메타는 여기로 온다.
 *
 * ⚠️ 키 이름을 `business_license_url` 로 **쓰지 않았다** — 레포 안에서 그 이름은 이미
 * *사업자등록증*을 가리킨다(`suppliers.business_license_url`, `wholesale.routes`, 가입 폼).
 * 같은 이름을 다른 서류에 쓰면 둘이 언제 갈렸는지 아무도 모른다. ⇒ `food_permit_url`.
 *
 * ## 📄 사진 크기 — 거절하지 않고 줄여서 올린다
 * 폰 카메라 원본은 3~8MB 가 예사라 서버 상한(10MB)보다 **압축 전 상한**에 먼저 걸린다.
 * 2026-09-15 에 가입 폼(`BusinessCertUpload`)이 정확히 그 문제로 *"5MB 이하만"* 하고 막아섰고,
 * 사장님이 할 수 있는 일이 없었다. 여기선 처음부터 `compressForDocument`(2MB / 2400px) 를 태운다.
 * 가드: `scripts/mutations/cert-upload-compress.mjs`.
 */
import { useEffect, useState, type ChangeEvent } from 'react'
import api from '@/lib/api'
import { toast } from '@/hooks/useToast'
import { compressForDocument } from '@/lib/image-compress'
import { BUSINESS_CERT_MAX_FILE_BYTES } from '@/shared/upload-limits'
import DocPhoto from '@/pages/seller-business-info/DocPhoto'

/** 서버 상한과 같은 값(SSOT) — 압축 후에도 이걸 넘으면 올려 봐야 413 이다. */
const SERVER_MAX_BYTES = BUSINESS_CERT_MAX_FILE_BYTES

export default function FoodPermitUpload() {
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let alive = true
    api.get('/api/seller/business-info')
      .then((r) => { if (alive) setUrl(r.data?.data?.food_permit_url || '') })
      .catch(() => { /* 없으면 빈칸에서 시작한다 — 조회 실패가 업로드를 막을 이유는 없다 */ })
      .finally(() => { if (alive) setLoaded(true) })
    return () => { alive = false }
  }, [])

  async function save(next: string) {
    try {
      await api.post('/api/seller/food-permit', { url: next })
      setUrl(next)
      toast.success(next ? '영업신고증이 저장됐어요' : '삭제했어요')
    } catch (err: unknown) {
      const ax = err as { response?: { data?: { error?: string } } }
      toast.error(ax.response?.data?.error || '저장에 실패했어요')
    }
  }

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (e.target) e.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) { toast.error('이미지 파일만 올릴 수 있어요 (JPG / PNG / WebP)'); return }
    setBusy(true)
    try {
      // 📄 줄여서 올린다 — 거절이 아니라 압축이 답이다(위 주석 참조)
      const prepared = await compressForDocument(file).catch(() => file)
      if (prepared.size > SERVER_MAX_BYTES) {
        toast.error('이미지가 너무 커요 — 다시 찍거나 다른 사진을 골라주세요')
        return
      }
      const fd = new FormData()
      fd.append('file', prepared)
      const res = await fetch('/api/upload/business-cert', { method: 'POST', body: fd })
      const data = await res.json().catch(() => ({})) as { success?: boolean; error?: string; data?: { url: string } }
      if (data?.success && data.data?.url) await save(data.data.url)
      else toast.error(data?.error || '업로드에 실패했어요')
    } catch {
      toast.error('업로드 중 오류가 발생했어요')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[16px] font-semibold text-gray-900">영업신고증</h2>
        {url ? <button type="button" onClick={() => save('')} className="text-[13px] font-medium text-gray-500">삭제</button>
          : <span className="text-[13px] text-gray-500">선택</span>}
      </div>
      <DocPhoto label="영업신고증" url={url} busy={busy} disabled={!loaded} onFile={onFile} />
    </section>
  )
}
