/**
 * 💾 상품 **수정** 화면의 임시저장 (2026-12-14 — 에이전시 신고 *"상품이미지 사진추가에서 새로고침했을 때 다 지워져서
 *   새로 등록해야 해요"*, 대표 *"이것도 수정해줘"*).
 *
 * 등록 화면(`seller-meal-voucher/voucher-form.ts`)은 localStorage 드래프트가 있어서 새로고침을 견딘다.
 * 수정 화면에는 없었다 — 사진을 올려 두고(사진 자체는 이미 저장소에 올라가 있다) **저장 버튼을 누르기 전에**
 * 새로고침하면 폼이 서버 값으로 다시 채워져 방금 넣은 사진이 사라졌다. 에이전시 콘솔은 이 화면을 시트 안
 * 메모리 라우터로 띄우므로 새로고침하면 시트까지 닫힌다.
 *
 * 규칙:
 *   - 서버 값과 **다를 때만** 저장한다(안 고쳤으면 아무것도 남기지 않는다). 다시 같아지면 지운다.
 *   - 다시 열면 서버 값 위에 덮어 보여 주고 한 번 알린다. 저장에 성공하면 지운다.
 *   - 상품·매장(seller_id)별 칸 — 에이전시가 여러 매장을 오가도 섞이지 않는다. 24시간 지난 것은 버린다.
 *   - 저장소가 막힌 브라우저(사생활 모드 등)에서는 조용히 아무것도 안 한다 — 화면은 종전대로 동작한다.
 */
import { useEffect } from 'react'
import { toast } from '@/hooks/useToast'

const PREFIX = 'ur_product_edit_draft_v1'
export const EDIT_DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000

/** 서버에서 받은 폼(비교 기준) — 상품 id 별. */
const serverSnapshot = new Map<string, string>()
/** 이번 화면에서 "불러왔어요" 를 이미 알렸는가 — 다시 받아오기(포커스 복귀 등) 때마다 알리지 않게. */
const announced = new Set<string>()

function keyFor(id: string | number | undefined): string | null {
  if (id == null || String(id) === '') return null
  let seller = ''
  try { seller = localStorage.getItem('seller_id') || '' } catch { /* 저장소 막힘 */ }
  return `${PREFIX}:${seller}:${id}`
}

/**
 * 서버 값을 받은 직후 부른다. 저장해 둔 수정 내용이 있으면 그것을 덮어 돌려준다(없으면 서버 값 그대로).
 */
export function applyEditDraft<T extends object>(id: string | number | undefined, server: T, nowMs: number = Date.now()): T {
  const key = keyFor(id)
  if (!key) return server
  serverSnapshot.set(key, JSON.stringify(server))
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return server
    const d = JSON.parse(raw) as { form?: Partial<T>; savedAt?: number }
    if (!d?.form || typeof d.form !== 'object' || !(nowMs - Number(d.savedAt || 0) < EDIT_DRAFT_MAX_AGE_MS)) {
      localStorage.removeItem(key)
      return server
    }
    const merged = { ...server, ...d.form }
    if (JSON.stringify(merged) === JSON.stringify(server)) return server
    if (!announced.has(key)) {
      announced.add(key)
      toast.success('저장하지 않은 수정 내용을 불러왔어요. 저장을 눌러야 반영돼요.')
    }
    return merged
  } catch { return server }
}

/** 고치는 동안 저장한다(서버 값과 다를 때만). `ready` = 서버 값을 받아 폼을 채운 뒤. */
export function useEditDraftAutosave(id: string | number | undefined, form: object, ready: boolean): void {
  useEffect(() => {
    if (!ready) return
    const key = keyFor(id)
    if (!key || !serverSnapshot.has(key)) return
    const timer = setTimeout(() => {
      try {
        if (JSON.stringify(form) === serverSnapshot.get(key)) localStorage.removeItem(key)
        else localStorage.setItem(key, JSON.stringify({ form, savedAt: Date.now() }))
      } catch { /* 저장소 막힘·용량 초과 — 임시저장만 못 한다 */ }
    }, 300)
    return () => clearTimeout(timer)
  }, [id, form, ready])
}

/** 저장 성공 뒤 — 임시저장을 지운다. */
export function clearEditDraft(id: string | number | undefined): void {
  const key = keyFor(id)
  if (!key) return
  try { localStorage.removeItem(key) } catch { /* noop */ }
  announced.delete(key)
}
