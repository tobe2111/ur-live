/**
 * `/region` 허브 메타 설명 — 서버 메타(`worker/utils/surface-ssr-meta.ts`)와 `RegionIndexPage` 가 같은 값(화면 안내문과 같은 사실).
 * ⚙️ 2026-12-12 허브 화면 묶음에만 실리도록 페이지 폴더에 둔다 — 공용 상수(`constants/region-slugs`)에 두면
 *    모든 첫 화면이 이 문장을 받고 실행했다(`check-exec-cost`). 워커도 이 파일을 그대로 import 한다.
 */
export const REGION_HUB_DESCRIPTION =
  '서울·경기·부산부터 제주까지, 지역별 식당·카페·뷰티·숙박 이용권을 할인가로. 온라인에서 사고 매장에서 QR·PIN으로 바로 사용하세요. 시/도를 고르면 그 지역에서 지금 진행 중인 이용권과 동네딜을 모아 보여드립니다.'
