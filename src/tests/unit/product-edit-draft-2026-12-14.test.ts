/**
 * 💾 상품 수정 화면 임시저장 — 2026-12-14
 *
 * 신고(에이전시, 대표 전달): *"상품이미지 - 사진추가에서 새로고침했을 때 다 지워져서 새로 등록해야 해요"*.
 * 수정 화면은 서버 값으로 폼을 다시 채우기만 해서, 저장 전 새로고침이면 방금 올린 사진이 사라졌다.
 *
 * 이 시험이 못 막는 것: 실제 브라우저에서의 새로고침·시트 재오픈 흐름(렌더해서 본다).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { readFileSync } from 'node:fs'

vi.mock('@/hooks/useToast', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
import { renderHook } from '@testing-library/react'
import { applyEditDraft, clearEditDraft, useEditDraftAutosave, EDIT_DRAFT_MAX_AGE_MS } from '@/pages/seller-product-edit/edit-draft'

const server = { name: '휴일도 이용권', photos: ['a.jpg'], image_url: 'a.jpg', price: '28000' }
const KEY = 'ur_product_edit_draft_v1:30:3123'

describe('상품 수정 임시저장', () => {
  beforeEach(() => { localStorage.clear(); localStorage.setItem('seller_id', '30') })

  it('저장해 둔 사진이 있으면 서버 값 위에 덮어 돌려준다', () => {
    localStorage.setItem(KEY, JSON.stringify({ form: { ...server, photos: ['a.jpg', 'b.jpg'] }, savedAt: Date.now() }))
    expect(applyEditDraft('3123', server).photos).toEqual(['a.jpg', 'b.jpg'])
  })
  it('없으면 서버 값 그대로', () => {
    expect(applyEditDraft('3123', server)).toBe(server)
  })
  it('다른 매장(seller_id) 칸은 안 읽는다', () => {
    localStorage.setItem(KEY, JSON.stringify({ form: { ...server, photos: [] }, savedAt: Date.now() }))
    localStorage.setItem('seller_id', '31')
    expect(applyEditDraft('3123', server)).toBe(server)
  })
  it('24시간 지난 것은 버린다', () => {
    localStorage.setItem(KEY, JSON.stringify({ form: { ...server, photos: [] }, savedAt: Date.now() - EDIT_DRAFT_MAX_AGE_MS - 1 }))
    expect(applyEditDraft('3123', server)).toBe(server)
    expect(localStorage.getItem(KEY)).toBeNull()
  })
  it('깨진 값이면 서버 값 그대로', () => {
    localStorage.setItem(KEY, '{not json')
    expect(applyEditDraft('3123', server)).toBe(server)
  })
  it('저장에 성공하면 지운다', () => {
    localStorage.setItem(KEY, JSON.stringify({ form: server, savedAt: Date.now() }))
    clearEditDraft('3123')
    expect(localStorage.getItem(KEY)).toBeNull()
  })
  it('고치는 동안 저장하고, 서버 값으로 되돌리면 지운다', () => {
    vi.useFakeTimers()
    applyEditDraft('3123', server)
    const { rerender } = renderHook(({ f }) => useEditDraftAutosave('3123', f, true), { initialProps: { f: { ...server, photos: ['a.jpg', 'b.jpg'] } } })
    vi.advanceTimersByTime(400)
    expect(JSON.parse(localStorage.getItem(KEY) || '{}').form.photos).toEqual(['a.jpg', 'b.jpg'])
    rerender({ f: { ...server } })
    vi.advanceTimersByTime(400)
    expect(localStorage.getItem(KEY)).toBeNull()
    vi.useRealTimers()
  })
  it('서버 값을 받기 전(ready=false)에는 아무것도 안 쓴다', () => {
    vi.useFakeTimers()
    applyEditDraft('3123', server)
    renderHook(() => useEditDraftAutosave('3123', { ...server, photos: [] }, false))
    vi.advanceTimersByTime(400)
    expect(localStorage.getItem(KEY)).toBeNull()
    vi.useRealTimers()
  })
  it('배선 — 수정 화면이 서버 값을 받을 때 덮고, 고칠 때 저장하고, 저장 성공 때 지운다', () => {
    const p = readFileSync('src/pages/SellerProductEditPage.tsx', 'utf8')
    expect(p).toMatch(/setFormData\(applyEditDraft\(id, \{/)
    expect(p).toMatch(/useEditDraftAutosave\(id, formData,/)
    expect(p).toMatch(/toast\.success\([^\n]*'common\.productUpdated'\)\); clearEditDraft\(id\)/) // 이용권은 '이용권을 고쳤어요'(2026-12-24)
  })
})
