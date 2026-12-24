/** 📮 공용 주소 칸 (2026-12-24 대표 "모두 공용 주소 입력 칸으로 바꿔줘. 카카오 우편번호로") */
const TEST = 'src/tests/unit/address-field-2026-12-24.test.tsx'
const FIELD = 'src/components/address/AddressField.tsx'
const SEARCH = 'src/components/address/AddressSearch.tsx'
export default [
  {
    name: '[주소 칸] 주소를 골라도 지도 위치를 안 찾는다',
    file: FIELD,
    find: 'if (coordsCb.current) void coordsOf(address)',
    replace: 'if (!coordsCb.current) void coordsOf(address)',
    test: TEST,
    why: '주소는 맞는데 지도에 핀이 안 뜬다.',
  },
  {
    name: '[뒤로가기] 겹친 창을 맨 아래부터 닫는다',
    file: 'src/hooks/useBackButton.ts',
    find: 'const top = stack[stack.length - 1]',
    replace: 'const top = stack[0]',
    test: TEST,
    why: '주소 검색에서 뒤로 눌렀는데 적던 내용이 통째로 사라진다.',
  },
  {
    name: '[뒤로가기] 렌더마다 이력 칸을 쌓는다',
    file: 'src/hooks/useBackButton.ts',
    find: '  }, [isOpen, tidy])',
    replace: '  }, [isOpen, tidy, onBack])',
    test: TEST,
    why: '글자를 칠 때마다 칸이 쌓여 뒤로가기를 수십 번 눌러야 페이지를 떠난다.',
  },
  {
    name: '[주소 칸] 검색을 못 불러오면 멈춘다',
    file: SEARCH,
    find: 'onFail={() => setManual(true)}',
    replace: 'onFail={() => {}}',
    test: TEST,
    why: '카카오가 막힌 곳에서 주소를 넣을 방법이 없다 — 결제까지 멈춘다.',
  },
  {
    name: '[주소 칸] 업체 정보 주소를 다시 손으로 적게 한다',
    file: 'src/pages/SellerStoreInfoPage.tsx',
    find: '<AddressField detail label="주소" value={form.address} onChange={(a) => set(\'address\', a)}',
    replace: '<input value={form.address} onChange={(e) => set(\'address\', e.target.value)}',
    test: TEST,
    why: '오타 한 글자로 지도와 지역 목록에서 가게가 사라진다.',
  },
  {
    name: '[에이전시 첫 방문] 역할 그림 높이를 자리에서 뺀다',
    file: 'src/pages/agency-console/AgencyStoresPanel.tsx',
    find: 'PLATE_FIRST_PX + (roleMapUnseen() ? ROLE_MAP_PX : 0)',
    replace: 'PLATE_FIRST_PX',
    test: 'src/tests/unit/agency-first-visit-room-2026-12-24.test.ts',
    why: '처음 온 에이전시 화면이 매장이 뜨는 순간 325px 아래로 밀린다.',
  },
]
