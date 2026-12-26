/**
 * 🧭 **구역 이름 E + PC 1안** (2026-09-28 대표 확정 — "이름 e", "끝까지 해줘")
 *
 * ## 이름 E 가 하는 일
 * 후보 다섯 중 E 는 **2구역(손님)의 큰 제목을 없애는 것**이다. 대칭 이름(파는 쪽/사는 쪽 …)을 찾으려니
 * 두 문제가 생겼었다 — ① "내 쇼핑" 은 그 구역의 절반(소개 수익)을 설명 못 한다 ② 일반 유저에겐
 * 1구역이 없어 2구역 이름이 **혼자 서야** 한다. 덮지 않으면 둘 다 사라진다.
 * ⇒ 읽는 규칙은 하나다: **제목이 붙은 구역이 파는 쪽.**
 *
 * ## 🔴 이 파일이 로케일까지 보는 이유
 * 라벨은 `t(key, { defaultValue })` 라 **코드만 고치면 화면은 안 바뀐다** — `public/locales/ko` 값이
 * 이긴다(CLAUDE.md 가 명시한 함정, 2026-09-01 결제 문구에서 실제로 밟았다). 코드와 ko 로케일을
 * **같이** 고정한다.
 *
 * ⚠️ **못 보는 것**: 실제 렌더 결과(jsdom 엔 레이아웃이 없다). 25px 제목이 두 줄로 접히는지,
 * PC 히어로가 1200px 에서 정말 한 줄인지는 **브라우저 프레임 캡처**가 판정한다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { readCode } from '../helpers/source-text'

const SELLER = readCode('src/pages/user-profile/SellerSection.tsx')
const PAGE = readCode('src/pages/UserProfilePage.tsx')
const ko = JSON.parse(readFileSync('public/locales/ko/translation.json', 'utf8'))

describe('이름 E — 제목이 붙은 구역이 파는 쪽', () => {
  /**
   * 🔁 **2026-09-30 재조준 — 값(24px)이 아니라 *출처*를 잰다.**
   *
   * 대표가 같은 것을 두 번 지적했다(*"투박해"* → *"촌스러워. 무조건 해결"*). 오전 처방이 화면에
   * 안 닿은 이유는 이 제목이 **부품을 안 쓰고 자기 h2 를 손으로 적고 있었기 때문**이다 —
   * 아래 검사가 `text-[24px]` 라는 **값**을 앵커로 쓰는 바람에, 손으로 적는 것 자체를 못 막았다.
   * ⇒ 불변식을 *"크기가 24다"* 에서 *"크기·무게·색이 `SECTION_TITLE_CLS` 한 곳에서 온다"* 로 옮긴다.
   *   그러면 다음에 값이 또 바뀌어도 두 자리가 갈리지 않는다.
   */
  it('판매 구역 제목이 공용 토큰에서 온다 (손으로 적지 않는다)', () => {
    // 🏪 2026-10-31 9번 B안: 판매 구역의 *보이는* 머리는 가게 머리줄이다. '내 가게' 는 읽기 도구용 제목으로만 남는다.
    expect(SELLER).toContain('<h2 className="sr-only">내 가게</h2>')
    expect(SELLER, '크기를 손으로 적었다 — 오전 커밋이 이 제목에 안 닿은 이유가 그것이다')
      .not.toMatch(/text-\[\d+px\][^"]*">내 가게/)
  })

  it('그 토큰이 본문 라벨(12·13·15)과 구별된다', () => {
    const GRAMMAR = readCode('src/pages/user-profile/list-grammar.tsx')
    const m = GRAMMAR.match(/SECTION_TITLE_CLS = '([^']+)'/)
    expect(m, 'SECTION_TITLE_CLS 를 못 찾았다 — 이 검사가 헛돌고 있다').toBeTruthy()
    const px = Number(m![1].match(/text-\[(\d+)px\]/)?.[1])
    expect(px, '본문 제목(15)보다 커야 구역이 갈린다').toBeGreaterThan(15)
    expect(px, '24 로 되돌아가면 대표가 두 번 지적한 그 무게다').toBeLessThanOrEqual(17)
  })

  /**
   * 🔁 2026-09-29 재조준(안 C) — **표시자가 띠·경계선에서 판으로 옮겨갔다.**
   * 안 C 는 모든 구역에 24px 제목을 주므로 *"제목이 붙은 구역이 파는 쪽"* 규칙이 성립하지 않는다.
   * 대신 판(흰 카드 + 파란 사용처리 줄)을 **파는 쪽에만** 둔다. 띠까지 남기면 표면 규칙 ②
   * (*"강조색 하나, 자리 셋"*)도 깨진다 — 이 구역의 파란 자리는 이미 셋이다.
   */
  it('🔵 판은 파는 쪽에만 있다 (표시자가 띠 → 판으로 옮겨갔다)', () => {
    expect(SELLER, '판매 구역에 판이 없다 — 표시자가 사라졌다').toContain('<div className={LIST_PLATE_CLS}>')
    /**
     * 🔁 **2026-10-11 안 5 — 목록이 둘 늘었다(강화).** 확정 시안의 이름 자체가
     *   *"판은 파는 쪽에만"* 이라, PC 의 두 손님 부품도 같은 규칙 아래 들어온다:
     *     · `AccountPcPane` — 프로필 흰 판 카드와 `shadow-lift` 타일 셋이 **실제로 있었다**
     *       (손님 칸에 판이 둘 떠 있어 09-29 규칙을 깨고 있었다).
     *     · `AccountPcBand` — 새로 생긴 머리 띠. 카드가 아니라 **띠**다(hairline 하나).
     *   ⚠️ 티켓 카드(`TicketCard`)는 이 규칙의 대상이 아니다 — 그건 목록 판이 아니라
     *      지갑·결제 완료와 같은 **티켓 은유**(표면 규칙 ④)이고 자기 부품이 모양을 갖는다.
     */
    for (const f of ['ShoppingGroup', 'EarningsGroup', 'SettingsGroup', 'RoleCtaGrid', 'AccountPcPane', 'AccountPcBand']) {
      const src = readCode(`src/pages/user-profile/${f}.tsx`)
      expect(src, `${f} 에 판이 생겼다 — 파는 쪽 표시가 무의미해진다`).not.toMatch(/shadow-lift/)
    }
    /**
     * 🔁 **2026-10-14 PC 마이 B** — PC(lg+)에서는 이 부품들이 **카드**다(대표 *"PC 마이는 B"*).
     *   그 모양은 부품 소스가 아니라 `index.css` 의 `.ur-account-pc .ur-pc-card`(lg 전용)가 입힌다 —
     *   그래서 위 단언(소스에 `shadow-lift` 0)은 **폰** 규칙으로 계속 유효하다. 그 CSS 가 미디어쿼리
     *   밖으로 새면 폰까지 카드가 되므로, 규칙이 lg 블록 안에 있는지를 함께 고정한다.
     */
    const css = readFileSync('src/index.css', 'utf8')
    const at = css.indexOf('.ur-account-pc .ur-pc-card {')
    expect(at, 'PC 카드 규칙이 없다 — B 가 사라졌다').toBeGreaterThan(0)
    const before = css.slice(0, at)
    expect(before.lastIndexOf('@media (min-width: 1024px)'), 'PC 카드 규칙이 lg 미디어쿼리 밖이다 — 폰까지 카드가 된다')
      .toBeGreaterThan(before.lastIndexOf('\n}\n'))
  })

  it('🔴 옛 표시자(띠·경계선)가 되살아나지 않았다 — 둘이 되면 규칙 ②가 깨진다', () => {
    expect(SELLER).not.toMatch(/absolute[^"]*w-\[3px\][^"]*bg-brand/)
    expect(SELLER).not.toMatch(/h-px bg-black\/\[0\.08\]/)
    expect(PAGE).not.toMatch(/h-px bg-black\/\[0\.08\]/)
  })
})

