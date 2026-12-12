/**
 * 🏷️ 상세 표면의 **`<title>` SSOT** (2026-10-14 신설)
 *
 * ## 왜 — 실측 두 건
 *
 * ### ① 숙소 49건: 서버와 클라가 **다른 제목**을 낸다
 * ```
 * 서버(Yeti·카톡)  그랑블루글램핑&펜션 (강원 속초시) - 유어딜
 * 클라(Googlebot)  그랑블루글램핑&펜션 - 유어딜              ← 지역이 없다
 * ```
 * `react-helmet` 이 `<title>` 을 덮으므로 **JS 를 렌더하는 Googlebot 은 지역을 잃는다.**
 * 지역 키워드는 로컬 질의의 핵심인데, 구글 쪽에서만 사라지고 네이버만 받고 있었다.
 * 게다가 **지역 문자열 공식도 두 벌**이었다 — 서버는 `[sido, sigungu].join(' ')`,
 * 클라는 `stayRegionLabel(sido, sigungu, address)`(주소가 있으면 주소 앞 두 토큰).
 *
 * ### ② 교환권 ~135건: 같은 말을 두 번
 * ```
 * 스타벅스 e카드 5만원 교환권 교환권 - 유어딜
 * 교보문고 기프트카드 교환권 10만원권 교환권 - 유어딜
 * 롯데모바일교환권 5만원권 교환권 - 유어딜
 * ```
 * 실측 100건 중 **6건**이 이름에 이미 `교환권` 을 품었는데 서버·클라 둘 다 ` 교환권` 을 덧붙였다
 * (2,260건 추정 ~135건). 이 레포엔 바로 그 규칙의 SSOT(`store-name-dedupe.ts` — *"같은 말을
 * 두 번 안 한다"*)가 있는데 **제목만 그 규칙 밖**이었다.
 * ⚠️ 교환권 상세는 `noindex` 라 **색인 영향은 없다** — 공유 카드 제목·브라우저 탭의 품질 결함이다.
 *
 * ### ③ 이용권 310건: 제목이 **"공동구매"** 라고 말한다 (2026-10-15 대표 승인으로 수리)
 * ```
 * 전  마라샹궈 2인 세트 공동구매 - 신룽푸마라탕 명동점
 * 후  마라샹궈 2인 세트 이용권  - 신룽푸마라탕 명동점
 * ```
 * 그 단어가 **사실이 아니다.** 2026-05-30 에 경제를 **즉시판매 단일가**로 바꿨고(인원 무관),
 * 2026-09-04 대표 확정이 *"마감 개념은 없어"* 다. 그런데 **검색 결과 310건의 제목이 "여러 명이
 * 모여야 하는 것"처럼** 말하고 있었다. 명칭 SSOT(CLAUDE.md)는 이 상품을 **이용권**이라 정한다.
 *
 * 🔴 **"유어딜" 을 접미사로 붙이지 않았다** — 다른 표면은 `… - 유어딜` 로 끝나지만 이 제목은
 *    이미 23~35자(실측)라 사이트 이름을 더하면 검색 결과에서 잘린다. 구글이 사이트 이름을 알아서
 *    붙이므로(`WebSite.name` 을 2026-10-11 에 봇 셸로 배달했다) 꼬리는 **가게 이름**이 더 값지다.
 *    가게 이름이 없으면 그때만 사이트 이름으로 떨어진다(종전과 같다).
 *
 * ⚠️ **같은 말을 두 번 하지 않는다** — 2026-10-15 배포 후 라이브 활성 **359건**을 다시 재니
 *    **55건**이 이름에서 이미 권종을 말하고 있었다:
 *    ```
 *    이용권 포함   2건  1개월 이용권 + 운동복
 *    숙박권       49건  평일 1박 숙박권 (프리미엄 리버뷰 스위트) 이용권   ← 이렇게 나갔다
 *    1주일권/2회권  4건  주중 자유이용 1주일권 이용권 · 주말 클래스 2회권 이용권
 *    ```
 *    첫 판은 `includes('이용권')` 이라 **2건만** 걸러 나머지 53건이 `…권 이용권` 으로 나갔다.
 *    ②(`교환권 교환권`)와 **같은 클래스**인데 글자가 달라서 같은 규칙에 안 걸린 것이다 ⇒
 *    판정을 `KWON_WORD`(권 복합어)로 넓혔다. 라이브 전수 대조에서 **오탐 0건**이다.
 *    🔴 **숙소 49건은 `/pass/:id` 가 정본이 아니다**(2026-10-12 에 canonical 을 `/stays/:id` 로
 *       옮겼고 그쪽 제목은 `stayDetailTitle` 이 만든다) — 검색 색인에서는 통합되므로 이 53건이
 *       고치는 것은 **브라우저 탭·공유 카드·비정본 중복 제목**이다. 정본이 바뀌는 것은 4건이다.
 *       숫자를 "53건 색인 개선" 으로 말하지 말 것.
 *
 * 🏪 **공구 서비스(운영자 몰)의 `공동구매` 는 그대로 둔다** — `/{몰슬러그}` 의 픽업 공구는
 *    *실제로* 여러 명이 모여 사는 것이고 서비스가 다르다(CLAUDE.md 서비스 분리). `worker/index.ts`
 *    의 MALL 메타·`mall-ssr-meta.ts`·`MallHomePage` 는 무접촉이다.
 *
 * ## 규율
 * - **완성된 제목을 돌려준다**(사이트 이름 포함). 클라의 `<SEO title>` 은 `withSiteName` 을
 *   지나는데 그 함수는 *이미 사이트 이름이 들어 있으면 그대로* 돌려주므로 양쪽이 같아진다.
 * - **지역 문자열은 `stayRegionLabel` 하나**(주소 우선 규칙 포함) — 두 공식을 합쳤다.
 * - `교환권` 판정은 **`includes`** 다. `store-name-dedupe` 는 일부러 `startsWith` 인데
 *   (가게명이 꼬리에 든 것은 사람이 쓴 꼬리일 수 있다) 여기는 반대다 — 실측 6건이
 *   `…교환권 10만원권`·`롯데모바일교환권 …` 처럼 **가운데**에 들었고, 그 단어를 또 붙이는 것은
 *   어느 자리든 중복이다.
 */
