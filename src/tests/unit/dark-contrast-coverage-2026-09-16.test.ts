import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { readCode } from '../helpers/source-text'

/**
 * 🕯️ `scripts/check-dark-contrast.mjs` 의 **커버리지**를 고정한다.
 *
 * 그 가드는 브라우저를 띄워 실제 대비를 재므로 PR 게이트가 아니고(느리고 환경에 민감하다),
 * 주기 워크플로(`dark-contrast.yml`)에서만 돈다. 그래서 **목록이 낡아도 아무도 모른다** —
 * 검사는 계속 초록이고, 빠진 화면만 조용히 검사 밖으로 나간다.
 *
 * 🩸 2026-09-16 실측이 정확히 그 상태였다: 목록은 **꺼진 화면**을 재고 있었고
 *    (`/points/charge` = `TOPUP_DISABLED` · `/community-group-buy/new` = `COMMUNITY_PROPOSAL_HIDDEN`),
 *    **이용권을 카드로 사는 유일한 살아 있는 화면 `/pay/widget` 은 목록에 없었다.**
 *    하필 그 화면이 이 가드가 "가장 조심하라"고 적어 둔 구조(`light-island`)를 갖고 있고,
 *    그 방어(전역 `.dark input` 이 토스 이메일 칸을 흰 글자로 덮는 것 차단)는
 *    **한 번도 측정된 적이 없었다.**
 *
 * ⚠️ 이 테스트가 못 하는 것: **실제 대비 측정**(픽셀). 그건 브라우저 가드만 할 수 있다.
 *    여기서 재는 것은 "그 가드가 무엇을 보기로 선언했는가" 하나다.
 */

const GUARD = 'scripts/check-dark-contrast.mjs'

/**
 * `light-island` 는 **주석이 아니라 런타임 클래스**다(tailwind `darkMode` variant 가 안쪽 `dark:`
 * 를 통째로 끄고 전역 라이트 입력 규칙을 `!important` 로 켠다). 그래서 이 클래스를 쓴 화면은
 * **다크에서도 흰 표면**이 되고, 거기 놓인 글자가 밝으면 안 보인다 — 이 가드의 존재 이유 그 자체.
 *
 * ⇒ 이 클래스를 쓰는 소비자 화면은 **반드시 가드 목록에 있어야 한다.**
 *    새 파일이 이 클래스를 쓰면 이 표가 빨간불이 되고, 그때 "어느 경로가 그걸 그리나"를 정한다.
 */