describe('구역 2 — 큰 제목 없이 그룹 라벨 셋', () => {
  const cases: [string, string, string][] = [
    ['src/pages/user-profile/ShoppingGroup.tsx', 'shopping.sectionTitle', '마이 딜'], // 2026-11-02 대표 '마이 딜'
    ['src/pages/user-profile/EarningsGroup.tsx', 'my.earningsGroupTitle', '내가 소개한 것'],
    // 🔁 2026-09-30: `SettingsGroup` 은 접이식이 아니게 되면서 `my.settingsGroupTitle` 줄이 사라졌다
    //   (대표 *"왜 굳이 열고 닫게 해두는거지"*). 그 구역의 검사는 아래 '펼쳐져 있다' 로 옮겼다.
  ]
  for (const [file, key, label] of cases) {
    it(`${label} — 코드의 defaultValue 와 ko 로케일이 **둘 다** 그 값이다`, () => {
      expect(readCode(file)).toContain(`defaultValue: '${label}'`)
      const [a, b] = key.split('.')
      expect(ko[a]?.[b]).toBe(label) // 로케일이 코드를 이긴다 — 여기가 진짜 화면 값이다
    })
  }

  /**
   * 🔁 2026-09-29 — **이 검사는 뒤집혔다.** 대표가 코레일톡 전체메뉴를 보내며 안 C 를 고르면서
   * 09-28 의 '이름 E'(손님 구역엔 큰 제목을 두지 않는다)를 대체했다. 안 C 에서는 **모든 구역**이
   * 24px 제목으로 시작하고, 파는 쪽 표시는 판이 한다(위 검사).
   * ⚠️ 제목을 각자 손으로 적으면 크기가 다시 갈린다 — `SectionTitle` **한 부품**으로만.
   */
  it('🔵 모든 구역이 같은 부품으로 제목을 단다 (손으로 적지 않는다)', () => {
    for (const f of ['ShoppingGroup', 'EarningsGroup', 'SettingsGroup', 'RoleCtaGrid']) {
      const src = readCode(`src/pages/user-profile/${f}.tsx`)
      expect(src, `${f} 에 구역 제목이 없다`).toMatch(/<SectionTitle[\s>]/)
      expect(src, `${f} 이 제목 크기를 손으로 적었다`).not.toMatch(/text-\[2[0-9]px\]/)
    }
    // 🏪 2026-10-31 9번 B안: 판매 구역은 제목 대신 **가게 머리줄**(사진 · 이름 · 가게 보기)로 시작한다.
    expect(SELLER).toMatch(/<StoreThumb[\s\S]{0,80}store\?\.image/)
  })

  /**
   * 🔓 2026-09-30 — 설정 구역은 **펼쳐져 있다**(대표 *"설정 고객지원 이 부분 좀 가시적이지 않아
   * 보는데에 불편해"*). 접이식으로 되돌리면 알림을 끄러 온 사람이 한 번 더 눌러야 한다.
   */
  it('🔓 설정 구역이 접혀 있지 않다 — 내용이 바로 보인다', () => {
    const SET = readCode('src/pages/user-profile/SettingsGroup.tsx')
    expect(SET).toContain('<SectionTitle>설정 · 고객지원</SectionTitle>')
    expect(SET, '접이식으로 되돌아갔다').not.toContain('<FoldRow')
    expect(SET, '펼침 상태를 다시 기억하기 시작했다 = 접혔다는 뜻').not.toContain('useState')
  })
})

