# 2026-12-23 조각 로드 실패 경보 정리 · 답 없는 문의 확인

## 한 일
- 대표가 붙인 Sentry 오류(`app-desktop-chrome-*.js` 로드 실패)는 앱이 스스로 새로 받아 복구하는 종류다.
  `main.tsx` 가 센트리를 늦게 켜며 그 전 오류를 직접 보내는 길이 `ErrorBoundary` 의 "보내지 않음" 의도를 비켜 갔다.
  → `src/lib/sentry-noise.ts` 가 `isChunkLoadError` 로 거른다. 발생 기록은 `error-telemetry` 가 계속 남긴다.
- 시험 2건 + 주입 2건(`scripts/mutations/sentry-noise-chunk-2026-12-23.mjs`).

## 확인 못 한 것
- 주소에 붙은 `?subject=수신거부` 의 출처. 지금 코드에서 그 문구를 만드는 곳은 어드민 단체메일의 `mailto:` 하나뿐이고
  그 주소는 `@ur-team.com` 이다. 사람이 누른 것인지 메일 검사 장치인지 모른다.
- 오류 당시 실제 원인(순간 끊김 / 검사 장치 차단). 그 시점 최신 배포의 조각이라 "옛 배포" 는 아닌 것으로 보인다.

## 틀렸던 판단
- 처음엔 새 영업을 만들 일로 봤다. 영업·발송은 매일 오전 예약이 이미 맡고 있어 겹치면 같은 업체에 두 번 간다.

## 이어받는 세션의 첫 액션
- 배포 뒤 Sentry 에 `dynamically imported module` 이 새로 올라오는지 본다. 안 올라오면 이 건은 끝이다.
