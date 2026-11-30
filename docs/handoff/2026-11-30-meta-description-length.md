# 2026-11-30 메타 설명 길이 보강 (Bing "메타 설명이 너무 짧다")

## 무엇을
- Bing 웹마스터 도구 지적: `/blog/exchange-voucher-guide` · `/pass/3120` · `/map` · `/pass/3008` 설명이 짧다(권장 150~160자).
- 라이브 실측(bingbot UA, 수리 전): 74 · 92 · 76 · 80자. `/pass/2919` 57자. 블로그 시드 요약 21편 전부 69~109자.
- SSOT `src/shared/seo/meta-description-pad.ts` — 짧을 때만(150자 미만) 사실 문장을 160자 안에서 덧붙인다. 긴 설명은 그대로.
  - 이용권 상세: `detail-description.ts` 뒤에 사는 법·쓰는 법·위치·후기 안내(서버 메타·클라 helmet 공용).
  - 블로그 상세: 요약 뒤에 본문의 완결 문장(`blog-ssr-meta.ts` + `BlogDetailPage.tsx` 같은 함수).
  - `/map`: 표(`consumer-surface-table.ts`)와 `RestaurantMapPage.tsx` 문장을 155자로.
- 시험 `meta-description-pad-2026-11-30.test.ts`. `pass-description-ssot-2026-10-15` 의 byte-불변 단언은 "옛 문장이 앞부분으로 그대로" 로 재조준.

## 이어받는 세션의 첫 액션
배포 뒤 bingbot UA 로 네 주소의 `<meta name="description">` 길이를 재 본다(목표 140~160자).

## 틀렸던 판단
없음.

## 남은 것
- "고품질 도메인 백링크 부족" 은 코드로 못 고친다(제휴처·언론·지역 커뮤니티 링크가 필요).