describe('PC 1안 — 오늘이 머리', () => {
  it('PC 칸에서 판매가 프로필 카드보다 **먼저** 그려진다', () => {
    const iSell = PAGE.indexOf('<SellerSection state={sellerSeats} />')
    const iPane = PAGE.indexOf('<AccountPcPane')
    expect(iSell).toBeGreaterThan(-1)
    expect(iPane).toBeGreaterThan(-1)
    expect(iSell).toBeLessThan(iPane)
  })

  it('🔴 프로필 카드를 지우지 않았다 — 09-28 "PC가 심플하다" 가 바로 그 실수였다', () => {
    expect(PAGE).toContain('<AccountPcPane')
  })

  /**
   * 🔁 2026-09-29 재조준(안 C): [오늘 | 사용처리] 가로 배치를 걷고 **같은 판 안에 세로로** 쌓았다.
   * "오늘이 머리" 라는 09-28 결정의 내용은 그대로다 — 오늘 숫자가 판의 첫 블록이다.
   */
  /**
   * 🔁 **2026-10-25 재조준(대표 확정 내 가게 안 G)** — 사용처리는 판 **밖 위**의 진한 블루 칸이 됐고,
   *   판의 머리는 `오늘 매출` 줄이다. 지키려던 것은 그대로다: *하루에 가장 많이 누르는 사용처리가 먼저 보이고,
   *   오늘 숫자는 판의 머리에 있다.*
   */
  it('🔵 사용처리가 먼저(판 밖 위), 오늘 숫자는 판 안에 있다', () => {
    const iScan = SELLER.indexOf("enterSeat('/store/scan')")
    const iPlate = SELLER.indexOf('<div className={LIST_PLATE_CLS}>')
    const iToday = SELLER.indexOf('label="매출과 정산"')
    expect(iPlate, '판을 못 찾았다 — 이 검사가 헛돌고 있다').toBeGreaterThan(-1)
    expect(iScan, '사용처리 칸을 못 찾았다').toBeGreaterThan(-1)
    expect(iScan, '사용처리가 판 뒤로 밀렸다').toBeLessThan(iPlate)
    // 🔁 2026-12-26 — 판이 세 줄이 됐다. 하루에 가장 많이 보는 주문이 첫 줄, 오늘 숫자가 든 '매출과 정산' 이 그 다음이다.
    const iOrders = SELLER.indexOf('label="주문"')
    expect(iOrders, '주문 줄이 판 안에 없다').toBeGreaterThan(iPlate)
    expect(iToday, '오늘 숫자 줄이 주문 다음이 아니다').toBeGreaterThan(iOrders)
    expect(SELLER.slice(iOrders + 10, iToday), '둘 사이에 다른 줄이 끼었다').not.toMatch(/label="/)
  })

  // 🔁 2026-12-23 재조준 — PC 는 숫자 한 줄이 여전히 맨 위(머리 띠)다. 폰은 '마이 딜' 목록 맨 앞 줄로 옮겼다(산 것을 한 구역에).
  it('🔴 숫자는 PC 머리 띠(2열 래퍼 밖)와 폰 마이 딜 맨 앞, 두 자리뿐이다', () => {
    const iBand = PAGE.indexOf('<AccountPcBand')
    const iCols = PAGE.indexOf("'ur-account-cols ur-account-cols--split'")
    expect(iBand, 'PC 머리 띠를 못 찾았다').toBeGreaterThan(-1)
    expect(iBand, '머리 띠가 2열 안으로 들어갔다 — 한쪽 칸에만 뜬다').toBeLessThan(iCols)
    expect(PAGE.match(/<MyStats /g)?.length, '숫자 줄이 폰에 두 번 섰거나 사라졌다').toBe(1)
    expect(PAGE).toContain('<ShoppingGroup counts={counts} head={isPc ? undefined : <MyStats voucher={counts.voucher} voucherSoon={counts.voucherSoon} coupon={counts.coupon} />}')
  })

  it('🔴 이 시험이 헛돌지 않는다 — 대상이 실제로 읽혔다', () => {
    expect(SELLER.length).toBeGreaterThan(8000)
    expect(PAGE.length).toBeGreaterThan(5000)
  })
})

/**
 * 🩸 2026-09-28 — **하네스로 눈으로 보고서야 드러난 것 둘.** 코드만 읽어선 안 보였다.
 *   (`node scripts/visual-preview.mjs --route=/user/profile --auth=user --stores=2 --width=1200`)
 *
 * ⚠️ 이 시험들이 **못 막는 것**: 여기서 재는 건 *클래스 문자열*이지 실제 픽셀이 아니다.
 *   jsdom 에는 레이아웃이 없어 "띠가 카드를 덮는가" 를 단위시험으로는 판정할 수 없다.
 *   조판을 바꿀 때는 위 명령으로 **그림을 볼 것**. 이 시험은 *알려진 답으로 되돌아가는 것*만 막는다.
 */
describe('조판 — 하네스 실측으로 잡은 두 결함', () => {
  /**
   * 🔁 2026-09-29(안 C): 띠가 사라져 오프셋 결함이 성립하지 않는다. 그 자리에서 지킬 것은
   * **PC 숫자 카드 넷이 되살아나지 않는 것**이다 — 실측상 그중 셋이 0 이었고 우측 칸의 절반을 먹었다.
   */
  it('🔵 PC 우측 칸에 숫자 카드 넷이 되살아나지 않았다', () => {
    const pane = readCode('src/pages/user-profile/AccountPcPane.tsx')
    expect(pane, 'PC 가 숫자를 다시 큰 카드 넷으로 그린다').not.toMatch(/grid-cols-4/)
    expect(pane, 'PC 가 잔액을 또 조회한다 — 한 화면이 두 번 묻는다').not.toContain('/api/points/balance\'')
  })

  it('🔴 그 짝인 CSS 가 아직 패딩을 지우고 있다 (지워졌다면 띠 오프셋도 다시 판단할 것)', () => {
    // 위 음수 값의 **근거**는 이 규칙이다. 규칙이 사라지면 음수는 근거를 잃는다 —
    // 한쪽만 바뀌면 조용히 어긋나는 짝이라 여기서 함께 잠근다.
    const css = readCode('src/index.css')
    expect(css).toMatch(/\.ur-account-pane \.ur-content-medium \{[^}]*padding-left: 0/s)
  })

  it('🔴 가게 개수는 말줄임에 안 먹힌다 — 이름과 다른 span 이다', () => {
    // 한 span 에 붙여 두면 긴 이름에서 `… 본점 · …` 처럼 **개수부터** 잘린다.
    // 그런데 이 줄이 눌리는 이유가 그 개수다(2곳 이상일 때만 전환 버튼).
    // 🏪 2026-10-31 B안: 개수는 이름 줄이 아니라 **둘째 줄**(판매 중 N개 · 매장 N곳)로 내려갔다 — 이름 말줄임과 아예 다른 줄이다.
    expect(SELLER).toMatch(/truncate">\{blank\(store\?\.name/)
    expect(SELLER).toContain('`매장 ${stores.length}곳`')
    expect(SELLER).not.toContain('{store.name} · {stores.length}곳')
  })

  it('라틴 약어 뒤 조사는 붙여 쓴다', () => {
    // 🔁 2026-09-29(안 C): 사용처리 줄이 평면 행이 되며 문구가 짧아졌다("손님 QR").
    //   지킬 것은 문장 하나가 아니라 **규칙**이므로, 조사가 붙는 자리를 전수로 본다.
    expect(SELLER, 'QR 뒤 조사를 띄어 썼다').not.toMatch(/QR (을|이|로|은|과)\b/)
  })
})
