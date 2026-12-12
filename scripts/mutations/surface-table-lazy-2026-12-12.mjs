/** 🧬 주입 — 표면 SEO 표 항목별 지연 생성 · 지역 설명은 지역 묶음에만 (2026-12-12) · 가드: src/tests/unit/surface-table-lazy-2026-12-12.test.ts */
const T = 'src/tests/unit/surface-table-lazy-2026-12-12.test.ts'
export default [
  { name: '⚙️ lazy-table: 표가 읽히는 순간 모든 항목을 만든다', file: 'src/shared/seo/consumer-surface-table.ts',
    find: 'Object.defineProperty(out, key, { enumerable: true, get: () => (made ??= src[key]()) })',
    replace: 'Object.defineProperty(out, key, { enumerable: true, value: (made ??= src[key]()) })', test: T,
    why: '값으로 박으면 모든 화면이 공용 청크에서 남의 설명 문구까지 전부 실행한다(check-exec-cost +4~5KB 사고).' },
  { name: '⚙️ lazy-table: 지역 설명이 공용 상수 파일로 돌아온다', file: 'src/shared/constants/region-slugs.ts',
    find: 'export function regionTitleCore(label: string): string {',
    replace: "export const REGION_HUB_DESCRIPTION = '지역별 식당·카페 이용권을 할인가로'\nexport function regionTitleCore(label: string): string {", test: T,
    why: '홈 피드·지역 타일이 쓰는 공용 상수 파일이라 모든 첫 화면이 그 문장을 받고 실행한다.' },
]
