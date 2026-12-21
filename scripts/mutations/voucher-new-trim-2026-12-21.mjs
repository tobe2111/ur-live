/**
 * ✂️ 이용권 등록 군더더기 제거 (2026-12-21) — 주입 매니페스트.
 * 가드: src/tests/unit/voucher-new-trim-2026-12-21.test.ts
 */
const TEST = 'src/tests/unit/voucher-new-trim-2026-12-21.test.ts'

export default [
  {
    name: '[이용권 등록 축약] 운영 방식을 안 골라도 매장 단계를 건너뛴다',
    file: 'src/pages/SellerMealVoucherNewPage.tsx',
    find: 'return storeReady === true && channelSet === true && storeNamed',
    replace: 'return storeReady === true && channelSet !== false && storeNamed',
    test: TEST,
    why: '판정이 실패한 매장은 운영 방식을 고를 기회 없이 이용권 단계로 넘어간다.',
  },
  {
    name: '[이용권 등록 축약] 시트 안에 머리글이 다시 그려진다',
    file: 'src/pages/SellerMealVoucherNewPage.tsx',
    find: '{!embedded && <DashboardPageHeader',
    replace: '{<DashboardPageHeader',
    test: TEST,
    why: "시트 제목 '이용권 등록' 바로 아래 같은 제목이 또 나온다.",
  },
  {
    name: '[이용권 등록 축약] 등록된 매장인데 칸을 다 다시 그린다',
    file: 'src/pages/seller-meal-voucher/StoreStep.tsx',
    find: '{(!hasStoreInfo || showMap) && (<>',
    replace: '{(true) && (<>',
    test: TEST,
    why: '이미 아는 이름·주소·전화·PIN 칸이 또 나와 한 화면이 길어진다.',
  },
]
