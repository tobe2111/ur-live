/**
 * ✂️ 운영 화면 군더더기 정리 4차 (2026-12-21 대표 *"다른 운영 화면들도 정리해줘"*)
 *
 * 미리보기(`scripts/visual-preview.mjs --auth=user --seller-lists --stores`)로 8개 화면을 그려 보고 찾은 것:
 * ① 시트 머리가 `주문 관리 · 리뷰 관리` · `매장 관리 · 운영자 관리` — 검색 색인 이름(묶음 · 탭)이 그대로 올라왔다.
 *    전체 도구 목록도 묶음 제목 아래에서 같은 앞 칸을 또 적었고, 맨 위엔 '열어 보면 아는' 설명 세 줄.
 * ② 파트너(협업) — 바로 아래 설명과 같은 말을 하는 안내 상자 · 영어 섞인 '협업 deal' · '인플이 신청' ·
 *    열 때마다 새로 받는데 붙은 [새로고침] · '우대 커미션'(명칭 SSOT 는 소개비 — 2026-11-25).
 * ③ 인플루언서 정산 — '매장 promo 재원 — 유어딜 5%(인프라비)와 무관' 줄. 우리 쪽 회계이고 2026-09-07 결재로 폐기된 원칙이라 사실도 아니었다.
 * ④ 운영자 — 맡기기 안내 두 상자가 각각 3~5줄.
 *
 * ⚠️ 이 시험이 못 막는 것: 새로 생기는 군더더기. 화면이 깔끔한지는 미리보기로 그려서 본다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { tabOnly } from '@/pages/user-profile/seller-section/tool-pages'

const read = (p: string) => readFileSync(p, 'utf8')
const SHEET = read('src/pages/user-profile/seller-section/ToolPageSheet.tsx')
const TOOLS = read('src/pages/user-profile/seller-section/AllToolsSheet.tsx')
const DEALS = read('src/pages/SellerInfluencerDealsPage.tsx')
const CODES = read('src/pages/seller-influencer-deals/CollabCodesSection.tsx')
const INF = read('src/pages/influencer-settlement/DealsAndCodesSection.tsx')
// 머리 주석(경위 기록)은 빼고 본다 — 화면에 나가는 글자만 대상이다.
const COND = read('src/pages/influencer-settlement/ConditionalDealsSection.tsx').replace(/\/\*\*[\s\S]*?\*\//, '')
const OPS = read('src/pages/SellerOperatorsPage.tsx')
const AGENCY = read('src/pages/seller-operators/AgencyLinkCard.tsx')
const KO = JSON.parse(read('public/locales/ko/translation.json')).seller.influencerDeals as Record<string, string>

describe('① 시트 머리·전체 도구 — 화면 이름만', () => {
  it('묶음 · 탭 이름은 마지막 칸만', () => {
    expect(tabOnly('주문 관리 · 리뷰 관리')).toBe('리뷰 관리')
    expect(tabOnly('정산')).toBe('정산')
  })
  it('시트 머리와 전체 도구 목록이 그 함수를 쓴다', () => {
    expect(SHEET).toMatch(/const shownTitle = tabOnly\(/)
    expect(TOOLS).toContain('label: tabOnly(it.label)')
  })
  it('전체 도구 맨 위 설명 세 줄이 없다', () => expect(TOOLS).not.toContain('의 판매 도구예요'))
})

describe('② 파트너(협업) — 같은 말 두 번 · 영어 · 필요 없는 버튼', () => {
  it('안내 상자와 새로고침이 없다', () => {
    expect(DEALS).not.toContain("'seller.influencerDeals.pinNote'")
    expect(DEALS).not.toContain("t('common.refresh'")
  })
  it('사람이 보는 말에 협업 deal · 인플이 · 우대 커미션이 없다(한국어 원문과 기본값 둘 다)', () => {
    const visible = [...Object.values(KO), ...[...DEALS.matchAll(/defaultValue: '([^']*)'/g)].map((m) => m[1])]
    for (const w of ['협업 deal', '인플이', '우대 커미션', '인플 협업']) {
      expect(visible.filter((s) => s.includes(w)), w).toEqual([])
    }
  })
  it('협업 코드 설명은 한 줄 — 인플루언서가 아니라 소개비로 말한다', () => {
    expect(CODES).toContain('그 사람 링크로 팔릴 때마다 정한 % 를 소개비로 줘요')
    expect(CODES).not.toContain('인플루언서에게 코드나 링크를 보내세요')
  })
})

describe('③ 인플루언서 정산 — 우리 쪽 회계를 보이지 않는다', () => {
  it('재원·5% 줄이 없다', () => {
    expect(INF).not.toContain('인프라비')
    expect(INF).not.toContain('매장 promo')
    expect(COND).not.toContain('우대 커미션')
  })
})

describe('④ 운영자 — 맡기기 안내는 한 줄씩', () => {
  it('두 상자 모두 한 줄', () => {
    expect(OPS).toContain('상품·주문을 함께 관리해요. 정산 계좌는 사장님께 남고, 언제든 끊을 수 있어요.')
    expect(AGENCY).toContain('에이전시는 자기가 올린 이용권만 관리해요. 정산은 사장님께 남고, 여러 곳에 맡길 수 있어요.')
    expect(AGENCY).not.toContain('매출도 이용권별로 나뉘어요')
  })
})
