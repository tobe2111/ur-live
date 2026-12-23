const TEST = 'src/tests/unit/settle-manage-no-shift-2026-12-23.test.ts'
export default [
  {
    name: '[늦은 밀림] 소개비 아래 구역이 먼저 그려졌다가 밀린다',
    file: 'src/pages/InfluencerSettlementPage.tsx',
    find: '{dealsReady && <>',
    replace: '{<>',
    test: TEST,
    why: '네 걸음 그림이 늦게 끼어들어 읽던 줄이 내려간다(실측 0.052).',
  },
  {
    name: '[늦은 밀림] 협업 목록 조회가 실패하면 아래 구역이 영영 안 나온다',
    file: 'src/pages/influencer-settlement/DealsAndCodesSection.tsx',
    find: "if (state !== 'loading') onReady?.()",
    replace: "if (state === 'ok') onReady?.()",
    test: TEST,
    why: '조회가 실패한 사람은 계좌·세금 줄을 볼 수 없다.',
  },
]