const LIGHT_ISLAND_COVERAGE: Record<string, { by: string; why: string }> = {
  'src/pages/restaurant-map/MapTopBar.tsx': { by: '/map', why: '지도 위 검색창 — 2026-09-03 흰 배경 위 흰 글자(1.1:1) 실사고 자리' },
  'src/pages/restaurant-map/SelectedDealCard.tsx': { by: '/map', why: '지도 타일 위 딜 카드(항상 흰 표면)' },
  'src/pages/TossWidgetPayPage.tsx': { by: '/pay/widget', why: '토스 위젯은 토스가 흰색으로 그린다 — 우리가 테마를 못 바꾼다' },
  'src/pages/pc-home/PcHomePage.tsx': { by: '/', why: '잉크 색면 위 홈 패널' },
  'src/components/home/HomeSections.tsx': { by: '/', why: '같은 홈 패널' },
  'src/pages/pc-home/PcHomeAppBand.tsx': { by: '/', why: '홈 아래 띠의 폰 그림 안쪽(폰 화면은 늘 밝다)' },
  'src/components/home/UrShortsRail.tsx': { by: '/', why: '같은 홈 패널' },
  /**
   * 🎟️ 2026-09-26 — 마이 안 이용권 등록 시트. 안쪽은 **대시보드 위저드를 그대로** 띄우므로
   * (`SellerMealVoucherNewPage embedded`, `dark:` 0개) 섬 안은 라이트로 자기완결이다.
   * ⚠️ **다만 이 가드가 실제로 열지는 못한다** — 시트를 열려면 셀러 좌석과 탭이 필요하고,
   *   `/user/profile` 방문만으로는 거기 못 닿는다. 그래서 여기 등재는 "무엇을 그리는가" 의
   *   기록이지 "측정됐다" 는 뜻이 아니다. 실제 판정은 staging **S-MYSELL-42**(다크로 등록 시트 열기).
   */
  /** 🗺️ 2026-11-02 — 이용권 상세 매장 칸의 지도(`bare`) 위 [카카오맵] 알약. 지도 타일은 다크에서도 밝아 흰 표면 고정. */
  'src/components/RestaurantMiniMap.tsx': { by: '/group-buy/2846', why: '이용권 상세 지도 위 카카오맵 버튼(항상 흰 표면)' },
  'src/components/NaverMiniMap.tsx': { by: '/group-buy/2846', why: '이용권 상세 지도 위 네이버 지도 버튼(항상 흰 표면) — 2026-11-02 외국어 손님용. ⚠️ 측정기는 한국어·키 없음으로 그려 카카오 쪽만 실제로 잰다' },
  'src/pages/user-profile/seller-section/VoucherNewSheet.tsx': { by: '/user/profile', why: '마이 안 등록 시트 — 라이트 고정 대시보드 폼을 담는 섬' },
  /**
   * 🎟️ 2026-10-07 — **스캔받는 QR 부품**(`ScannableQr`). QR 은 테마를 따르는 그림이 아니라
   * **흰 바탕·검정 모듈이 규격**이다. 종전 `QRModal` 이 `dark:bg-[#11141C]` 를 줘서 다크에서
   * QR 둘레가 검정이 됐고(모듈도 검정 → 파인더 패턴 경계가 배경에 녹는다), 그게 섬으로 묶은 이유다.
   * ⚠️ **이 가드가 실제로 열지는 못한다** — QR 은 모달이고, 열려면 **소유한 미사용 이용권**이
   *   필요하다(익명 방문으로는 `/my-vouchers` 가 빈 화면이다). 여기 등재는 "무엇을 그리는가" 의
   *   기록이지 "측정됐다" 는 뜻이 아니다. 실제 판정은 기기에서 다크로 QR 을 열어 보는 것이다.
   */
  /**
   * 🏪 2026-11-03 — 매장 등록 4화면(대표 *"다크모드에서도 다크로"*): 화면은 테마를 따르고 **지도 칸만** 섬이다
   * (카카오 타일은 다크에서도 밝다).
   * ⚠️ 이 가드가 실제로 열지는 못한다 — 둘 다 로그인(첫 이용권은 매장 좌석까지)이 필요하다. 판정은 기기에서 다크로 열어 보는 것.
   */
  'src/pages/store-new/StoreConfirmStep.tsx': { by: '/store/new', why: '② 확인 화면의 카카오맵 칸(타일이 늘 밝다)' },
  // 📮 2026-12-24 — 주소 검색 창은 바닥이 카카오 우편번호 창(늘 흰 iframe)이라 머리까지 밝게 맞춘다. 가드는 이 창을 못 연다(눌러야 뜬다).
  'src/components/address/PostcodeBox.tsx': { by: '/store/new', why: '카카오 우편번호 창 자체 — 늘 밝은 iframe 이라 바닥과 불러오는 글자도 밝은 값' },
  'src/components/address/AddressSearch.tsx': { by: '/store/new', why: '주소 검색 창 — 안이 카카오 우편번호(늘 밝다)라 창 전체를 밝게 고정' },
  'src/components/voucher/ScannableQr.tsx': { by: '/my-vouchers', why: 'QR 은 테마가 아니라 규격 — 둘레가 검정이 되면 스캐너가 경계를 못 찾는다' },

  /**
   * 🗺️ 2026-09-26 — **OUT_OF_SCOPE 에서 옮겨 왔다.** 그 줄은 *"소비자 화면엔 안 뜬다"* 고 적고
   * *"소비자 화면이 이 부품을 쓰게 되면 옮길 것"* 이라고 예고해 뒀는데, 오늘 그 일이 일어났다 —
   * 등록 위저드가 마이 시트 안에서 열리면서 `StoreStep` 의 이 부품이 소비자 경로에 들어왔다.
   * ⚠️ 위와 같은 한계(가드가 시트를 못 연다)가 그대로 적용된다.
   */
  'src/components/KakaoMapPicker.tsx': { by: '/user/profile', why: '마이 등록 시트 1단계(매장 검색) — 그 섬 안에서 함께 뜬다' },
  /**
   * 🪟 2026-09-26 — **범용 도구 시트.** 대시보드 화면 36개를 `SellerLayout` 껍데기만 벗겨
   * (`SellerEmbedProvider`) 마이 시트 안에 그대로 띄운다. 그 화면들은 규칙상 `dark:` 가
   * 금지돼 있어(라이트 고정) 마이 다크에서는 전역 `.dark input`(0,5,1)이 이긴다 — 섬이 필요하다.
   * ⚠️ 위 두 줄과 **같은 한계**: 이 가드는 시트를 열지 못한다(셀러 좌석 + 탭이 필요하다).
   *   여기 등재는 "무엇을 그리는가" 의 기록이고, 실제 판정은 staging **S-MYSELL-63** 이다.
   * ⚠️ 그리고 이 한 줄이 **36개 화면을 덮는다** — 시트가 하나라 섬도 하나다. 화면마다
   *   따로 등재할 일이 생기면 그건 누군가 시트를 복제했다는 뜻이다.
   */
  'src/pages/user-profile/seller-section/FullPage.tsx': { by: '/user/profile', why: '보통 화면 껍데기 — 안이 라이트 고정 화면일 때(`light`) 머리도 같은 색으로 둔다(2026-12-22)' },
  'src/pages/user-profile/seller-section/ToolPageSheet.tsx': { by: '/user/profile', why: '마이 안 범용 도구 시트 — 라이트 고정 대시보드 화면 36개를 담는 섬' },
}

