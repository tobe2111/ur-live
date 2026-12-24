/** 🧬 주입 — 오픈 알림 · 우리 사진 · 지도 순서 (2026-12-22 대표 "응 추천한 대로 세 가지 모두 진행해줘"). */
const A = 'src/tests/unit/open-alert-2026-12-22.test.tsx'
const P = 'src/tests/unit/demo-own-photos-2026-12-22.test.ts'
const CRON = 'src/worker/cron/open-alert-notify.ts'
const OWN = 'src/worker/utils/demo-own-photos.ts'
export default [
  { name: '오픈알림 — 상세가 다시 정원과 지난 마감을 보인다', file: 'src/features/group-buy/api/fcfs.routes.ts', find: 'if (cfg.enabled && await isDemoProduct(DB, productId)) return', replace: 'if (false && await isDemoProduct(DB, productId)) return', test: A, why: '당첨자가 나올 수 없는 추첨이 진행 중인 것처럼 보인다.' },
  { name: '오픈알림 — 목록이 시범 상품인 줄 모른다', file: 'src/features/group-buy/api/fcfs.routes.ts', find: 'realApplied: real, demo: p.is_demo === 1 }', replace: 'realApplied: real }', test: A, why: '지도 배지가 "N명 뽑기" 로 돌아간다.' },
  { name: '오픈알림 — 알림을 받은 사람은 다시 신청할 수 없다', file: 'src/features/group-buy/api/fcfs.routes.ts', find: "WHERE fcfs_applications.status = 'notified'", replace: "WHERE 1 = 0", test: A, why: '버튼은 눌리는데 아무 일도 안 일어난다.' },
  { name: '오픈알림 — 밤에도 푸시를 보낸다', file: CRON, find: 'if (kstHour < 9 || kstHour >= 21)', replace: 'if (false)', test: A, why: '새벽 3시에 알림이 울린다.' },
  { name: '오픈알림 — 다른 동네 이용권도 알린다', file: CRON, find: '`${t.sido} ${t.sigungu}|${category}`', replace: '`${t.sido}|${category}`', test: A, why: '"이 동네에" 라고 약속했는데 먼 곳을 알린다.' },
  { name: '오픈알림 — 승인 안 된 매장도 알린다', file: CRON, find: "AND ${approvedSellerProductSql('p')} AND", replace: 'AND', test: A, why: '심사 전 매장으로 손님을 보낸다.' },
  { name: '오픈알림 — 같은 이용권을 두 번 알린다', file: CRON, find: '.find((l) => !seen.has(`/pass/${l.id}`))', replace: '.find(() => true)', test: A, why: '다시 신청할 때마다 같은 알림이 온다.' },
  { name: '오픈알림 — 버튼이 다시 응모하기가 된다', file: 'src/features/group-buy/useFcfsDetail.ts', find: "  if (s.alert) return s.applied ? '알림 신청 완료' : '오픈 알림 받기'\n", replace: '', test: A, why: '서버는 알림 신청인데 화면은 추첨을 말한다.' },
  { name: '오픈알림 — 배지가 다시 뽑는다고 말한다', file: 'src/features/group-buy/FcfsBadge.tsx', find: '  if (info.alert) return null', replace: '', test: A, why: '목록 전체가 추첨 중인 것처럼 보인다.' },
  { name: '지도순서 — 시범 상품이 입점 매장과 같은 칸', file: 'src/shared/fcfs-rank.ts', find: 'f.boost === false ? -1 : 1', replace: 'f.boost === false ? 0 : 1', test: A, why: '할인율 큰 시범 상품이 실제로 살 수 있는 가게보다 위에 뜬다.' },
  { name: '우리사진 — 맞는 사진이 없어도 올려 둔다', file: OWN, find: 'SET is_active = 0, updated_at', replace: 'SET updated_at', test: P, why: '실제 가게 사진이 그대로 남는다.' },
  { name: '우리사진 — 원래 사진 주소를 잃는다', file: OWN, find: "keepMeta(DB, r.id, 'demo_src_image', r.image_url), ", replace: '', test: P, why: '되돌릴 근거가 사라진다.' },
  { name: '우리사진 — 진짜 매장 사진까지 바꾼다', file: OWN, find: "FROM products p\n      WHERE p.slug LIKE 'demo-%' AND p.seller_id IS NULL", replace: 'FROM products p\n      WHERE 1 = 1', test: P, why: '입점 매장이 올린 사진을 우리가 덮는다.' },
  { name: '우리사진 — 소금빵 사진을 못 찾는다', file: OWN, find: "/소금빵/, 'bread'", replace: "/소금빵/, 'bred'", test: P, why: '없는 파일을 가리켜 깨진 그림이 나간다.' },
  { name: '우리사진 — 만든 사진을 다시 쓴다', file: OWN, find: "DEMO_PHOTO_DIR = '/assets/pass-art/'", replace: "DEMO_PHOTO_DIR = '/assets/deals/'", test: P, why: '손님이 만든 사진을 그 가게의 실제 음식으로 읽는다.' },
  { name: '우리사진 — 만든 사진이 처음 원본을 덮는다', file: OWN, find: '[DEMO_PHOTO_DIR, OLD_MADE_DIR]', replace: '[DEMO_PHOTO_DIR]', test: P, why: '맨 처음 사진 주소를 잃는다.' },
  { name: '가게사진 — 다음 회차가 다시 그림으로 덮는다', file: OWN, find: "s.key = 'demo_store_photo' AND s.value = '1')", replace: "s.key = 'demo_store_photo_x' AND s.value = '1')", test: P, why: '되돌린 사진이 한 시간 뒤 사라진다.' },
  { name: '가게사진 — 진짜 매장까지 되돌린다', file: OWN, find: "g.key = 'demo_src_images'\n      WHERE p.slug LIKE 'demo-%' AND p.seller_id IS NULL", replace: "g.key = 'demo_src_images'\n      WHERE 1 = 1", test: P, why: '입점 매장 사진을 옛 주소로 덮는다.' },
  { name: '가게사진 — 언론사 사진까지 되돌린다', file: OWN, find: " && !isBlockedPhotoUrl(u)", replace: '', test: P, why: '언론사 워터마크 사진이 다시 걸린다(2026-08-08 사고).' },
]
