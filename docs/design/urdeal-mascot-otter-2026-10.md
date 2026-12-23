# 유어딜 마스코트: 수달 "유달이" (2026-10-06)

> 상태: **캐릭터 완전 확정 (2026-10-07 대표 "이거 너무 좋다 … 이거로 완전 픽스")** — 기준 원본은
> `docs/design/assets/mascot/otter-turnaround-master.png`(정면·3/4·측면·3/4 뒤·뒤). 이 그림이 SSOT 다.
> 앞서 만든 접점 포즈 4종(점토 질감)은 이 기준과 질감·비율이 달라 **재생성 대상**. 이름 **유달이(가칭)**. KIPRIS 미정.
> **외부 3D 제작 의뢰는 하지 않는다**(2026-10-07 대표 *"의뢰는 따로 안할거야. 너한테 계속 요청할거야"*) — 추가 포즈·표정·영상용 그림은 세션이 생성한다.
> **화면 구현 시작**(2026-10-07) — 아래 "✅ 구현 1차".

## 결정 흐름 (대표 발언 그대로)

1. *"우리 유어딜에 트레이드마크로 동물을 하나 넣을까 해. 어떤 동물이 좋을까?"* → 까치 / 수달 비교
2. *"수달이 좋긴 한데 수달 퀄리티 더 높게 하면 좋겠다. 지금은 곰 같기도 하고?"*
3. 손그림 SVG 시안 전부 → *"너무 별로다 모두.."* ⇒ AI 이미지 생성으로 방향 탐색 (선택지 1번)
4. 참고 사진(아기 수달, 유튜브 쇼츠 캡처) → *"되게 애기스러운 느낌으로"*
5. 현재: *"4. 3D 피규어형 이거 꽤 마음에 들어 일단"*

## 현재 기준안: 3D 피규어형