import { stayRegionShort } from '../stay-address'
import { parseRegionFromAddress } from '../constants/region-slugs'
import { CONSUMER_SITE_NAME } from './consumer-surfaces'

/**
 * 숙소 상세 제목.
 *
 * 🔴 **지역은 `stayRegionShort` 하나** — 주소를 `/region` 과 같은 파서로 읽은 짧은 표기(`강원 양양군`).
 *    🩸 2026-10-18 정정: 종전엔 *"컬럼이 먼저"* 였고 그 근거가 *"라이브 49건 byte-동일"* 이었는데,
 *    그 49건 중 **12건은 컬럼이 주소와 다른 곳을 가리킨다**(`/stays/2887` 제목 `(강원 속초시)` ↔
 *    주소 양양군 · 2719 는 도부터 다르다). 같은 숙소의 화면 주소 줄은 2026-09-14 부터 주소가 이긴다.
 *    짧은 표기끼리라 나머지 37건은 **같은 문자열**이고(실측 37/37), 틀린 12건만 바뀐다.
 */
export function stayDetailTitle(
  name: unknown,
  region: { sido?: string | null; sigungu?: string | null; address?: string | null },
  siteName: string = CONSUMER_SITE_NAME,
): string {
  const n = String(name ?? '').trim()
  const r = stayRegionShort(region?.sido, region?.sigungu, region?.address)
  return `${n}${r ? ` (${r})` : ''} - ${siteName}`
}

/** 교환권 상세 제목. 이름에 이미 `교환권` 이 있으면 **덧붙이지 않는다**. */
export function voucherDetailTitle(name: unknown, siteName: string = CONSUMER_SITE_NAME): string {
  const n = String(name ?? '').trim()
  return `${n.includes('교환권') ? n : `${n} 교환권`} - ${siteName}`
}

/**
 * 이름이 **이미 권종을 말하고 있는가** — `이용권` 접미사를 생략할 판정.
 *
 * 앞 글자가 있는 `…권`(복합어)만 본다. 그래야 이름 한가운데의 `권` 한 글자나
 * 띄어 쓴 `권` 을 권종으로 오해하지 않는다.
 *
 * 🔬 라이브 활성 359건 전수 대조(2026-10-15): **53건**이 이 판정에 걸리고
 *    그 전부가 권종 단어다 — `숙박권` 49 · `1주일권` 3 · `2회권` 1.
 *    권종이 아닌 `…권` 복합어는 **0건**이었다(오탐 없음).
 */
const KWON_WORD = /[가-힣A-Za-z0-9]권/

/**
 * 이용권 상세(`/pass/:id`) 제목. 310건이 이걸 쓴다 — 근거는 머리말 ③.
 *
 * 🔑 꼬리는 **가게 이름**이고, 없을 때만 사이트 이름이다(머리말 🔴).
 * ⚠️ 이름이 이미 권종을 말하면 덧붙이지 않는다(머리말 ⚠️ — 실측 55건).
 */
export function passDetailTitle(
  name: unknown,
  storeName: unknown,
  address?: unknown,
  siteName: string = CONSUMER_SITE_NAME,
): string {
  const n = String(name ?? '').trim()
  const store = String(storeName ?? '').trim()
  // 🩸 `.trim()` 이 붙은 이유: 이름이 비면 `" 이용권 - 가게"`(앞 공백)가 됐다. 라이브 310건은
  //    전부 이름이 있어 안 드러나지만, `<title>` 앞 공백은 그 자체로 흠이고 한 호출이면 막는다.
  const head = (KWON_WORD.test(n) ? n : `${n} 이용권`).trim()
  const region = passTitleRegion(address, `${n} ${store}`)
  return store ? `${head} - ${store}${region ? ` (${region})` : ''}` : `${head}${region ? ` (${region})` : ''} - ${siteName}`
}

/**
 * 🗺️ 2026-12-12 — `/pass` 제목 꼬리의 지역(`서울 강동구`). 라이브 실측(Yeti, sitemap 130건):
 * `입주청소 30평대 (새집증후군 케어) 이용권 - 입주청소` 가 **6건**(강동·강릉·강서·수원·마포·성동),
 * `이사청소 10평대 원룸 이용권 - 입주청소` 가 2건 — 가게 이름이 같은 다른 매장이라 제목이 같았다.
 * 숙소 제목(`stayDetailTitle` — `호텔엔투어 (서울 강남구)`)과 같은 괄호 모양으로 **항상** 붙인다
 * (중복인지는 한 페이지가 알 수 없다). 지역은 주소를 `/region` 과 같은 파서로 읽은 값뿐이다(지어내지 않는다).
 * 이름·가게명이 이미 그 시군구를 말하면(`스포애니 강남` ↔ 강남구) 되풀이하지 않는다.
 */
function passTitleRegion(address: unknown, said: string): string {
  const ref = parseRegionFromAddress(String(address ?? ''))
  if (!ref?.sido) return ''
  if (!ref.sigungu) return said.includes(ref.sido) ? '' : ref.sido
  const stem = ref.sigungu.replace(/(시|군|구)$/, '')
  if (stem.length >= 2 && said.includes(stem)) return ''
  return `${ref.sido} ${ref.sigungu}`
}
