/**
 * 🌐 2026-07-02 (대표 요청): 유어딜 플랫폼 모델 문서를 어드민에서 열람.
 *   repo 의 SSOT 문서(docs/design/*.md)를 빌드에 함께 실어 **빌드마다 자동 동기화**
 *   (문서를 고쳐 배포하면 이 페이지도 자동 최신 — 별도 DB/복붙 없음).
 *
 * 📦 2026-12-14 `?raw` → `?url`. 네 문서(약 176KB)를 JS 청크에 문자열로 넣던 것을 **따로 받는 파일**로 바꿨다.
 *   전체 JS 예산(gzip 2.27MB)을 1KB 넘겨 모든 PR 이 빨간불이었다 — 이 청크 하나가 gzip 69KB 였다.
 *   빌드가 같은 문서를 `assets/` 에 해시 이름으로 내보내므로 자동 동기화는 그대로다(소개서 화면이 같은 이유로
 *   정적 파일로 옮긴 선례 — `AdminProposalsPage.tsx`). ⚠️ `?raw` 로 되돌리지 말 것.
 */
import { useEffect, useState } from 'react'
// ⚠️ repo 의 실제 SSOT 문서를 그대로 가져온다(빌드가 파일로 내보낸다). 문서 수정 → 배포 → 자동 반영.
import platformMdUrl from '../../../docs/design/urdeal-platform-model.md?url'
import linkshopMdUrl from '../../../docs/design/linkshop-role-model.md?url'
import businessMdUrl from '../../../docs/business/urdeal-business-plan.md?url'
import whitepaperMdUrl from '../../../docs/business/urdeal-operations-whitepaper.md?url'
import MarkdownView from '@/components/MarkdownView'
import { FileText } from 'lucide-react'
import AdminLayout from '@/components/AdminLayout'

const DOCS = [
  { key: 'platform', label: '플랫폼 모델 (전체)', url: platformMdUrl },
  { key: 'linkshop', label: '유어샵 역할 모델', url: linkshopMdUrl },
  { key: 'business', label: '비즈니스 문서 (사업계획/회사소개/입점제안)', url: businessMdUrl },
  { key: 'whitepaper', label: '운영 백서', url: whitepaperMdUrl },
] as const

type DocKey = (typeof DOCS)[number]['key']

/** 탭의 문서를 받는다 — 받은 것은 기억해 두고, 실패하면 그렇다고 말한다(빈 화면으로 두지 않는다). */
function useDocText(key: DocKey, url: string): { text: string | null; failed: boolean } {
  const [cache, setCache] = useState<Partial<Record<DocKey, string>>>({})
  const [failed, setFailed] = useState<Partial<Record<DocKey, boolean>>>({})
  useEffect(() => {
    if (cache[key] != null) return
    let alive = true
    setFailed((f) => ({ ...f, [key]: false }))
    fetch(url)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((t) => { if (alive) setCache((c) => ({ ...c, [key]: t })) })
      .catch(() => { if (alive) setFailed((f) => ({ ...f, [key]: true })) })
    return () => { alive = false }
  }, [key, url, cache])
  return { text: cache[key] ?? null, failed: !!failed[key] }
}

function AdminPlatformModelPageBody() {
  const [tab, setTab] = useState<DocKey>('platform')
  const active = DOCS.find(d => d.key === tab) ?? DOCS[0]
  const { text, failed } = useDocText(active.key, active.url)

  return (
    <div className="max-w-4xl mx-auto px-4 py-6">
      <div className="flex items-center gap-2 mb-1">
        <FileText className="w-5 h-5 text-gray-400" />
        <h1 className="text-xl font-extrabold text-gray-900">유어딜 플랫폼 모델</h1>
      </div>
      <p className="text-[13px] text-gray-500 mb-4">
        서비스 구조·행위자·경제·성장 루프의 단일 진실원천(SSOT). 코드(<code className="px-1 rounded bg-gray-100 text-[0.85em]">docs/design/*.md</code>)와
        연동돼 배포 시 자동 최신화됩니다. 수치는 모두 어드민에서 조정 가능한 기본값입니다.
      </p>

      <div className="flex gap-1.5 mb-4 border-b border-gray-200">
        {DOCS.map(d => (
          <button
            key={d.key}
            onClick={() => setTab(d.key)}
            className={`px-3.5 py-2 text-[13px] font-bold -mb-px border-b-2 transition-colors ${
              tab === d.key
                ? 'border-gray-900 text-gray-900'
                : 'border-transparent text-gray-400 hover:text-gray-600'
            }`}
          >
            {d.label}
          </button>
        ))}
      </div>

      <div className="rounded-[var(--dash-radius,16px)] border border-gray-200 bg-white p-5 border border-rule">
        {text != null
          ? <MarkdownView source={text} />
          : <p className="text-[13px] text-gray-500">{failed ? '문서를 불러오지 못했어요. 새로고침해 주세요.' : '불러오는 중…'}</p>}
      </div>
    </div>
  )
}

// 🧱 2026-11-26 대표 "배경이 어둡네" — 이 화면은 어드민 공통 틀(흰 바탕·왼쪽 메뉴) 밖에 있어서
//   PC·폰이 다크 모드면 바탕이 검게 나왔다. 틀로 감싼다(가드 admin-pages-in-layout-2026-11-26).
export default function AdminPlatformModelPage() {
  return <AdminLayout title="유어딜 플랫폼 모델"><AdminPlatformModelPageBody /></AdminLayout>
}
