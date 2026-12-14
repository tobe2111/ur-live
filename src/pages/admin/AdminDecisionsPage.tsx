/**
 * 📥 2026-09-08 (대표 "매번 깃헙에서 보기에는 불편해" → "어드민에 나오는게 낫지 않나?"):
 *   결재함(docs/decisions/*.md)을 어드민에서 열람. AdminPlatformModelPage 와 같은 방식 —
 *   빌드 때 `?raw` 로 인라인 → 배포마다 자동 최신(별도 DB·복붙 없음). SSOT 는 파일.
 *   답하기: 카드 안 AnswerBox → D1 우편함(/api/admin/decisions) → 커넥터 대리인 루틴이 파일에 원문 그대로 반영.
 */
import { useEffect, useMemo, useState } from 'react'
import { Inbox, ExternalLink } from 'lucide-react'
import MarkdownView from '@/components/MarkdownView'
import api from '@/lib/api'
import AnswerBox, { type PendingAnswer } from './decisions/AnswerBox'
import { parseDecision, sortDecisions, slugFromPath, isDecisionFile, type Decision, type DecisionStatus } from './decisions/parse-decision'
import { useRawDocs } from './useRawDocs'
import AdminLayout from '@/components/AdminLayout'

// ⚠️ repo 의 실제 결재 파일. 파일 추가·수정 → 배포 → 자동 반영. 2026-12-14 부터 JS 에 넣지 않고 정적 파일로 내보내
//   이 화면을 열 때 받는다(`?url&no-inline` — useRawDocs.ts 머리말 · 전체 JS 53KB gzip 절감).
const URLS = Object.fromEntries(
  Object.entries(import.meta.glob('../../../docs/decisions/*.md', { query: '?url&no-inline', import: 'default', eager: true }) as Record<string, string>)
    .filter(([p]) => isDecisionFile(p)),
)

const GITHUB_DIR = 'https://github.com/tobe2111/ur-live/blob/main/docs/decisions/'

const STATUS_LABEL: Record<DecisionStatus, string> = {
  open: '답 필요', approved: '승인 · 구현 중', waiting: '대표·외부 조치 대기', done: '반영 끝', rejected: '반려', expired: '만료',
}
const STATUS_CLS: Record<DecisionStatus, string> = {
  open: 'bg-tone-warn-bg text-tone-warn',
  approved: 'bg-tone-info-bg text-tone-info',
  waiting: 'bg-tone-warn-bg text-tone-warn',
  done: 'bg-gray-100 text-gray-600',
  rejected: 'bg-tone-bad-bg text-tone-bad',
  expired: 'bg-gray-100 text-gray-500',
}

function effectiveStatus(d: Decision): DecisionStatus {
  return d.fullyApplied ? 'done' : d.waiting ? 'waiting' : d.status
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mt-3">
      <div className="text-[11px] font-bold text-gray-400 tracking-wide mb-1">{label}</div>
      <div className="text-[13px] text-gray-800 leading-relaxed">{children}</div>
    </div>
  )
}

function DecisionCard({ d, open, onToggle, pending, onSaved }: { d: Decision; open: boolean; onToggle: () => void; pending: PendingAnswer | null; onSaved: (p: PendingAnswer) => void }) {
  const st = effectiveStatus(d)
  return (
    <div className="rounded-[var(--dash-radius,16px)] border border-gray-200 bg-white border border-rule">
      <button type="button" onClick={onToggle} className="w-full text-left px-5 py-4 flex items-start gap-3">
        <span className={`shrink-0 mt-0.5 px-2 py-0.5 rounded-full text-[11px] font-bold ${STATUS_CLS[st]}`}>{STATUS_LABEL[st]}</span>
        <span className="flex-1 min-w-0">
          <span className="block text-[15px] font-extrabold text-gray-900 leading-snug">{d.title}</span>
          <span className="block mt-1 text-[12px] text-gray-500">
            {d.role && <span className="mr-2">역할 {d.role}</span>}
            {d.grade && <span className="mr-2">등급 {d.grade}</span>}
            {d.dueOn && <span className="mr-2">기한 {d.dueOn}</span>}
            {d.raisedOn && <span>올린 날 {d.raisedOn}</span>}
          </span>
        </span>
        <span className="shrink-0 text-gray-400 text-[12px]">{open ? '접기' : '펼치기'}</span>
      </button>

      {open && (
        <div className="px-5 pb-5 border-t border-gray-100">
          <Field label="질문"><MarkdownView source={d.question} /></Field>
          {d.options.length > 0 && (
            <Field label="선택지">
              <ol className="list-decimal pl-5 space-y-1">
                {d.options.map((o, i) => <li key={i}><MarkdownView source={o} /></li>)}
              </ol>
            </Field>
          )}
          {d.defaultOption && <Field label="기본안 (답이 없을 때 권하는 것 — 자동 실행되지 않음)"><MarkdownView source={d.defaultOption} /></Field>}
          <Field label="대표 답">
            {d.decision
              ? <MarkdownView source={d.decision} />
              : (d.status === 'open'
                  ? <AnswerBox slug={d.slug} options={d.options} pending={pending} onSaved={onSaved} />
                  : <span className="text-gray-400">없음</span>)}
          </Field>
          {d.applied && <Field label="반영"><MarkdownView source={d.applied} /></Field>}
          {d.evidence && (
            <details className="mt-3">
              <summary className="text-[12px] text-gray-500 cursor-pointer">근거 · 롤백 보기</summary>
              <div className="mt-2 text-[13px] text-gray-700"><MarkdownView source={d.evidence} /></div>
              {d.rollback && <div className="mt-2 text-[13px] text-gray-700"><span className="font-bold">롤백:</span> <MarkdownView source={d.rollback} /></div>}
            </details>
          )}
          <div className="mt-4 text-[11px] text-gray-400">
            <a className="inline-flex items-center gap-1 hover:text-gray-600" href={`${GITHUB_DIR}${d.slug}.md`} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="w-3 h-3" /> 원본 파일 (GitHub)
            </a>
          </div>
        </div>
      )}
    </div>
  )
}

