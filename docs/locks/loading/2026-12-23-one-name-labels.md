# 2026-12-23 분류 이름·메뉴 글자 맞춤 `[UNLOCK_LOADING]`

- `src/worker/utils/map-first-screen.ts`: 분류 '뷰티·헬스' → '미용', 패널 격자 7칸 → 8칸('기타' 혼자 둘째 줄). 앱(`MapTopBar`·`voucher-labels`)과 같이 바꿨다.
- `src/shared/pc-topnav-first.ts`·`DesktopTopNav.tsx`: '동네딜' 제거(짝으로).
- `src/pages/VouchersPage.tsx`·`vouchers-pc-first-screen.ts`: 화면에 안 보이는 제목의 긴 줄표만 바꿨다. 첫 화면 데이터·정렬은 그대로.
- `src/worker/utils/curator-ssr-body.ts`·`CuratorHeader.tsx`: 숫자 줄에 `flex-wrap`(짝으로).
- 왜: 대표 승인 "응 모두 한 번에 고쳐서 배포해줘". 되돌리기: 이 PR revert.
