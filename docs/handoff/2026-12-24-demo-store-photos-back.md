# 견본 사진을 예전 가게 사진으로 되돌림 (2026-12-24)

결정과 되돌리는 법: `docs/decisions/archive/2026-12-24-demo-store-photos-back.md`. 코드: `src/worker/utils/demo-own-photos.ts` `restoreDemoStorePhotos`.

## 이어받는 세션의 첫 액션
라이브 `/api/search?scope=voucher&q=서울` 의 `image_url` 에 `/assets/pass-art/` 가 몇 개 남았는지 본다. 남은 것은 보관본이 없는 견본이다.

## 이번에 틀렸던 판단
- "사진이 위험하다" 를 사진 자체를 없애자는 뜻으로 읽고 업종 그림을 넣었다. 대표가 원한 것은 만든 사진 대신 예전 가게 사진이었다.