function AdminDecisionsPageBody() {
  const docs = useRawDocs(URLS)
  const decisions = useMemo(() => {
    const list = Object.entries(docs.texts).map(([p, raw]) => parseDecision(slugFromPath(p), raw))
    return sortDecisions(list)
  }, [docs.texts])
  const [openSlug, setOpenSlug] = useState<string | null>(null)
  // 문서가 도착하면 첫 '답 필요' 카드를 한 번 펼친다(예전엔 빌드 시 인라인이라 첫 렌더에 바로 했다)
  const [autoOpened, setAutoOpened] = useState(false)
  useEffect(() => {
    if (autoOpened || docs.status !== 'ready') return
    setAutoOpened(true)
    setOpenSlug(decisions.find(d => d.status === 'open')?.slug ?? null)
  }, [autoOpened, docs.status, decisions])
  const [answers, setAnswers] = useState<Record<string, PendingAnswer>>({})
  useEffect(() => {
    let alive = true
    api.get('/api/admin/decisions/answers')
      .then(res => {
        if (!alive || !res.data?.success) return
        const map: Record<string, PendingAnswer> = {}
        for (const a of (res.data.answers as PendingAnswer[]) ?? []) map[a.slug] = a
        setAnswers(map)
      })
      .catch(() => { /* 우편함 조회 실패는 화면을 막지 않는다 — 카드는 파일만으로 그려진다 */ })
    return () => { alive = false }
  }, [])

  const needAnswer = decisions.filter(d => d.status === 'open').length
  const inProgress = decisions.filter(d => d.status === 'approved' && !d.fullyApplied && !d.waiting).length
  const waiting = decisions.filter(d => d.waiting).length

  return (
    <div className="max-w-3xl mx-auto px-4 py-6">
      <div className="flex items-center gap-2 mb-1">
        <Inbox className="w-5 h-5 text-gray-400" />
        <h1 className="text-xl font-extrabold text-gray-900">결재함</h1>
      </div>
      <p className="text-[13px] text-gray-500 mb-4">
        대표가 판단할 것만 올라옵니다. 답 필요 <span className="font-bold text-gray-900">{needAnswer}</span> · 조치 대기 <span className="font-bold text-gray-900">{waiting}</span> · 구현 중 <span className="font-bold text-gray-900">{inProgress}</span> · 전체 {decisions.length}.
        반영이 끝난 결재는 <a className="text-brand" href="https://github.com/tobe2111/ur-live/tree/main/docs/decisions/archive" target="_blank" rel="noopener noreferrer">보관함</a>으로 옮긴다(이 화면 무게를 줄이려고 — 2026-11-26).
        카드에서 번호를 누르거나 한 줄을 적으면 답이 저장되고, 4시간 안에 결재 파일에 반영돼 구현이 시작됩니다. 결재 내용은 코드(<code className="px-1 rounded bg-gray-100 text-[0.85em]">docs/decisions/*.md</code>)와 연동돼 배포 시 자동 최신화됩니다.
      </p>

      {docs.status === 'loading' ? (
        <div className="rounded-[var(--dash-radius,16px)] border border-gray-200 bg-white p-8 text-center text-[13px] text-gray-400">결재 파일을 불러오는 중…</div>
      ) : docs.status === 'error' ? (
        <div className="rounded-[var(--dash-radius,16px)] border border-gray-200 bg-white p-8 text-center text-[13px] text-gray-500">결재 파일을 불러오지 못했어요. 새로고침해 주세요.</div>
      ) : decisions.length === 0 ? (
        <div className="rounded-[var(--dash-radius,16px)] border border-gray-200 bg-white p-8 text-center text-[13px] text-gray-500">열린 결재가 없습니다.</div>
      ) : (
        <div className="space-y-3">
          {decisions.map(d => (
            <DecisionCard key={d.slug} d={d} open={openSlug === d.slug} onToggle={() => setOpenSlug(openSlug === d.slug ? null : d.slug)} pending={answers[d.slug] ?? null} onSaved={p => setAnswers(prev => ({ ...prev, [p.slug]: p }))} />
          ))}
        </div>
      )}
    </div>
  )
}

// 🧱 2026-11-26 대표 "배경이 어둡네" — 이 화면은 어드민 공통 틀(흰 바탕·왼쪽 메뉴) 밖에 있어서
//   PC·폰이 다크 모드면 바탕이 검게 나왔다. 틀로 감싼다(가드 admin-pages-in-layout-2026-11-26).
export default function AdminDecisionsPage() {
  return <AdminLayout title="결재함"><AdminDecisionsPageBody /></AdminLayout>
}
