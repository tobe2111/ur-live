/**
 * 📄 2026-12-14 — 레포 문서(.md)를 JS 에 넣지 않고 **열 때 받아 온다**.
 *
 * 왜: 어드민 문서 화면 둘이(플랫폼 모델은 #2609 가 같은 날 먼저 `?url` 로 옮김 — 이 훅은 결재함용) `?raw` 로 문서 원문을 JS 청크에 통째로 넣고 있었다
 *   (플랫폼 모델 4편 68.7KB gzip · 결재함 41편 53.3KB gzip — 전체 JS 예산 2.29MB 의 5%).
 *   손님은 절대 안 여는 화면인데 전체 JS 예산을 계속 밀어 올렸다(11-25·12-14 두 번 상향).
 *
 * 어떻게: `import x from '…md?url&no-inline'` — Vite 가 문서를 해시 이름의 정적 파일(/assets/…md)로
 *   내보내고 그 주소만 JS 에 넣는다. `no-inline` 이 없으면 4KB 미만 문서는 data: 주소로 JS 에 다시
 *   박히므로 빼지 말 것. 배포마다 새 해시라 **자동 최신화는 그대로**다(문서 고침 → 배포 → 반영).
 */
import { useEffect, useState } from 'react'

export type RawDocs = { status: 'loading' | 'ready' | 'error'; texts: Record<string, string> }

/** key → 정적 파일 주소. 전부 받아야 ready(하나라도 실패하면 error — 빈 문서로 위장하지 않는다). */
export function useRawDocs(urls: Record<string, string>): RawDocs {
  const [state, setState] = useState<RawDocs>({ status: 'loading', texts: {} })
  useEffect(() => {
    let alive = true
    const entries = Object.entries(urls)
    Promise.all(entries.map(async ([k, u]) => {
      const r = await fetch(u)
      if (!r.ok) throw new Error(`${r.status} ${u}`)
      return [k, await r.text()] as const
    }))
      .then((pairs) => { if (alive) setState({ status: 'ready', texts: Object.fromEntries(pairs) }) })
      .catch(() => { if (alive) setState({ status: 'error', texts: {} }) })
    return () => { alive = false }
    // urls 는 모듈 상수로만 넘긴다(렌더마다 새 객체면 무한 재요청)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return state
}
