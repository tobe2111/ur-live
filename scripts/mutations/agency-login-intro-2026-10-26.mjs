/** 🧬 주입 — 에이전시 로그인 소개 판(2026-10-26). 가드: src/tests/unit/agency-login-intro-2026-10-26.test.ts */
const T = 'src/tests/unit/agency-login-intro-2026-10-26.test.ts'
export default [
  {
    name: '에이전시 소개 — 유어딜이 몫을 송금한다고 약속한다',
    file: 'src/pages/agency-console/AgencyIntro.tsx',
    find: "가입비와 월 이용료는 없어요.` },",
    replace: "에이전시 몫은 유어딜이 직접 송금해요.` },",
    test: T,
    why: '지급은 스위치로 꺼질 수 있다 — 꺼진 동안에도 공개 화면이 송금을 약속한다.',
  },
  {
    name: '에이전시 소개 — 받는 돈을 맨 앞에서 뺀다',
    file: 'src/pages/agency-console/AgencyIntro.tsx',
    find: "title: '팔릴 때마다 수수료'",
    replace: "title: '가입비·월 이용료 0원'",
    test: T,
    why: '처음 온 대행사가 얼마를 버는지 모른 채 나간다(2026-12-23 전까지 그랬다).',
  },
  {
    name: '에이전시 소개 — 로그인 화면에서 소개 판을 뺀다',
    file: 'src/pages/agency-console/AgencyLoginPage.tsx',
    find: '      aside={<AgencyIntro />}',
    replace: '',
    test: T,
    why: '소개 판이 조용히 사라진다.',
  },
  {
    name: '에이전시 로그인 — 카카오 버튼이 회색 글자 링크로 돌아간다',
    file: 'src/pages/agency-console/AgencyLoginPage.tsx',
    find: '          className="w-full h-[52px] bg-[#FEE500] hover:bg-[#FDD835] text-[#3C1E1E] rounded-xl text-[15px] font-medium tracking-tight transition-all flex items-center justify-center gap-2">',
    replace: '          className="font-medium text-gray-700 hover:underline underline-offset-4">',
    test: T,
    why: '대표가 "너무 안보인다" 고 한 그 모양으로 돌아간다 — 카카오 에이전시가 입구를 못 찾는다. 에러 0.',
  },
]
