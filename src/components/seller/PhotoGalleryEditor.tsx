import { useRef, useState } from 'react'
import { uploadSizedImage } from '@/lib/image-sized'
import { useTranslation } from '@/lib/i18n-lite'
import { X } from 'lucide-react'
import { toast } from '@/hooks/useToast'
import api from '@/lib/api'
import { getSellerToken } from '@/lib/seller-auth'
import { prepareImageForUpload, UploadTooLargeError, uploadTooLargeMessage } from '@/lib/prepare-upload'

/** 서버가 준 실패 이유(`{ error: '…' }`) — 없으면 null. */
function uploadFailReason(e: unknown): string | null {
  const msg = (e as { response?: { data?: { error?: unknown } } })?.response?.data?.error
  return typeof msg === 'string' && msg.trim() ? `업로드 실패: ${msg}` : null
}
const injectMotionCss = (id: string, css: string) => { if (typeof document !== 'undefined' && !document.getElementById(id)) document.head.appendChild(Object.assign(document.createElement('style'), { id, textContent: css })) } // 움직임 CSS 를 이 부품이 불러올 때 한 번 꽂는다 — 공유 모듈로 빼면 묶음기가 화면마다 청크를 하나 더 만든다(2026-11-02 실측)
injectMotionCss('ur-m-upload', `.ur-upload-img { transition: filter .45s, opacity .45s; }.ur-uploading { filter: blur(6px) saturate(.6); opacity: .7; }.ur-upload-bar { position: absolute; left: 6px; right: 6px; bottom: 6px; height: 4px; border-radius: 999px; background: rgba(255,255,255,.5); overflow: hidden; }.ur-upload-bar > span { display: block; height: 100%; background: #fff; transition-property: width; transition-timing-function: ease-out; }@media (prefers-reduced-motion: reduce){.ur-upload-img,.ur-upload-bar>span{transition:none!important}}`)

/**
 * 🖼️ **사진 여러 장 편집기** (2026-09-03 대표 *"이용권에 사진 여러 장 올릴 수 있어야하는데
 * 그렇게 안되어있네?"* → 시안 승인 *"응응 그렇게 하자. 상한도 두고"*).
 *
 * ## 왜 없었나
 * 등록 폼이 든 사진 칸은 `image_url` **하나뿐**이었다. 반면 소비자 화면은 진작부터 여러 장을
 * 지원한다 — 홈 카드는 넘겨 보는 캐러셀(서버가 카드당 3장으로 잘라 보낸다), 상세는 2단 갤러리.
 * **보여 줄 자리는 있는데 넣을 자리가 없는** 상태였다.
 *
 * ## 첫 장이 대표다
 * 별도의 "대표 지정" 스위치를 두지 않는다. 순서가 곧 의미다(첫 장 = 카드·검색에 쓰이는 사진).
 * 스위치를 따로 두면 `image_url` 과 배열이 어긋나는 상태가 생기고, 그건 화면마다 다른 사진이
 * 뜨는 사고가 된다.
 *
 * ## 💰 상한이 있는 이유는 트래픽이다
 * 카드 50장이 각자 사진을 전부 받으면 첫 화면 요청이 몇 배가 된다. 서버는 이미 카드당 3장으로
 * 자르고(`sliceCardGallery`), 여기서는 **5장**에서 막는다. 업로드는 클라에서 압축(WebP 1280px)
 * 후 R2 로 올라가고 **주소만** 저장된다 — base64 를 행에 담던 옛 방식으로 돌아가지 말 것
 * (목록 응답·임시저장까지 수백 KB 를 끌고 다녔다).
 *
 * ## 순서 바꾸기는 드래그가 아니라 ←→ 다
 * 시안에는 "끌어서"라고 적었지만, 셀러의 상당수가 폰에서 등록한다. HTML5 드래그는 터치에서
 * 사실상 동작하지 않는다 — 되는 척하는 것보다 되는 걸 준다.
 */
export const PHOTO_MAX = 5

interface Props {
  photos: string[]
  onChange: (next: string[]) => void
  max?: number
  /** 첫 장이 비었을 때 자리에 보일 문구 */
  emptyHint?: string
}

