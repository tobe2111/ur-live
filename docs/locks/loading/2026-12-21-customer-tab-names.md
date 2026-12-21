# 2026-12-21 `[LOADING_ADDITIVE]` 하단 탭 '이용권' → '내 이용권' (글자만)

- 바꾼 잠금 파일: `src/components/main/BottomNav.tsx` — `nav.myGbVouchers` 의 `defaultValue` 글자 하나('이용권' → '내 이용권').
  잠긴 항목(`linkshopPath` localStorage 캐시 우선 · `isActivePath` 의 `/profile/`·`/s/` 링크샵 활성)은 **무변경**. 경로·prefetch·탭 수 불변.
- 대표: *"유어딜 그리고 지금 전체적으로 운영 및 에이전시, 고객, 사장님이 쓰는 페이지들이 복잡하진 않은지 … 전체적으로 개선을 하고싶거든"*
  → 고칠 곳 12개 상세안 → *"이대로 시작"*. 1번 = 손님 아래 탭.
- 왜: 탭 '교환권'(파는 목록 `/vouchers`)과 '이용권'(산 것 `/my-vouchers`)이 이름만 보고는 구분되지 않았다. 지갑 분리(2026-08-31 대표 결정)는 유지.
- 함께 바꾼 것(잠금 밖): 교환권 머리 안내 글자(`VOUCHERS_TOP_GUEST_TEXT`, React·서버 첫 화면 공유, 줄 높이 `h-14` 불변) · 빈 내 유어샵 진행 카드 제거.
- 가드: `src/tests/unit/customer-tabs-simple-2026-12-21.test.tsx`.
- 롤백: revert.