/**
 * 범위 밖 — **소비자 화면이 아니라서** 이 가드가 안 본다. 셀러/어드민 대시보드는 다크 자체가
 * 없고(CLAUDE.md: `dark:` 추가 절대 금지), 그래서 "다크에서 안 보임"이 성립하지 않는다.
 */
const OUT_OF_SCOPE: Record<string, string> = {
  'src/components/seller/StoreRegisterModal.tsx': '셀러 대시보드(/seller/*) 전용 — 라이트 고정이라 다크 대비 개념 없음',
  // 🪟 2026-11-04 `Select` 는 **열렸을 때만**, 그것도 대시보드·light-island 안에서 열렸을 때만 목록에 `light-island` 를 붙인다
  //    (포털이라 래퍼 밖에 그려져 라이트 고정이 안 따라오기 때문). 소비자 다크 화면에서는 붙지 않는다 — 그리는 경로가 없다.
  'src/components/ui/select.tsx': '라이트 고정 래퍼 안에서 연 목록에만 붙인다(포털) — 소비자 다크 화면 경로 없음',
  'src/components/ui/date-input.tsx': '라이트 고정 래퍼 안에서 연 달력·시계에만 붙인다(포털) — select.tsx 와 같은 이유',
  // 🗺️ `KakaoMapPicker` 는 2026-09-26 에 **여기서 LIGHT_ISLAND_COVERAGE 로 옮겼다** —
  //    등록 위저드가 마이 시트 안에서 열리면서 소비자 경로에 들어왔기 때문이다.
  //    (이 줄은 그 이동을 기록으로 남긴다. 되돌리는 일이 생기면 여기로 다시 내릴 것.)
}

