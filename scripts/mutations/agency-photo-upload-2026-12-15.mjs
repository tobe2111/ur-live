/**
 * 📷 에이전시 좌석의 사진 업로드 (2026-12-15 대표 신고 *"업로드가 안돼 사진"*) — 주입 매니페스트.
 * 가드: src/tests/unit/agency-screen-api-coverage-2026-12-07.test.ts
 *
 * 에이전시가 맡은 이용권의 사진 칸은 공용 업로드(`/api/upload/*`)를 좌석 토큰으로 부른다. 허용목록에 없으면
 * 서버가 403 을 주고 화면엔 "업로드 실패" 만 남는다. 종전 시험은 `/api/seller/` 만 훑어서 이걸 못 봤다.
 */
const TEST = 'src/tests/unit/agency-screen-api-coverage-2026-12-07.test.ts'
const SCOPE = 'src/worker/utils/agency-product-scope.ts'

export default [
  {
    name: '[에이전시 사진] 허용목록에서 공용 업로드를 뺀다(사진 전부 403)',
    file: SCOPE,
    find: "  'POST /api/upload/image',\n  'POST /api/upload/image-sized',\n",
    replace: '',
    test: TEST,
    why: '에이전시가 맡은 이용권에 사진을 하나도 못 올린다 — 같은 화면의 다른 칸은 저장되니 아무도 모른다(2026-12-15 실사고).',
  },
  {
    name: '[에이전시 사진] 시험이 다시 셀러 주소만 훑는다',
    file: TEST,
    find: "matchAll(/[`'\"](\\/api\\/[a-z][^`'\"\\s?]*)/g)",
    replace: "matchAll(/[`'\"](\\/api\\/seller\\/[^`'\"\\s?]*)/g)",
    test: TEST,
    why: '셀러 주소 밖으로 좌석 토큰을 싣는 호출(공용 업로드)이 다시 시험 밖이 된다.',
  },
]
