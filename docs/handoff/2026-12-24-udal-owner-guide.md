# 유달이 입점 안내 + PC 상단 메뉴 배치 계산

대표: *"입점하는 것도 안내해주는 식으로 해볼까?"*

- 유달이 장면 둘 추가(`owner`·`refer`). 대본·조건 `src/pages/pc-home/udal-guide.ts`, 숫자 `shared/partners-facts.ts`.
- #2722 뒤 PC 홈 TBT 가 358~401 → 539~711ms 로 늘었다. 프로파일상 `DesktopTopNav.syncCatArrow` 하나가 self 약 185ms(그리는 도중 강제 배치). 첫 측정을 `ResizeObserver` 의 첫 호출에 맡겼다. 로컬 여섯 번 가운데값 414 → 375ms(흔들림 큼).
- **첫 액션**: 배포 뒤 `node scripts/measure-live-vitals.mjs --pc /` 로 TBT 를 다시 본다. 0.5초대면 남은 원인은 첫 렌더의 긴 작업(약 0.48초, 대부분 배치·페인트)이다.