describe('dark-contrast 가드 커버리지 (2026-09-16)', () => {
  const guard = readCode(GUARD)

  it('① 가드가 실제로 존재하고 경로 목록을 갖는다', () => {
    expect(guard.length).toBeGreaterThan(1000)
    const routes = [...guard.matchAll(/route:\s*'([^']+)'/g)].map((m) => m[1])
    // 측정 대상 0건이면 통과가 아니라 실패 — 이 레포가 반복해 당한 "헛도는 가드".
    expect(routes.length).toBeGreaterThan(20)
  })

  it('② light-island 를 쓰는 소비자 화면이 전부 가드 목록에 있다', () => {
    const routes = [...guard.matchAll(/route:\s*'([^']+)'/g)].map((m) => m[1])
    for (const [file, { by, why }] of Object.entries(LIGHT_ISLAND_COVERAGE)) {
      const covered = routes.some((r) => r === by || r.startsWith(`${by}?`))
      expect(covered, `${file} 을 그리는 경로 ${by} 가 가드 목록에 없다 (${why})`).toBe(true)
    }
  })

  it('③ light-island 사용처 목록이 실제 소스와 일치한다 (새 사용처는 결정을 강제)', () => {
    // 위 두 표가 낡으면 ②가 헛돈다 — 지키려던 파일이 목록에서 사라져도 초록이기 때문.
    const known = new Set([...Object.keys(LIGHT_ISLAND_COVERAGE), ...Object.keys(OUT_OF_SCOPE)])
    const actual = new Set<string>()
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = `${dir}/${e.name}`
        if (e.isDirectory()) walk(p)
        // ⚠️ **일부러 원시 텍스트로 훑는다**(주석 제거 X). `stripComments` 는 큰 파일에서 문자열·정규식
        //   리터럴을 오판해 가운데를 통째로 날릴 수 있고, 그러면 **진짜 사용처를 놓친다**(조용한 누락).
        //   오탐(주석에만 이름이 있는 파일)은 시끄럽게 빨간불이 나서 그 자리에서 고쳐진다 —
        //   2026-09-26 에 `SellerLayout` 주석이 그렇게 걸렸고, 주석 쪽을 고쳤다.
        else if (/\.tsx?$/.test(e.name) && readFileSync(p, 'utf8').includes('light-island')) actual.add(p)
      }
    }
    for (const root of ['src/pages', 'src/components', 'src/features']) walk(root)
    expect(actual.size, 'light-island 사용처가 0건 — 탐색이 헛돈다(통과 아님)').toBeGreaterThan(0)
    for (const f of actual) {
      expect(known.has(f), `새 light-island 사용처: ${f} — 어느 경로가 그리는지 정해 표에 넣을 것`).toBe(true)
    }
  })

  it('④ 살아 있는 카드결제 화면(/pay/widget)이 목록에 있다', () => {
    // 🩸 이 한 줄이 2026-09-16 에 실제로 빠져 있었다. 이름을 박아 두는 이유는,
    //    "머니 화면을 넣었다"는 일반 문장으로는 **어느 화면이 살아 있는지**를 못 지키기 때문이다.
    expect(guard).toContain('/pay/widget')
  })

  it('⑤ 경로별 "아무것도 안 그려짐 = 실패" 검사가 살아 있다', () => {
    // 합계(measured < 200)만으로는 **한 경로가 통째로 안 그려져도** 초록이다 —
    // 다른 41개가 합계를 채우면 그 경로만 조용히 검사 밖으로 나간다.
    expect(guard).toMatch(/perRoute\.push\(/)
    // 🩸 되돌려-검증이 잡았다: 처음엔 `filter(` 존재만 봤는데, 임계를 `r.n < 0` 으로 바꾸면
    //    (= 영원히 빈 배열) 검사가 통째로 죽는데도 통과했다. **모양이 아니라 값**을 본다.
    // 🔧 2026-09-28 재조준(결재 `dark-contrast-guard-coverage` — *"4번은 모두 고쳐줘"*):
    //   바닥값이 **한 개**여서 "원래 빈 화면"과 "콘텐츠를 못 불러온 화면"을 구분하지 못했다
    //   (유어샵 8개 측정 vs 실제 60개 = 87%가 검사 밖). 이제 **경로별 기대치**(`MIN_TEXTS`)가
    //   앞서고 없는 경로만 종전 바닥값으로 떨어진다. 지키려던 것은 그대로다 —
    //   **임계가 값으로 살아 있을 것**(`r.n < 0` 처럼 죽이면 빨간불).
    expect(guard).toMatch(/const EMPTY_ROUTES = perRoute\.filter\(\(r\) => r\.n < \(MIN_TEXTS\[r\.name\] \?\? EMPTY_FLOOR\)\)/)
    expect(guard).toMatch(/const EMPTY_FLOOR = [1-9]\d*/)
    expect(guard, '경로별 기대치 표가 있어야 한다').toMatch(/const MIN_TEXTS = \{/)

    /**
     * 🩸 그리고 그 엄격함이 **flake 를 만들었다**(같은 날 실측): `npm run build` 직후에 돌리면
     *   `/cart`·`/checkout`·`/payment/success` 셋이 "안 그려짐"으로 빨간불이었는데, 같은 dist 를
     *   단독으로 다시 재니 48경로 1,467텍스트 0건으로 멀쩡했다. CI 가 정확히 그 순서(빌드→측정)로 돈다.
     *   ⇒ 무르게 되돌리는 대신 **바닥을 밑돈 경로만 한 번 더 길게** 재고 그래도 밑돌면 실패로 본다.
     *     이 재시도가 사라지면 가드가 간헐적으로 빨개져 결국 아무도 안 믿게 된다.
     */
    expect(guard, '바닥 미달 경로 재시도가 없다 — 빌드 직후 실행에서 간헐 실패한다').toMatch(/if \(\(res\.measured \|\| 0\) < EMPTY_FLOOR\)/)
    expect(guard, '재시도가 더 길게 기다리지 않으면 같은 결과만 두 번 얻는다').toMatch(/waitForTimeout\(9000\)/)
    // 판정 뒤에 반드시 종료해야 한다(로그만 찍고 통과하면 검사가 아니다).
    const blk = guard.slice(guard.indexOf('const EMPTY_ROUTES'))
    expect(blk.slice(0, 600)).toContain('process.exit(1)')
  })

  it('⑦ 서버 데이터가 있어야 그려지는 머니 화면은 API 스텁을 단다', () => {
    // 🩸 2026-09-16 실측: `/cart` 4개 · `/checkout` 3개 · `/payment/success` 4개뿐이었다.
    //    그려지던 것은 전부 **빈 상태/에러 카드**("장바구니가 비어있습니다" · "결제 승인 실패")였다.
    //    즉 이 가드가 "가장 실패 비용이 크다"고 적어 둔 화면들이, 존재한 이래 한 번도
    //    **상품·금액·결제 버튼**을 재 본 적이 없다. localStorage 로는 못 고친다 —
    //    진실이 `GET /api/cart` · `POST /api/payments/confirm` 이기 때문.
    expect(guard).toMatch(/const CART_API = \{/)
    expect(guard).toMatch(/const PAY_CONFIRM_API = \{/)
    // 스텁을 **실제로 붙였는가** — 선언만 있고 배선이 없으면 화면은 도로 빈 상태다.
    for (const r of ['/cart', '/checkout']) {
      const line = guard.split('\n').find((l) => l.includes(`route: '${r}'`))
      expect(line, `${r} 항목이 없다`).toBeTruthy()
      expect(line, `${r} 에 api 스텁 미배선 — 빈 장바구니만 재게 된다`).toContain('api: CART_API')
    }
    expect(guard).toContain('api: PAY_CONFIRM_API')
    // 결제 완료는 쿼리(paymentKey·orderId·amount)가 없으면 스텁이 있어도 조기 에러로 빠진다.
    expect(guard).toMatch(/\/payment\/success\?paymentKey=[^'"]*orderId=[^'"]*amount=/)
    // 인터셉터가 그 표를 읽는가 — 표만 있고 fulfill 이 없으면 정적 서버의 index.html 이 간다.
    expect(guard).toMatch(/R\.api && R\.api\[/)
    expect(guard).toMatch(/r\.fulfill\(\{ status: 200, contentType: 'application\/json'/)
  })

  it('⑦-2 라이브에서 받아 적은 픽스처가 실제로 배선돼 있다', () => {
    /**
     * 🩸 2026-09-28 — 위 ⑦ 은 **경로 전용 스텁**(`R.api`)만 봤다. 그래서 목록 화면을 채우는
     *   라이브 픽스처 배선을 통째로 지워도 **초록이었다**(주입 검증이 잡았다).
     *   그 배선이 죽으면 홈·교환권·동네딜이 도로 빈 껍데기가 되고, 가드는 다시
     *   "헤더 몇 줄"을 재며 0건을 보고한다 — 이 가드가 고치려던 바로 그 상태다.
     */
    expect(guard, '픽스처 파일을 읽어야 한다').toMatch(/scripts\/fixtures\/dark-contrast-api\.json/)
    // 쿼리까지 같은 것 → pathname 만 같은 것, **두 단계 모두** 살아 있어야 한다.
    // (숙소 `check_in` 처럼 날짜가 매일 바뀌는 쿼리는 pathname 폴백이 없으면 못 찾는다.)
    expect(guard, '정확 일치 조회').toMatch(/API_FIXTURES\[p \+ url\.search\]/)
    expect(guard, 'pathname 폴백').toMatch(/API_BY_PATH\[p\]/)
    expect(guard, '폴백 표를 만든다').toMatch(/const API_BY_PATH = /)
  })

  it('⑦-3 픽스처 파일이 실물이고 목록 화면을 채울 만큼 있다', () => {
    // 파일이 비면 배선이 살아 있어도 화면은 안 그려진다 — "있음"이 아니라 "쓸모 있음"을 본다.
    const raw = readFileSync('scripts/fixtures/dark-contrast-api.json', 'utf-8')
    const fx = JSON.parse(raw) as Record<string, unknown>
    const keys = Object.keys(fx)
    expect(keys.length, '엔드포인트가 너무 적다').toBeGreaterThanOrEqual(20)
    // 목록이 그려지려면 이 셋은 반드시 있어야 한다(홈·교환권·유어샵).
    expect(keys.some((k) => k.startsWith('/api/sections')), '홈 섹션').toBe(true)
    expect(keys.some((k) => k.startsWith('/api/products?')), '교환권 목록').toBe(true)
    expect(keys.some((k) => k.startsWith('/api/curator/')), '유어샵').toBe(true)
  })

  it('⑥ 전체 측정 하한(헛도는 측정기 차단)이 살아 있다', () => {
    expect(guard).toMatch(/measured < \d{3}/)
    const blk = guard.slice(guard.indexOf('if (measured <'))
    expect(blk.slice(0, 400)).toContain('process.exit(1)')
  })

  /**
   * 🕯️ 2026-09-16 (b) — **입력을 가진 소비자 화면이 목록 밖에 있으면 "괜찮다"가 아니라 "모른다"다.**
   *
   * 전역 `.dark input`(특이도 0,5,1)이 요소의 `text-gray-900`(0,1,0)을 **언제나** 이기므로,
   * 입력 화면은 이 클래스의 진앙이다. 실제로 이 목록을 늘린 그날 `/influencer/settlement` 에서
   * **선택된 칸의 글자가 흰 판 위 흰 글자(1.07:1)** 로 나왔다 — 되다 만 팔레트 이행이 원인이었고
   * 안 재는 동안엔 아무도 몰랐다.
   *
   * ⚠️ 이 표가 못 보는 것: **모달 뒤에 있는 입력**. 경로가 목록에 있어도 폼이 안 열리면 0건이다
   *   (`/mypage/addresses` 의 9개가 정확히 그랬다) — 그래서 `open` 을 함께 검사한다.
   */
  it('⑧ 입력을 가진 소비자 화면이 목록에 있다 — 모달 뒤 폼은 open 까지', () => {
    const routes = [...guard.matchAll(/route:\s*'([^']+)'/g)].map((m) => m[1])
    const has = (base: string) => routes.some((r) => r === base || r.startsWith(`${base}?`))
    for (const [base, why] of Object.entries({
      '/influencer/settlement': '송금 방식·계좌 입력 5개 — 여기서 1.07:1 실측이 나왔다',
      '/influencer/discover': '검색 입력 2개',
      '/vouchers/2192': '교환권 상세 수량·옵션 입력 2개',
      '/v/GUARD-TEST-CODE': '교환권 확인 코드 입력 2개',
      '/store/stats/2846': '매장 통계 기간 입력 2개',
    })) expect(has(base), `${base} 가 가드 목록에 없다 (${why})`).toBe(true)

    // 🩸 `/mypage/addresses` 는 **이미 목록에 있었는데도** 입력 9개가 통째로 안 재지고 있었다 —
    //   폼이 모달 뒤라 닫힌 화면만 쟀기 때문. 경로 존재만으로는 부족하다는 증거라 따로 못 박는다.
    const addr = guard.split('\n').filter((l) => l.includes("route: '/mypage/addresses'"))
    expect(addr.length, '/mypage/addresses 항목이 없다').toBeGreaterThan(0)
    expect(addr.some((l) => l.includes('open:')), '배송지 추가 폼을 여는 줄이 없다 — 닫힌 목록만 재게 된다').toBe(true)
    expect(guard).toContain('data-testid="address-add"')
  })

  /**
   * 🩸 2026-09-16 (두 번째) — **같은 실수를 한 층 위에서 또 했다.**
   *
   * 워크플로 자신의 주석이 *"목록에 넣는 것만으로는 부족하고 **언제 도는가**도 맞아야 한다"* 고
   * 적어 뒀는데, 그날 입력 화면 6곳을 ROUTES 에 넣으면서 **그 파일들을 `paths:` 에 안 넣었다.**
   * 그러면 누가 `InfluencerSettlementPage.tsx` 를 고쳐도 이 검사는 안 돈다 — 하필 그 파일에서
   * 1.07:1(흰 판 위 흰 글자)이 나왔는데도. 목록은 늘었는데 **도는 조건은 안 늘었다.**
   *
   * ⚠️ 이 검사가 못 하는 것: 경로 → 파일 매핑은 기계로 못 푼다(`/vouchers/2192` 가 어느 컴포넌트를
   *   그리는지 정적으로 단정할 수 없다). 그래서 **이번에 넣은 파일 이름만** 못 박는다 —
   *   다음에 ROUTES 를 늘리는 세션은 이 표에도 한 줄 더할 것.
   */
  it('⑩ 새로 재기 시작한 화면의 파일이 워크플로 paths 에도 있다 — 목록만 늘면 안 돈다', () => {
    const wf = readFileSync('.github/workflows/dark-contrast.yml', 'utf8')
    for (const f of [
      'src/pages/InfluencerSettlementPage.tsx',
      'src/pages/curator-page/LinkshopPinPicker.tsx',
      'src/pages/AddressManagementPage.tsx',
      'src/pages/VoucherDetailPage.tsx',
      'src/pages/VoucherVerifyPage.tsx',
      'src/pages/StoreStatsPage.tsx',
    ]) expect(wf, `${f} 가 dark-contrast.yml 의 paths 에 없다 — 그 파일을 고쳐도 검사가 안 돈다`).toContain(f)
  })

  it('⑨ open 이 여러 단계를 받는다 — 2단 깊이 모달을 못 연다고 포기하지 않게', () => {
    // 배송지 폼처럼 [고르기 모달 → 새로 추가] 2단인 입력이 있다. 문자열 하나만 받으면
    // 그 화면은 영원히 "못 잰다"로 남는다.
    expect(guard).toMatch(/Array\.isArray\(R\.open\)/)
  })
})
