# 배포 직후 빈 화면 — 없는 부품이 엣지에 1년 저장되던 것 (2026-12-22)

- **무엇**: `public/assets/404.html` 추가 + `_headers` 의 `Cloudflare-CDN-Cache-Control` 제거. 전문: `docs/locks/loading/2026-12-22-missing-asset-404.md`.
- **이어받는 세션의 첫 액션**(대표가 이어서 하라고 했을 때): `curl -sS -D- -o/dev/null -H "Origin: https://urdeal.kr" https://urdeal.kr/assets/none-$RANDOM.js`
  → `404` + `cache-control: no-store` 면 살아 있다. 그 뒤 `NODE_USE_ENV_PROXY=1 node scripts/probe-login-screens.mjs --role=사장님`.
- **틀렸던 판단**: `curl` 로 200 JS 가 나와서 멀쩡하다고 볼 뻔했다. `Origin` 이 붙은 사본만 굳는다.
- **남은 것**: 이 PR 자신의 배포는 옛 배포(404.html 없음) 위에 얹히므로 마지막으로 한 번 더 굳을 수 있다. 다음 배포부터 막힌다.
