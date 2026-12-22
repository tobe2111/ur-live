/**
 * 📦 레포 사본 — "일부러 깨뜨려 보는" 시험은 **여기서만** 파일을 고친다 (2026-12-22).
 *
 * 🩸 왜: 시험 파일은 동시에 돈다. 한 시험이 진짜 소스를 잠깐 고쳤다 되돌리는 찰나에 다른 시험이 그 파일을 읽으면
 *    아무 상관 없는 곳이 빨개진다. 2026-12-22 에 실제로 그래서 라이브 배포가 막혔다
 *    (`duplicate-hono-routes` 가 셀러 주문 라우트를 고치는 순간 `guard-mutations-zero-match` 가 돌았다).
 *    도중에 죽으면 고친 채로 남는 문제도 같이 사라진다.
 */
import { spawnSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, extname, join, resolve } from 'node:path'
import { vi } from 'vitest'

// ⏱️ 사본을 뜨는 시험은 한가할 때 1~3초, 다른 시험과 겹친 CI 에서는 5초(기본 제한)를 넘는다 — 2026-12-22 에 그래서 배포가 또 막혔다.
//   이 도우미를 쓰는 파일은 저절로 60초를 받는다(시험마다 숫자를 적으면 다음 시험이 빠뜨린다).
vi.setConfig({ testTimeout: 60_000 })

const ROOT = resolve(__dirname, '../../..')
const TEXT = new Set(['.ts', '.tsx', '.mjs', '.cjs', '.js', '.json', '.sh', '.yml', '.css', '.html', '.toml', '.md'])

/** `top` 만(글자 파일만) 담은 사본을 만들어 넘기고, 끝나면(던져도) 지운다. `'tracked'` 는 git 이 아는 파일 전부. */
export function withRepoCopy<T>(top: string[] | 'tracked', fn: (copy: {
  read: (rel: string) => string
  write: (rel: string, body: string) => void
  /** 사본 안의 스크립트를 돌린다. 화면 출력은 두 갈래를 합쳐 준다. */
  run: (script: string, ...args: string[]) => { code: number; out: string }
}) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'repo-copy-'))
  try {
    if (top === 'tracked') {
      const ls = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
      const files = ls.stdout.split('\0').filter((f) => f && existsSync(join(ROOT, f)))
      if (files.length < 1000) throw new Error(`사본에 담을 파일이 ${files.length}개뿐이다`)
      for (const f of files) {
        mkdirSync(dirname(join(dir, f)), { recursive: true })
        // 그림·영상(200MB+)과 폴더 링크는 베끼지 않고 자리만 잇는다 — `write` 는 링크를 거절하므로 원본이 바뀔 길이 없다.
        if ((TEXT.has(extname(f)) || f.endsWith('.gitignore')) && statSync(join(ROOT, f)).isFile()) copyFileSync(join(ROOT, f), join(dir, f))
        else symlinkSync(join(ROOT, f), join(dir, f))
      }
      spawnSync('git', ['init', '-q'], { cwd: dir }) // `git check-ignore` 를 쓰는 가드가 있다
    } else for (const t of top) {
      if (!existsSync(join(ROOT, t))) throw new Error(`사본에 담을 것이 없다: ${t}`)
      cpSync(join(ROOT, t), join(dir, t), { recursive: true, filter: (s) => { const e = extname(s); return !e || TEXT.has(e) } })
    }
    symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'))
    return fn({
      read: (rel) => readFileSync(join(dir, rel), 'utf8'),
      write: (rel, body) => {
        if (lstatSync(join(dir, rel)).isSymbolicLink()) throw new Error(`원본으로 이어진 파일은 고칠 수 없다: ${rel}`)
        writeFileSync(join(dir, rel), body)
      },
      run: (script, ...args) => {
        const r = spawnSync('node', [script, ...args], { cwd: dir, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
        return { code: r.status ?? 1, out: `${r.stdout ?? ''}${r.stderr ?? ''}` }
      },
    })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
