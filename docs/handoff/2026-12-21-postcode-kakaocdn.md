# 우편번호 스크립트 주소 이전 (t1.daumcdn.net → t1.kakaocdn.net) — 2026-12-21

서비스: 유어딜(소비자 주소 입력) + 셀러 대시보드(사업자 정보·매장 등록). 머니 경로 접촉 없음.

## 무엇
카카오 우편번호 서비스가 `t1.daumcdn.net` 주소 종료를 예고(2026-12-20까지 변경, 미변경 시 2027년부터 검색 불가)하며
사이트에 운영자 안내 문구를 띄웠다. 스크립트를 부르는 5곳을 `t1.kakaocdn.net` 으로 바꿨다.
- `src/pages/checkout/CheckoutAddressSection.tsx` · `AddressManagementPage.tsx` · `life/request/AddressSheet.tsx`
- `SellerBusinessInfoPage.tsx` · `seller-meal-voucher/StoreStep.tsx`
- 새 주소 실측 200(text/javascript, 36KB). CSP `script-src` 는 이미 `t1.kakaocdn.net` 허용.
- 가드 `src/tests/unit/postcode-kakaocdn-2026-12-21.test.ts` (주입: 1곳 되돌리면 2건 실패 확인).

## 손대지 않은 것
`index.html` 의 `t1.daumcdn.net` preconnect 는 **지도 SDK** 용이고 로딩 잠금표 대상이라 두었다.
지도 SDK 본체 주소(`dapi.kakao.com` 로더)는 카카오 쪽에서 내려주는 것이라 이번 공지와 별개.

## 이어받는 세션의 첫 액션
배포 뒤 `/mypage/addresses` 에서 주소 검색을 열어 안내 문구가 사라졌는지 본다(로그인 필요 — 대표 폰 확인).