export default function PhotoGalleryEditor({ photos, onChange, max = PHOTO_MAX, emptyHint }: Props) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  // 🎬 2026-11-02 시안 4차 "사진 올리기": 고른 사진을 흐리게 먼저 보여 주고, 올라가면 선명해진다(진행 막대 포함).
  const [previews, setPreviews] = useState<Array<{ url: string; done: boolean }>>([])
  const fileRef = useRef<HTMLInputElement>(null)

  const full = photos.length >= max

  /**
   * 업로드 → 압축 → R2. **실패는 실패로 알린다 — data URL 로 바꿔 넣지 않는다.**
   * 🩸 2026-12-12: 종전엔 "등록은 계속돼야 한다"며 실패한 사진을 data URL 로 칸에 넣었고, 그게 그대로
   *   `products.image_url`·`images` 에 저장됐다. 라이브 `/pass/3123` 은 대표 사진 128KB + 추가 사진 82KB 가
   *   base64 로 행에 들어가 **HTML 이 277KB(같은 틀의 다른 상품 71KB)** 가 됐고, 서버 첫 화면은 data URL
   *   히어로를 못 그려(`detail-ssr-body.ts` 가 data: 면 로더로 폴백) **첫 글자가 1.8~2.7초**(평소 0.5초)였다.
   *   가입 화면(`store-new/upload-photo.ts`)은 같은 이유로 이미 폴백을 뺐다 — 이 부품만 남아 있었다.
   */
  async function addFiles(files: FileList | null) {
    if (!files || files.length === 0) return
    const room = max - photos.length
    if (room <= 0) { toast.error(t('seller.photo.limit', { defaultValue: `사진은 최대 ${max}장까지 올릴 수 있어요` })); return }
    setBusy(true)
    const added: string[] = []
    const picked = Array.from(files).slice(0, room)
    const pv = picked.map((f) => ({ url: URL.createObjectURL(f), done: false }))
    setPreviews(pv)
    const markDone = (i: number) => setPreviews((ps) => ps.map((p, k) => (k === i ? { ...p, done: true } : p)))
    for (const [fi, f] of picked.entries()) {
      // 🖼️ 2026-11-01: 먼저 세 크기로 줄여 올린다(변환 한도 0). 안 되면 아래 종전 경로.
      const sizedUrl = await uploadSizedImage(f, async (fd) => {
        const token = getSellerToken()
        const res = await api.post('/api/upload/image-sized', fd, {
          headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'multipart/form-data' },
        })
        return res.data
      }).catch(() => null)
      if (sizedUrl) { added.push(sizedUrl); markDone(fi); continue }
      let compressed: File
      try {
        // 🗜️ 2026-10-14: 압축 전 5MB 가드 제거 — 판정은 공용 준비 헬퍼(천장 1MB)가 한다.
        compressed = await prepareImageForUpload(f, { size: { maxSizeMB: 0.3, maxWidthOrHeight: 1280 } })
      } catch (e) {
        toast.error(e instanceof UploadTooLargeError ? uploadTooLargeMessage(e) : t('common.uploadFailed', { defaultValue: '업로드 실패' }))
        continue
      }
      try {
        try {
          const fd = new FormData()
          fd.append('file', new File([compressed], 'voucher.webp', { type: compressed.type || 'image/webp' }))
          const token = getSellerToken()
          const res = await api.post('/api/upload/image', fd, {
            headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'multipart/form-data' },
          })
          const url = res.data?.data?.url
          if (!res.data?.success || !url) throw new Error('upload failed')
          added.push(url)
          markDone(fi)
        } catch (e) {
          // 칸을 비운 채 둔다 — 사장님이 다시 올리면 된다(가짜 사진으로 채우면 손님 화면이 느려진다, 위 머리말).
          // 🔎 2026-12-15: 서버가 이유를 주면 그걸 보인다 — "업로드 실패" 한 마디로는 권한(403)·크기(413)·횟수(429)를
          //   구분할 수 없어 에이전시 좌석의 403 이 원인 모른 채 남았다.
          toast.error(uploadFailReason(e) ?? t('common.uploadFailed', { defaultValue: '업로드 실패' }))
        }
      } catch {
        toast.error(t('common.uploadFailed', { defaultValue: '업로드 실패' }))
      }
    }
    setBusy(false)
    window.setTimeout(() => { pv.forEach((p) => URL.revokeObjectURL(p.url)); setPreviews([]) }, 500)
    if (added.length) {
      onChange([...photos, ...added].slice(0, max))
      toast.success(t('common.uploadComplete', { defaultValue: '업로드 완료' }))
    }
  }

  const move = (i: number, delta: number) => {
    const j = i + delta
    if (j < 0 || j >= photos.length) return
    const next = [...photos]
    ;[next[i], next[j]] = [next[j], next[i]]
    onChange(next)
  }
  const remove = (i: number) => onChange(photos.filter((_, k) => k !== i))

  return (
    <div className="space-y-2.5">
      {/* 대표(첫 장) — 크게 */}
      {photos[0] ? (
        <div className="relative inline-block">
          <img
            src={photos[0]}
            alt={t('seller.mealVoucher.mainImage', { defaultValue: '대표 이미지' })}
            className="w-full max-w-[240px] h-48 rounded-lg object-cover border border-gray-200"
            loading="lazy"
            onError={(e) => { (e.target as HTMLImageElement).style.opacity = '0.35' }}
          />
          <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-black/60 text-white text-[10px] font-bold">
            {t('seller.photo.cover', { defaultValue: '대표' })}
          </span>
          <button
            type="button"
            onClick={() => remove(0)}
            aria-label={t('common.removeImage', { defaultValue: '이미지 제거' })}
            className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80" /* dashboard-button-ok — 사진 위 오버레이 컨트롤 */
          ><X className="w-3.5 h-3.5" /></button>
        </div>
      ) : (
        <div className="w-full max-w-[240px] h-48 rounded-lg border border-dashed border-gray-300 bg-gray-50 flex items-center justify-center text-xs text-gray-400 text-center px-4">
          {emptyHint || t('seller.photo.empty', { defaultValue: '사진을 고르면 여기에 보입니다' })}
        </div>
      )}

      {/* 나머지 장 — 썸네일 + 순서/삭제 */}
      {photos.length > 1 && (
        <div className="grid grid-cols-4 gap-2">
          {photos.slice(1).map((url, k) => {
            const i = k + 1
            return (
              <div key={`${url}-${i}`} className="relative aspect-square rounded-lg overflow-hidden border border-gray-200 bg-gray-100">
                <img src={url} alt="" loading="lazy" className="w-full h-full object-cover"
                  onError={(e) => { (e.target as HTMLImageElement).style.opacity = '0.35' }} />
                <button
                  type="button" onClick={() => remove(i)}
                  aria-label={t('common.removeImage', { defaultValue: '이미지 제거' })}
                  className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/60 text-white flex items-center justify-center" /* dashboard-button-ok */
                ><X className="w-3 h-3" /></button>
                <div className="absolute bottom-1 left-1 right-1 flex justify-between">
                  <button type="button" onClick={() => move(i, -1)} aria-label={t('seller.photo.moveLeft', { defaultValue: '앞으로' })}
                    className="w-5 h-5 rounded bg-black/55 text-white text-[10px] leading-none" /* dashboard-button-ok */>←</button>
                  <button type="button" onClick={() => move(i, 1)} aria-label={t('seller.photo.moveRight', { defaultValue: '뒤로' })}
                    className="w-5 h-5 rounded bg-black/55 text-white text-[10px] leading-none" /* dashboard-button-ok */
                    disabled={i === photos.length - 1}>→</button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {previews.length > 0 && (
        <div className="flex gap-2 mb-2" aria-live="polite">
          {previews.map((p) => (
            <div key={p.url} className="relative w-16 h-16 rounded-lg overflow-hidden bg-gray-100">
              <img src={p.url} alt="" className={`ur-upload-img w-full h-full object-cover ${p.done ? '' : 'ur-uploading'}`} />
              <span className="ur-upload-bar" aria-hidden="true">
                <span style={{ width: p.done ? '100%' : '75%', transitionDuration: p.done ? '.2s' : '2s' }} />
              </span>
            </div>
          ))}
        </div>
      )}
      <div className="flex items-center gap-2 flex-wrap">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={full || busy}
          className="px-3 py-2 rounded-lg border border-gray-300 bg-white text-xs font-bold text-gray-800 hover:border-gray-400 disabled:opacity-40"
        >
          {busy
            ? t('seller.photo.uploading', { defaultValue: '올리는 중…' })
            : photos.length === 0
              ? t('seller.photo.pickFile', { defaultValue: '내 파일에서' })
              : t('seller.photo.addMore', { defaultValue: '+ 사진 추가' })}
        </button>
        <span className="text-[11px] text-gray-500">
          {t('seller.photo.count', { defaultValue: `${photos.length} / ${max}장 · 첫 장이 대표 사진이에요` })}
        </span>
        <input ref={fileRef} type="file" accept="image/*" multiple className="hidden"
          onChange={(e) => { void addFiles(e.target.files); e.target.value = '' }} />
      </div>
    </div>
  )
}
