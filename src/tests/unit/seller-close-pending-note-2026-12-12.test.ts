/**
 * 🚪 2026-12-12 — 승인 대기 매장을 닫기 전에 "정상 대기"라는 걸 먼저 말한다.
 *
 * 12-02 새벽 02:01 새 사장님이 카카오로 가입해 매장을 등록하고 첫 이용권을 올린 뒤 02:53 에 스스로 매장을 닫았다
 * (관리자 조치 없음). 새 매장은 항상 `pending` 으로 시작하고(어드민 승인 전엔 손님 화면에 없다) 새벽엔 승인이 안 난다.
 * 닫기 확인창은 그 사실을 한 마디도 하지 않았고, 첫 이용권 완료 화면도 "승인되면" 뒤의 알림을 말하지 않았다.
 *
 * 이 테스트가 지키는 것: (1) 승인 대기 매장의 닫기 확인창에 대기 안내와 [정보] 수정 길이 있다
 * (2) 그 안내는 소유자·pending 에만 붙는다 (3) 첫 이용권 완료 화면이 "안 보이는 건 정상 · 알림" 을 말한다
 * (4) "알림으로 알려 드려요" 는 실제 동작이다 — 승인 알림 함수가 살아 있어야 한다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { stripComments } from '../helpers/source-text'

const src = (p: string) => stripComments(readFileSync(p, 'utf-8'))
const STORES = 'src/pages/SellerStoresPage.tsx'
const DONE = 'src/pages/store-new/FirstVoucherDone.tsx'
const NOTIFY = 'src/features/admin/api/admin-sellers/notify-store-operators.ts'

describe('승인 대기 매장 닫기 전 안내 (2026-12-12)', () => {
  it('닫기 확인창이 승인 대기를 정상이라고 말하고 [정보] 수정 길을 준다', () => {
    const s = src(STORES)
    expect(s).toContain("isOwner && s.status === 'pending'")
    expect(s).toContain('승인을 기다리는 중이라 손님에게 아직 안 보여요')
    expect(s).toContain('[정보]에서 고칠 수 있어요')
    expect(s).toContain("cancelText: '그대로 두기'")
  })

  it('매장 목록의 승인 대기 줄이 알림을 말한다', () => {
    expect(src(STORES)).toContain('승인 대기 (사업자 확인 중) · 승인되면 알림으로 알려 드려요')
  })

  it('첫 이용권 완료 화면이 "안 보이는 건 정상" 을 말한다', () => {
    const d = src(DONE)
    expect(d).toContain('first-voucher-pending-note')
    expect(d).toContain('지금 손님 화면에 안 보이는 건 정상이에요')
  })

  it('"알림으로 알려 드려요" 의 근거 — 승인 시 소유자 알림이 살아 있다', () => {
    const n = src(NOTIFY)
    expect(n).toContain('export async function notifyStoreOperatorsApproved')
    expect(n).toContain("'store_approved'")
  })
})
