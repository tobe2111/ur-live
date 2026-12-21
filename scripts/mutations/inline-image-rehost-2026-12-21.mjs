/**
 * 🧹 행에 박힌 data: 사진 → R2 (2026-12-21) — 주입 매니페스트.
 * 가드: src/tests/unit/inline-image-rehost-2026-12-21.test.ts
 */
const TEST = 'src/tests/unit/inline-image-rehost-2026-12-21.test.ts'

export default [
  {
    name: '[인라인 사진 이관] 목록(images) 속 data: 사진을 안 바꾼다',
    file: 'src/worker/cron/inline-image-rehost.ts',
    find: '        for (const x of arr) next.push(await swap(x))',
    replace: '        for (const x of arr) next.push(x)',
    test: TEST,
    why: '대표 사진만 주소가 되고 사진 목록엔 82KB 글자가 남아 HTML 이 여전히 무겁다.',
  },
  {
    name: '[인라인 사진 이관] 배선이 빠진다',
    file: 'src/worker/scheduled.ts',
    find: 'const inline = await handleInlineImageRehost(env)',
    replace: "const inline = await Promise.resolve('off')",
    test: TEST,
    why: '레인이 안 돌아 3123 같은 행이 영영 안 고쳐진다.',
  },
]
