/** 🧬 주입 — 없는 부품이 다시 엣지에 굳는가. 가드: src/tests/unit/assets-static-2026-11-09.test.ts */
const T = 'src/tests/unit/assets-static-2026-11-09.test.ts'
export default [
  {
    name: '[부품 404] 엣지 전용 캐시 헤더가 돌아온다',
    file: 'public/_headers',
    find: "/assets/*\n  ! Cache-Control\n",
    replace: "/assets/*\n  Cloudflare-CDN-Cache-Control: max-age=31536000\n  ! Cache-Control\n",
    test: T,
    why: 'Pages 는 404 에서 Cache-Control 만 no-store 로 바꾼다 — 이 헤더가 있으면 없는 부품 404 가 그 지역에 1년 저장돼 빈 화면이 된다.',
  },
  {
    name: '[부품 404] 404 자리에 앱 화면이 들어간다',
    file: 'public/assets/404.html',
    find: '<title>Not Found</title>',
    replace: '<title>유어딜</title><div id="root"></div>',
    test: T,
    why: '없는 부품에 앱 HTML 이 나가던 옛 모양으로 돌아간다.',
  },
]
