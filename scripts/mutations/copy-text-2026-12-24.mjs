const test = 'src/tests/unit/copy-text-2026-12-24.test.ts'
export default [
  {
    name: '[복사] 막히면 다시 해 보지 않는다',
    file: 'src/lib/copy-text.ts',
    find: "  } catch { /* 아래 방법으로 한 번 더 */ }",
    replace: "  } catch (e) { throw e }",
    test,
    why: '카톡 안 창에서 링크 복사가 전부 "복사하지 못했어요" 로 끝난다.',
  },
  {
    name: '[복사] 안 됐는데 됐다고 한다',
    file: 'src/lib/copy-text.ts',
    find: "    if (!document.execCommand('copy')) throw new Error('copy blocked')",
    replace: "    document.execCommand('copy')",
    test,
    why: '사장님이 빈 클립보드를 카톡에 붙여 넣는다.',
  },
]