말랑한 점토/비닐 장난감 질감의 아기 수달. 큰 머리(아기 비율), 크림색 얼굴 마스크, 큰 광택 눈,
옆에 붙은 작은 귀, 볼 터치, **브랜드 블루(#1C69EF) 스카프**, 파란 줄이 들어간 흰 이용권.

생성 프롬프트(Figma AI · gemini-3.1-flash-image, 1536×1024):

```
3D rendered designer toy figure of a cute baby river otter mascot, soft matte clay / vinyl
material, chibi proportions with big head, brown fur, cream face mask, glossy big eyes,
small side ears, rosy cheeks, bright blue (#1C69EF) neckerchief, holding a small white
ticket with a blue band. Soft studio lighting, pastel off-white background, three poses:
standing and waving, sitting holding the ticket, floating on a small blue water ripple.
High quality, Pixar-like charm, no text.
```

⚠️ 생성 이미지 URL 은 2026-10-13 경 만료된다(Figma MCP 자산). 이 환경에서는 figma.com
다운로드가 막혀 레포에 원본을 못 넣었다 → **대표가 로컬에 저장해 `docs/design/assets/` 에 올릴 것.**

## 함께 정한 원칙 (어떤 스타일이든 공통)

- **곰처럼 안 보이게**: 귀는 정수리가 아니라 눈 높이 옆에 작게 · 머리는 납작하고 넓게 ·
  볼록한 수염 패드 두 개 · 크림색 턱받이.
- **브랜드 연결**: 파랑은 스카프·물결·이용권 밴드가 맡는다. 갈색은 캐릭터 안에서만.
- **해달 습성(배 위에 돌·손잡고 자기)은 쉬는 장면에만** — 정체성은 "동네 하천에 돌아온 수달".

## 사용 자리 (시안 캔버스 "어디에 쓰고 어디에 안 쓰나")

| 쓴다 | 안 쓴다 |
|---|---|
| 로딩 · 빈 화면 · 결제 완료 · 지도 내 위치 · 404/오류 · 카톡 공유 카드 · 앱 아이콘 | 토스 결제 위젯(잠금 파일) · 가격/할인율 옆 · 목록 카드마다 · 환불/경고 안내 · 셀러/어드민/도매몰 |

한 화면에 한 마리. 말풍선 대사 없이 자세·표정으로만.

## 디테일 요청 (2026-10-06 대표)

*"흰 콧수염이 난 형태도 궁금하고, 눈 살짝 위까지? 눈썹부분?까지 무늬가 하얗네."*
→ 흰 수염 강조 + 크림 마스크가 눈 위 눈썹 무늬까지 올라간 버전. Figma AI 크레딧 한도로 미생성.

## 접점 포즈 4종 (2026-10-07 생성 — 외부 피드백 반영)

피드백: *"QR 내미는 수달(매장 스티커), 지갑에 쌓아둔 수달(내 이용권), 도장 찍힌 수달(사용 완료),
하이파이브(정산 완료). 접점이 많은 서비스라 이게 실무적으로 중요해요"*

흰 눈썹 무늬·흰 수염·블루 스카프 반영. URL 은 2026-10-14 경 만료 → 대표 로컬 저장 필요.

| 포즈 | 쓰는 자리 | 보는 사람 | 생성 이미지 |
|---|---|---|---|
| QR 내미는 수달 | 매장 계산대 스티커·포스터, 사장님 "이용권 사용 처리" | 손님·직원 | https://www.figma.com/api/mcp/asset/ab0aafaa-7779-412f-ad88-652a564d099f.png |
| 지갑에 쌓아둔 수달 | 내 이용권(지갑), 결제 완료 "지갑에 담겼어요" | 손님 | https://www.figma.com/api/mcp/asset/c605557e-0b9c-473f-a4c6-4b13a9272896.png |
| 도장 찍힌 수달 | 이용권 사용 완료 화면·알림 | 손님 | https://www.figma.com/api/mcp/asset/35de6adb-920f-40bf-b078-7d0c7207515c.png |
| 하이파이브 수달 | 정산 완료 알림(카톡·푸시)·정산 완료 화면 | 사장님 | https://www.figma.com/api/mcp/asset/b4057ce9-1cbd-4a8e-8507-7bc7e3a3f329.png |

⚠️ 하이파이브는 셀러 쪽 장면이라 "셀러 화면엔 마스코트 없음" 원칙의 예외 — 정산 완료 한 곳만 허용 제안(대표 결정 대기).

화면 시안(캔버스 "확정 캐릭터: 접점 4곳 화면 시안"): 매장 스티커 · 내 이용권 요약 카드 · 사용 완료 · 정산 완료 알림.

## ⭐ 기준 원본 (SSOT) — 2026-10-07 확정

대표: *"이거 너무 좋다. 전이랑 다르긴 한데 이거로 완전 픽스할 수 있어?"*

| 파일 | 용도 |
|---|---|
| `assets/mascot/otter-turnaround-master.png` | 원본(회색 배경) — 모든 생성·의뢰의 기준 |
| `assets/mascot/otter-turnaround-transparent.png` | 같은 그림 투명 배경 |
| `assets/mascot/otter-view-front.png` · `-three-quarter-front` · `-side` · `-three-quarter-back` · `-back` | 방향별 투명 PNG (영상 도구 참조 이미지로 바로 넣는다) |

방향별 분리는 직선 자르기 대신 알파 연결 성분 단위(수염·꼬리가 옆 칸과 겹쳐 직선은 조각이 섞였다).

**확정 디자인의 특징 (이전 점토 버전과 다른 점)**
- 질감: 점토가 아니라 **보송한 봉제인형 같은 짧은 털**
- 비율: 머리가 몸 전체의 약 45%, 짧고 통통한 몸, 짧은 팔다리
- 얼굴: 아주 큰 동그란 갈색 눈(하이라이트 2개) · 연한 크림색 눈썹 두 개 · 작은 분홍 코 · 작은 미소 · 볼 터치
- 크림색: 볼·주둥이·턱에서 가슴을 지나 배 전체의 큰 타원까지
- 귀: 머리 옆 눈 높이에 작고 둥글게, 안쪽이 조금 어둡다
- 꼬리: 굵고 긴 수달 꼬리 · 발바닥 무늬 없이 둥근 발
- 스카프: 브랜드 블루(#1C69EF) 반다나, 앞에서 매듭 · 뒤에서는 삼각형만

## 접점 포즈 4종 v2 — 확정 디자인 기준 재생성 (2026-10-07)

대표: *"털 색상 다른 것 같은데? 얼굴도 가로로 길어진 것 같기도 하고? 신중하게 만들어줘."*
기준 원본에서 **측정한 값**을 문구에 넣었다: 털 #AA7A5A(밝은 카라멜) · 크림 #DDC9B7 · 머리 = 전체 키의 약 절반 ·
머리 가로:세로 ≈ 1.1:1(넓은 타원 금지). 아래 "캐릭터 설정서" 문구에 이 수치를 함께 쓴다.

측정 결과(갈색 화소 평균): 기준 **#9F7559** · v1 #8A6148~#91654D(어두움) · **v2 #9B6F52~#A47759**(기준과 일치).
v2 생성본 URL(2026-10-14 경 만료): qr `7fabbfb4-…` · wallet `1825fe77-…` · stamp `19978e8a-…` · highfive `2e66b4f5-…`
(전체 URL 은 https://www.figma.com/api/mcp/asset/<id>.png). 원본을 받으면 누끼 후 `assets/mascot/` 의 v1 파일을 교체한다.

페이지 적용 시안(캔버스 "확정 수달: 유어딜 페이지 적용 시안 10곳"): 로딩 · 이용권 사용(QR) · 사용 완료 · 결제 완료 ·
내 이용권 · 빈 화면 · 404 · 첫 가입 환영 · 사장님 정산 알림 · 매장 스티커.
⚠️ 구현 시 잠금: 결제 완료(`PaymentSuccessPage` Toss 잠금) · 로딩(`BrandLoader` 로더 연속성 가드) → 각각 별도 승인.

## ⭐ 표정 시트 확정 (2026-10-07 대표 *"너무 잘 만들었어 완벽해"*)

원본: `assets/mascot/otter-expressions-master.png` · 표정별 투명 PNG `assets/mascot/otter-face-<이름>.png`:

| 파일 | 표정 | 쓰는 자리 |
|---|---|---|
| `neutral` | 기본 미소 | 기본 얼굴, 지도 내 위치, 앱 아이콘 후보 |
| `happy` | 눈 감고 웃음 | 사용 완료, 리뷰 작성 완료 |
| `excited` | 반짝이는 눈, 활짝 | 결제 완료, 첫 가입 환영 |
| `surprised` | 놀람 | 404 |
| `curious` | 갸웃 | 빈 화면, 검색 결과 없음 |
| `sleepy` | 졸림 | 점검 중, 오래 기다림 |
| `sorry` | 미안 | 연결 오류, 실패 |
| `wink` | 윙크 | 친구 초대, 이벤트 |

3D 제작 의뢰서의 표정 블렌드셰이프 8종은 이 시트를 기준으로 한다.

## 장면용 포즈 3종 · 모션 · 표정 시트 (2026-10-07)

대표: *"빈 화면, 연결 오류, 로딩에서는 다른 이미지가 필요하겠는데? 그리고 움직이는 모션도 만들 수 있어?"*

| 장면 | 포즈 | 생성본(2026-10-14 경 만료) |
|---|---|---|
| 빈 화면 | 빈 파란 지갑 들여다보며 갸웃 | `c8ac4751-6c16-4460-a749-fdccf3dab94c` |
| 연결 오류 | 빠진 케이블 양 끝 들고 땀 한 방울 | `6ee48765-64c3-4d7f-ae9f-5e6a7e9e756a` |
| 로딩 | 이용권 들고 오른쪽으로 달리기 | `b0f0f7db-bac3-4d82-a103-8df941540df4` |
| 표정 시트 8종 | 기본·웃음·신남·놀람·갸웃·졸림·미안·윙크 | `5f640b8f-0610-4dd6-ab1f-52b990a85161` |

(전체 URL: https://www.figma.com/api/mcp/asset/<id>.png) 표정 시트 1차(gemini)는 얼굴이 길어 폐기, 이번은 측정값 문구로 재생성.

**모션 (시안에 적용 — 캔버스 "페이지 적용 시안 10곳" ①⑥⑦)**: 이미지 한 장을 CSS 로 움직이는 방식.
로딩 = 통통 튀기 + 그림자 0.7초 반복 · 빈 화면 = 3초마다 갸웃 · 연결 오류 = 좌우 흔들흔들.
`prefers-reduced-motion` 이면 정지. 팔다리가 실제로 움직이는 애니메이션은 AI 영상 또는 3D 리깅본이 필요.

**AI 영상(Figma Weave)**: 대표가 Weave 에 Figma 계정 연결 완료(10-07). 그러나 Listing 팀이 **무료 Starter 플랜이라
영상 모델이 막혀 있다**("Video models are only available on paid plans"). 사용 가능 모델(유료 시): Kling Video ~35 ·
Kling 3 ~82 · Veo 3.1 이미지→영상 ~90 · Kling Motion Control ~164(실사 동작 영상을 수달이 따라 함 — 릴스 전략과 직결).
대표: *"일단 영상 말고"* → 보류.

## 이름 — **"유달이" 가확정** (2026-10-07 대표 *"유달이로 하자 일단은. 변경될 수도 있어"*)

가칭이다. 외부 공개·상표 출원 전에 대표 재확인 + KIPRIS 검색. 코드·파일명에는 아직 이름을 박지 않는다(`otter-*` 유지) — 바뀌면 문서만 고치면 되게.

후보 기록:

| 이름 | 뜻 | 메모 |
|---|---|---|
| **유달이** (추천) | 유어딜 + 수달 | 서비스와 동물이 한 이름에. 목포 "유달산"과 소리가 같음 |
| **딜달이** | 딜 + 수달 | 서비스 성격이 드러남. 발음이 약간 꼬임 |
| 달이 | 수달의 "달" | 가장 짧지만 흔해서 상표로 지키기 어려움 |
| 오딜 | Otter + Deal | 영문·해외용 |
| 딜리 | Deal + 애칭 | 배달 서비스처럼 들릴 수 있음 |
| 모아 | 이용권을 "모아" | 수달과 연결이 약함 |

확정 전 KIPRIS 동일 상품류 검색 필요.

## 화면 배치 계획 (우선순위)

- **1순위(핵심 순간)**: 결제 완료 · 이용권 사용 화면(QR) · 사용 완료 · 매장 스티커
- **2순위(빈 화면)**: 이용권 0장 · 검색 결과 없음 · 찜 0개 · 404 · 연결 오류
- **3순위(관계)**: 첫 가입 환영 · 리뷰 작성 완료 · 친구 초대·공유 카드(OG) · 사장님 정산 완료 알림 · 입점 승인 알림
- **안 씀**: 결제 위젯 안 · 가격·할인율 옆 · 목록 카드마다 · 환불·사용 불가 안내 · 셀러 대시보드·어드민·도매몰(정산 알림만 예외 결정 대기)
- 구현 잠금: 결제 완료(`PaymentSuccessPage`, Toss 잠금) · 로딩(`BrandLoader`, 로더 연속성 가드) → 각각 별도 승인

## ✅ 구현 1차 — 표정 얼굴로 빈 화면·오류·완료 (2026-10-07 대표 *"유달이 서비스 화면에 넣는 개발 시작해줘"*)

부품 하나로만 그린다: `src/components/mascot/Udal.tsx`. **화면은 표정이 아니라 상황(`mood`)을 고른다** —
표정은 부품의 표가 정한다(같은 상황이 화면마다 다른 얼굴이 되지 않게).

| 상황(mood) | 표정 | 붙인 화면 |
|---|---|---|
| `lost` | 놀람 | 404 (`NotFoundPage` — 거대한 '404' 글자 대체, 둥실) |
| `oops` | 미안 | 기본 오류 화면(`ErrorBoundary`) · 목록 못 불러옴(`ListLoadError`) · 검색 오류 |
| `notFound` | 갸웃 | 검색 결과 0건 |
| `notFound` | 갸웃 | **홈(지도 목록)** 조건에 맞는 딜 0건 (`restaurant-map/RestaurantList` — 핀 아이콘 대체, 104px) · 내 주변 5km 밖 안내 띠 (`NearbyEmptyBanner`, 44px — 렌더로 표정 판독 확인). 대표 *"1번 2번 둘 다 진행해줘"* |
| `empty` | 졸림 | 찜 0개 (`WishlistPage`) |
| `hello` | 기본 | 검색어 입력 전(최근 검색어 없을 때) |
| `done` | 웃음 | 이용권 사용 완료 (`VoucherRedeemModal` — 검정 체크 원 대체, 둥실·실시간 시계는 그대로) |
| `done` | 웃음 | 결제 완료 (`PaymentSuccessPage` — 초록 체크 원 대체, **대표 승인** · Toss 잠금 계약 불변) |
| `empty` | 졸림 | 이용권 0장 (`my-vouchers/WalletEmpty` — 스택 티켓 그림 대체, **대표 승인**) |
| (로더) | 기본 | **로딩 화면** — 정적 로더·앱 로더 로고 위 (`shared/udal-loader.ts` SSOT, **대표 승인**). 대시보드 로더엔 없음 |
| `yay` · `tip` | 신남 · 윙크 | 아직 안 씀(혜택 발견 · 안내용으로 준비) |
| `oops` / `hello` | 케이블 / 기본 | 결제 실패(`PaymentFailPage` — 카드 거절은 oops, 사용자 취소는 hello). 2026-10-10 대표 *"다 해줘"* |
| `yay` | 하이파이브 | 선물 받기 첫 화면(`GiftClaimPage`) |
| `hello` | 기본 | 로그인 화면 로고 위(`LoginPage`, 64px) |
| `tip` | 윙크 | 리뷰 0건(`MyReviewsPage` — 리뷰 보상 안내 자리) |
| `notFound` | 갸웃 | 단골 0곳(`MyFollowsPage`) |
| `empty` / `notFound` | 빈 지갑 / 갸웃 | 주문 0건(`mypage/OrdersTab` — 검색 0건이면 갸웃) |

- 이미지: 표정 원본 8장을 **같은 캔버스(359×394)** 로 맞춰 `src/assets/mascot/udal-*.webp`(장당 ~25KB)로 변환.
  Vite 가 해시 붙여 `/assets/` 로 내보낸다(1년 캐시). 원본이 흉상이라 아래 14% 를 바탕으로 녹인다(CSS 마스크).
- 움직임: `.ur-udal-bob`(3.2초, 6px 떠오름 + 2° 기울임) — 움직임 줄이기 사용자에겐 멈춘다.
- 가드: `src/tests/unit/udal-mascot-2026-10-07.test.ts` + 주입 5건(`scripts/mutations/udal-mascot.mjs`) —
  부품 우회 금지 · 안 쓰는 자리(대시보드·어드민·도매몰·결제 위젯) 금지 · 한 파일 한 마리 · 상황표 빈칸 0.

**아직 안 붙인 자리 — 이유**
- ~~잠금 파일 3곳~~ → 2026-10-07 대표 승인으로 붙임(이용권 0장 · 결제 완료 · 로딩)
- 포즈 원본 대기: QR 내밀기(이용권 사용 화면) · 매장 스티커 · 정산 완료(하이파이브) — 대표가 원본을 올려 주면 누끼 후 교체
- 3순위(첫 가입 환영 · 리뷰 작성 완료 · 공유 카드)는 다음 단계

## 3D 제작 의뢰서 — **보류(의뢰 안 함)**

`docs/design/urdeal-mascot-3d-commission-brief.md` — 2026-10-07 대표 *"의뢰는 따로 안할거야"* 로 발송하지 않는다.
캐릭터 명세(§2)는 추가 생성의 기준으로 계속 쓴다.

## 누끼(투명 PNG) — 2026-10-07

대표가 원본 1024px 4장을 전달 → BiRefNet(`rembg birefnet-general`)으로 배경 제거, 여백 24px 로 크롭.
`docs/design/assets/mascot/otter-{qr,wallet,stamp,highfive}.png` (투명 배경).
- 1차 isnet 모델은 도장 수달의 오른쪽 눈썹을 지우고 종이·티켓을 반투명하게 만들어 **폐기**.
- 남은 흠: 하이파이브의 금화·반짝이는 배경으로 판정돼 빠졌다(오히려 깔끔). 도장 종이 오른쪽 위 가장자리가 조금 뜯겨 보인다.
- 원본이 AI 생성물이라 최종 상표·인쇄용은 3D 아티스트 재제작본으로 교체한다.

## 🔒 유달이 생성 철칙 (2026-10-11 대표 *"앞으로는 만들 때 이것을 철칙으로 여겨서 문제가 없도록 해줘"*)

같은 날 이 철칙을 어겨 **다른 캐릭터**를 두 번 만들었다(v1 주황빛 다른 얼굴 · v2 넓적한 얼굴·수염 개수·젤리 발). 아래 여섯을 **전부** 지킨다.

> ⛔ **예외 없음** (2026-10-11 대표 *"무조건 다 철칙대로 하는거야 변함없어. 앞으로 무조건."*). 급한 시안·한 장짜리·"이번만"도 예외가 아니다. 철칙을 못 지키는 상황(원본 첨부 전 · 도구 장애)이면 **그리지 않고 멈춰서 그 이유를 보고**한다. 철칙을 바꾸는 것은 대표만 할 수 있다.

1. **모델은 `gpt-image-2.5`(Figma `generate_image` 의 `gpt-image-2.5-sunburst`)만.** `gemini` 는 쓰지 않는다 — 확정 때 이미 "머리가 작아 다른 캐릭터"로 폐기된 모델이다.
2. **문구는 아래 설정서 본문 + 세부 실측 블록을 한 글자도 바꾸지 않고 그대로** 넣고, 그 뒤에 포즈만 덧붙인다. 요약하거나 다시 쓰지 않는다(`plush fur` 한 단어로 털이 바뀌었다). 보정이 필요하면 **이 문서의 블록을 고치고** 그 블록을 쓴다.
3. **여러 포즈는 한 장 시트(격자)로 한 번에** 그린다. 한 장씩 따로 그리면 장마다 얼굴이 갈린다.
4. **원본 해상도로 검수한다.** 256px 미리보기로 판정하지 않는다(이 환경은 figma.com 다운로드가 막혀 원본을 대표가 첨부해야 한다). `python3 scripts/mascot/udal-qa.py <원본>` 으로 털색·얼굴 폭을 숫자로 재고, 대조판에서 **한쪽 수염 3가닥 · 콩 모양 아치 눈썹 · 흰자 고리 · 다문 w 입 · 젤리 없는 발**을 센다.
5. **통과한 칸만 쓴다.** 하나라도 어긋난 칸은 화면에 넣지 않고, 어긋난 이유를 문구 블록에 반영해 다시 뽑는다. 모든 시도는 `assets/mascot/poses-*/README.md` 에 대조표와 함께 남긴다.
6. **색은 서비스에 나가 있는 유달이(`src/assets/mascot/udal-curious.webp`)에 맞춘다.** (2026-10-11 대표 *"이거 기준으로 해야해"* · *"색상도 철칙으로 지켜져야 해"*) 같은 모델·같은 문구로도 회차마다 색이 흔들린다(v6: 털이 노란 쪽 · 크림이 밝은 복숭아빛). 생성 직후 `python3 scripts/mascot/udal-color-match.py <원본> <보정본>` 으로 털·크림의 색상·채도·밝기를 기준에 맞추고(모양은 한 화소도 안 바뀐다 · 파랑·분홍·눈은 손대지 않는다), `udal-qa.py` 의 **톤 판정**(색상 ±0.004 · 채도 ±0.03 · 크림 채널 ±10)까지 통과해야 쓴다. ⚠️ 기준 그림이 둘이다 — **색 = udal-curious**, **얼굴 폭 = 턴어라운드 정면**.

> 🔁 **모델을 바꿔도 되는가** (2026-10-11 대표 *"더 좋은 모델로 갈아타도 괜찮은데 적재적소로"*): 지금 도구는 **글만 받는다**(참고 그림 입력이 없다). 그래서 캐릭터의 정체성은 프롬프트에만 있고, 모델을 바꾸면 모양이 바뀐다. 갈아탈 가치가 있는 조건은 "더 좋은 모델"이 아니라 **참고 그림(확정 턴어라운드)을 입력으로 받는 모델**이다. 그런 도구가 생기면 ①을 "참고 그림 필수"로 바꾸고, 새 모델은 반드시 같은 시트로 v4 와 나란히 검수해 통과한 뒤에만 쓴다.
> 용도별 정리: **화면용 포즈·표정** = 이 철칙 · **빠른 시안** = 아무 모델이나 쓰되 화면에 넣지 않음 · **굿즈 인쇄** = 생성 그림을 쓰지 않고 **벡터 정본 `assets/mascot/vector/`** 를 쓴다(2026-10-11 대표 결정 2번 — 세션이 직접 옮겨 그린 플랫 SVG, 색·인쇄 주의는 그 폴더 README).

## 📒 화면 반영 장부 (철칙 강제 — 2026-10-11)

서비스에 들어가는 유달이 그림(`src/assets/mascot/` · `public/assets/mascot/`)은 **이 표에 한 줄씩** 있어야 한다.
테스트(`udal-generation-rule-2026-10-11.test.ts`)가 두 폴더의 파일을 전부 세어 이 표와 대조한다 — 표에 없는 그림이 들어오면 빨간불이다.
새 그림을 넣을 때는 **같은 커밋에서** 출처와 검수 결과(`udal-qa.py` 털·얼굴 폭·톤 + 수염 3가닥·눈썹·흰자·입·발바닥)를 적는다. 검수를 안 했으면 넣지 않는다.

| 파일 | 출처 | 검수 |
|---|---|---|
| `udal-curious.webp` | 확정 표정(2026-10-07) | **색 기준 그림 그 자체** |
| `udal-wink.webp` | 확정 표정(2026-10-07) | 철칙 이전 확정분(대표 확정) |
| `udal-pose-cable.webp` | 대표 시안 보드 누끼(2026-10-07) | 철칙 이전 확정분(대표 확정) |
| `udal-pose-empty-wallet.webp` | 〃 | 〃 |
| `udal-pose-highfive.webp` | 〃 | 〃 |
| `udal-pose-qr.webp` | 〃 | 〃 |
| `udal-pose-stamp.webp` | 〃 | 〃 |
| `udal-pose-stand.webp` (`public/` — 2026-11-09 `src/assets` 에서 **이동**, 바이트 동일. 로그인 전 마이 서버 첫 화면이 같은 주소를 그린다) | 〃 | 〃 |
| `udal-pose-wallet.webp` | 〃 | 〃 |
| `udal-loader-v2.webp` | 확정 시안 ① 로더(2026-10-07) | 철칙 이전 확정분(대표 확정) |
| `udal-social-phone.webp` (`public/`) | v6 시트 칸 6 폰+엄지 (`poses-2026-10-11/sheet-v6-gpt-color.jpg` 1536×1024 원본, gpt-image-2.5 · 설정서 그대로 · 한 장 시트 · `udal-color-match.py` 보정) — 누끼 `v6-cut-6.png` | `udal-qa.py --grid 3x2 --front 1` 수치 통과(털·톤·크림) · 수염 3 ✅ 눈썹 ✅ 다문 w 입 ✅ 젤리 없는 발 ✅ (눈은 감은 눈) — 대조표 `poses-2026-10-11/README.md` "v6 원본 해상도 검수" |
| `udal-social-wave.webp` (`public/`) | v6 시트 칸 1 손 인사 — 누끼 `v6-cut-1.png` | 같은 검수 · 칸 1 전 항목 ✅ |
| `udal-social-gift.webp` (`public/`) | v6 시트 칸 2 선물 — 누끼 `v6-cut-2.png` | 같은 검수 · 칸 2 전 항목 ✅ |
| `app-icon-*.png` · `apple-touch-icon.png` · `ios-splash-*.png` (`public/`) · iOS `Splash.imageset` | 앱 아이콘 6-B (2026-10-11 대표 확정) — **생성 아님**, 확정 얼굴 `otter-face-happy.png` 합성 | 확정 그림 재사용(철칙 ①~⑥ 대상 아님 — 새로 그린 유달이가 없다) |

> 🔁 2026-10-17 대표 *"유달이 말고, urdeal 로고로"* — `favicon*`·`icon-192/512.png` 은 유달이에서 빠져 urdeal. 로고가 됐다(`scripts/app-icon/make-favicon.py`).

> 🖼️ 2026-10-17: 소셜 카드(인스타 1080×1350)는 `public/assets/mascot/udal-social-*.webp` 를 쓴다 — 렌더 브라우저가 고정 주소로 받아 가고(`src/assets` 는 빌드 해시가 붙는다), 카드에서 약 500px 로 그려지므로 **원본 해상도로 검수를 통과한 v6 칸(약 480px)** 만 쓴다(238px 짜리 확정 포즈를 키우면 흐려진다 — 1차 카드가 그랬다).

> ⚠️ "철칙 이전 확정분" 은 2026-10-11 이전에 대표가 화면에서 확정한 그림이다. **이 표기를 새 그림에 쓰지 말 것** — 새 그림의 검수 칸은 반드시 숫자 결과다.

## 캐릭터 설정서 (AI 영상·추가 생성용 고정 문구)

대표: *"측면 정면 뒷모습 다 필요하거든? AI로 얘 영상도 만들거야. 최대한 정확하게."*
영상 도구(Kling·Runway·Veo 등)에는 **아래 문구 + 기준 이미지(누끼 PNG·턴어라운드)를 함께** 넣는다.
문구를 바꾸면 캐릭터가 바뀐다 — 수정은 이 문서에서만.

```
Cute chibi baby otter mascot, 3D animated character, soft plush short fur texture (like a high-end stuffed toy).
VERY BIG ROUND HEAD (about 45% of total height), short chubby body, short stubby arms and legs, rounded feet.
Light caramel-brown fur (#AA7A5A, not dark chocolate). Head is about half of total height and almost round (width:height ≈ 1.1:1, not a wide oval). Small rounded ears on the sides of the head at eye level, slightly darker inside.
Cream-white fur on cheeks, muzzle and chin continuing down the chest into a large cream oval belly.
Two soft cream-white eyebrow marks. Very large round glossy brown eyes with two white highlights.
Small rounded pink nose, small gentle smile, soft pink cheek blush, thin white whiskers.
Long thick tapering otter tail. Bright cobalt-blue (#1C69EF) bandana neckerchief knotted at the front;
from behind only the triangle of the bandana shows.
```

### 세부 실측 (2026-10-11 — 확정 턴어라운드 정면을 3배 확대해 셈)
대표 *"양쪽으로 넓적해진 것 같고, 수염도 갯수 다르네. 이런 디테일까지 제대로 확인해서"* — 포즈 시트 v2 가 아래 항목에서 어긋났다.
위 설정서 문구 **뒤에 이 블록을 덧붙여** 쓴다(설정서 본문은 그대로).
```
Exact details: head (without ears) is about as wide as it is tall, a tall rounded dome, not wide or squashed.
Exactly THREE thin long white whiskers on each side (six total), growing from the cream cheeks just outside the pink blush, fanning slightly downward.
Eyebrows: two cream-white elongated rounded bean-shaped arches, slightly tilted, sitting well above the eyes.
Eyes: very large, dark brown iris with a black pupil, a thin ring of white sclera visible around the iris, one big and one small white highlight on the upper side.
Nose: rounded salmon-pink nose, wider than tall, with a short vertical line down to a small closed w-shaped smile.
Cream mask covers the lower half of the face starting just below the eyes.
Ears: small, rounded, at eye level on the sides, darker inside, not sticking far out.
Paws and feet: plain rounded fur, no paw pads.
```

보정 블록 (2026-10-11 v4 대조 결과 — 세부 실측 뒤에 이어 붙인다):
```
Correction details: the face is NARROW, slightly taller than wide — the width across the cheeks is about 95% of the head height; cheeks are soft but NOT puffy or bulging sideways; the lower face tapers gently toward the chin like an egg.
Fur is SHORT, smooth and velvety (short-pile plush), not long or shaggy.
When eyes are closed, BOTH closed eyes are identical upward-curving arcs (like ^ ^), perfectly symmetric.
```

턴어라운드 생성 이력 (원본은 위 ⭐ 기준 원본으로 레포에 저장 완료):
- **확정**(gpt-image-2.5): https://www.figma.com/api/mcp/asset/380c367b-a43a-4ac6-acd7-e2f4818fbc74.png
- 폐기(gemini, 머리가 작아 다른 캐릭터처럼 보임): https://www.figma.com/api/mcp/asset/7d988555-9ad7-4cf9-9d45-07aed7f08157.png
- 표정 시트 1차(gemini) — 얼굴이 길고 나이 들어 보여 **재생성 필요**: https://www.figma.com/api/mcp/asset/f845b4fd-359f-420a-a0c1-f9258055a056.png

⚠️ AI 생성 턴어라운드는 시점마다 미세하게 달라진다. 영상 일관성의 상한은 결국 **리깅된 3D 모델**이다(아래 릴스 전략).

## 활용 전략: 실사 영상 + 캐릭터 릴스 (대표 구상)

*"트레이드마크 정하면 릴스도 만들텐데 실제 식당, 숙소 영상에다가 저 트레이드마크 캐릭터가
움직이는 그런 전략으로 생각 중이야"*

- 그림 한 장이 아니라 **리깅된 3D 모델**이 필요하다(편마다 같은 캐릭터가 움직여야 한다).
  AI 영상 도구는 파일럿 릴스로 반응 확인까지, 최종은 3D 아티스트 의뢰(저작권 확보).
- 15초 구성 예: 입구에서 빼꼼 등장 → 음식/객실 옆에서 이용권 들고 신남 → 가격 자막 → 손 흔들기 + 로고.
- 선결 조건: 매장 촬영·게재 동의(입점 약관에 포함 검토) · 음식/객실/가격은 실물과 동일(표시광고법) ·
  의뢰 전 동작 목록 확정(걷기, 손 흔들기, 신남, 놀람, 앉기, 눕기).

## 남은 결정 / 할 일

- [ ] 3D 피규어형으로 포즈·표정 추가 생성 (Figma AI 크레딧 한도 소진 — 충전/리셋 후)
- [ ] 작은 자리(24px 아이콘·지도 핀)용 짝 스타일 확정 — 3D 는 작게 줄이면 뭉개진다
- [~] ~~상표용 최종 원본: 3D 아티스트 의뢰~~ → 의뢰 안 함(2026-10-07 대표). ⚠️ AI 생성물은 저작권 보호가 약하다 — 상표 출원 시 이 한계를 알고 진행
- [ ] KIPRIS 선행 상표 검색 (수달 도형, 해당 상품류)
- [ ] 이름

시안 캔버스: https://claude.ai/artifact/H55erf8rdnSpKFfUUZAKuu (비공개 — 공유 메뉴에서 공유 필요)

## ✅ 구현 2차 — 확정 시안 10곳을 포즈 그림으로 (2026-10-07 대표 *"남은 것들 모두 해줘. 원본은 없는데?? 너가 찾거나 신중히 만들어서"*)

포즈 원본은 **대표 시안 아티팩트(유어딜 마스코트 시안 · Pages 보드)에 이미 올라가 있던 누끼 그림 8장**이다.
새로 그리지 않고 그걸 그대로 가져왔다 → `docs/design/assets/mascot/otter-pose-*.png`(원본) ·
`src/assets/mascot/udal-pose-*.webp`(여백 잘라 변환). ⚠️ 원본이 **200px 남짓**이라 화면에선 가로 128px 이하로만 쓴다.

| 시안 | 그림(mood) | 화면 |
|---|---|---|
| PC 홈 안내 (2026-12-24) | 손 인사 · 폰 · 선물 · 기본 · 달리기 다섯을 장면마다 하나씩 | `PcUdalGuide` → `Udal` 의 `wave`·`phone`·`gift`·`hello`·`run` (전부 기존 승인 그림, 새로 그린 것 없음) |
| ① 로딩 | 이용권 들고 달리기 · 통통 0.7초 | 정적 로더 + `BrandLoader` (`udal-loader-v2`) |
| ⑧ 유어샵 공유 그림 **전체** | 〃 (`udal-loader-v2`) | `shared/ushop-share-card.ts` → 카톡 SDK 카드 · 워커 og:image · 화면 `<SEO image>` **셋 공용**. **프로필 사진이 없을 때만**(2026-10-12 대표 *"없으면 유달이 사진이 뜨고?"* → *"그냥 사각형 전체를 사진 및 이미지로 가득채워줘"*). 라이브 17곳 중 **9곳**이 그 경우다. ⚠️ **`fit=pad` + 딥 네이비 `#0F1A33`(`%230F1A33`, 퍼센트 인코딩 필수)** — 대표 *"유달이 때는 배경색 딥 네이비"*(후보 넷을 실제로 구워 선택. 종전 브랜드 블루 `#1C69EF` 는 유달이가 든 이용권과 색이 경쟁했다) — 1200×630 풀블리드다. `cover` 면 **머리가 잘리고**(32,790B) `contain` 은 **584×630** 이 온다(28,581B). `pad` 만 정확히 1200×630(29,765B) — 셋 다 실측 |
| ⑧-2 유어샵 합성 카드 아바타 | 〃 (`udal-loader-v2`) | `og-curator-card` 232px 원 — 그 라우트(`/api/og/curator/:handle`)는 **살아 있지만 더 이상 공유 그림이 아니다**(이전에 스크랩된 카드가 그 주소를 물고 있다). ⚠️ 여기는 **`contain` + 원 색 `#E4EDFD`** 다(실측 6,971B, 이음매 없음) — ⑧ 의 `pad` 와 **다르고 그게 의도다**: 저쪽은 칸을 채우는 일이고 이쪽은 원 안에 담는 일이다. 같은 값으로 통일하지 말 것 |
| ② 이용권 사용(직원에게 보여주기) | QR 내미는 수달 `showQr` | `my-vouchers/QRModal` QR 카드 **밖** 오른쪽 아래 모서리(52px) |
| ③ 사용 완료 | 도장 + 엄지 `done` | `VoucherRedeemModal` |
| ④ 결제 완료 | 이용권 더미 위 지갑 `paid` | `PaymentSuccessPage` |
| ⑤ 내 이용권 맨 위 | 지갑 `paid` (36px) | `my-vouchers/WalletHeader` 금액 옆(빈 지갑이면 빠짐) |
| ⑥ 빈 화면 | 빈 지갑 들여다보기 `empty` | 이용권 0장 · 찜 0개 |
| ⑦ 연결 오류 · 404 | 빠진 케이블 `oops`/`lost` | 오류 화면 · 목록 못 불러옴 · 검색 오류 · 404 |
| ⑧ 첫 가입 환영 | 서서 인사 `hello` | `WelcomeOnboardingModal` 1단계(가입 직후 1회) · 검색어 입력 전 |
| ⑨ 사장님 정산 알림 | 하이파이브(그림만 준비) | **안 함** — 카톡 알림톡은 이미지 템플릿 심사가 필요하고, 사장님 화면 예외는 결정 대기 |
| ⑩ 계산대 스티커 | QR 수달 | **코드 밖**(인쇄물) |

얼굴 그림은 `notFound`(검색·지도 0건, 갸웃)·`tip`(윙크) 두 개만 남겼다.


## 새 자리 6곳 — 대표 확정 "좋다 모두 해줘" (2026-10-09)

시안 캔버스: https://claude.ai/artifact/LvWPx68t32ZGSXPttw7VWV (대표 계정 비공개).
기존 자리가 "비었거나 막혔을 때 달래는" 쪽이라, **해냈을 때 함께 기뻐하는** 자리를 늘렸다.

| # | 자리 | 유달이 | 파일 |
|---|---|---|---|
| ① | 이용권 사용 직후 — 직원 확인 60초 뒤 "어떠셨어요?" 별점 → 상품 상세와 **같은** 리뷰 폼 | (기존 도장 유달이 유지) | `components/voucher/RedeemReviewCard.tsx` |
| ② | 이용권 카톡 공유 카드 — 사진 + 좌하단 `urdeal.` + 우하단 유달이 | 서 있는 유달이(PNG 인라인) | `worker/utils/og-pass-card.ts` |
| ③ | 지갑 합계 아래 "N일 남은 이용권이 있어요" 한 줄(기준 = 접힌 줄 빨강과 같은 `URGENT_DAYS`) | 지갑 든 유달이 | `pages/my-vouchers/ExpiryNotice.tsx` |
| ④ | 첫 이용권 축하 시트 — 지갑에 1장뿐일 때 기기당 한 번, 도장 3칸(첫 구매·첫 사용·첫 리뷰) | 도장 유달이 | `pages/my-vouchers/FirstVoucherSheet.tsx` |
| ⑤-a | 알림함 비었을 때 + "내 주변 이용권 보기" | 갸웃 | `pages/NotificationsPage.tsx` |
| ⑤-b | 내 유어샵 비었을 때(주인) — 회색 책갈피 타일 대체 | 빈 지갑 | `pages/curator-page/EmptyUrShop.tsx` |

④를 결제 완료 화면이 아니라 지갑에 둔 이유: 결제 완료 화면은 토스 잠금 파일이다(대표 승인 범위 = 지갑 렌더 줄).
가드: `src/tests/unit/udal-touchpoints-2026-10-09.test.tsx` + 주입 `scripts/mutations/udal-touchpoints.mjs`.

## 🗂️ 시안 — 유달이 스탬프 카드 (마이) · 2026-10-10 대표 *"다 해줘"*

> ⛔ **폐기 (2026-10-10 대표 *"스탬프 기능은 없애도 돼"*)** — 구현하지 않는다. 아래는 기록용이다. 다시 꺼내려면 대표 지시가 먼저다.

시안 아티팩트: https://claude.ai/artifact/1UdkCPz29NX61Nnn71F4p4 (보드 2장 — 진행 중 · 10칸 다 찼을 때)

| 항목 | 시안 |
|---|---|
| 자리 | 마이 상단 숫자 줄 바로 아래, 흰 판 하나(유달이 도장 포즈 76px) |
| 도장 1칸 | 이용권 1장 **사용 완료**(매장 QR 사용). 결제만 하고 안 쓰면 안 찍힌다 |
| 10칸 | 하이파이브 유달이 시트 + "[보상 받기]" |
| 보상 | **미정** — 딜·쿠폰을 주면 머니 경로(결재 C). 대표 확정 전 구현 금지 |

~~구현 todo (보상 확정 후): [ ] 사용 완료 수를 세는 서버 값 [ ] 마이 카드 [ ] 다 찬 시트 [ ] 보상 지급(머니 경로 — 단독 세션 + staging)~~ (폐기)
