/**
 * ← 소비자 하위 화면 머리줄 한 벌 (2026-10-19 대표 *"모두 다 가장 이상적으로 개선해줘"*).
 *
 * 마이에서 들어가는 화면(찜·쿠폰·리뷰·숙소 예약·탈퇴)의 머리줄이 **네 가지 모양**이었다 —
 * 회색 원 안의 `<`, 맨 `←`, 왼쪽 제목, 가운데 제목, 흰 바탕과 회색 바탕이 화면마다 갈렸다.
 * 하나하나는 멀쩡해서 아무도 신고하지 않지만, 마이에서 줄을 누를 때마다 다른 앱으로 넘어간 것처럼 보인다.
 *
 * 규칙: 바탕은 페이지와 같은 `bg-warm` · 뒤로는 `←`(조작 아이콘이라 lucide — CLAUDE.md 아이콘 경계) ·
 * 제목은 가운데 17px · 오른쪽 칸은 같은 폭으로 비워 제목이 늘 정중앙에 선다.
 */
import { useEffect, useState, type ReactNode } from 'react'
import { useSafeBack } from '@/hooks/useSafeBack'
import { ArrowLeft } from 'lucide-react'
import { SUB_PAGE_CLS, SUB_PAGE_HEADER_CLS, SUB_PAGE_HEAD, subPageTitleTransform } from '@/shared/sub-page-head' // ❓ 2026-11-10 클래스 SSOT — 서버 첫 화면(FAQ)이 같은 머리줄을 그린다

/** 하위 화면 바탕 — 머리줄과 같은 톤이어야 머리줄이 떠 보이지 않는다. (값은 shared/sub-page-head.ts) */
export { SUB_PAGE_CLS, SUB_PAGE_HEADER_CLS }

export default function SubPageHeader({ title, onBack, right, backLabel = '뒤로', wideSides = false, fallback = '/user/profile', tabs }: {
  title: ReactNode
  /** 🧭 큰 제목 자리에 설 형제 화면 탭(`TitleTabs heading={false}`) — 2026-12-26. 올리면 머리줄엔 `title` 이 남는다. */
  tabs?: ReactNode
  /** 오른쪽에 글자 버튼('모두 읽음' 등)을 둘 때 — 양쪽 칸을 같이 넓혀 제목이 정중앙에 남는다. */
  wideSides?: boolean
  /** 기본은 브라우저 뒤로. 진입 기록이 없을 수 있는 화면은 목적지를 직접 준다. */
  onBack?: () => void
  /** 앱 안에 돌아갈 칸이 없을 때(링크로 바로 들어옴) ← 가 갈 곳. 하위 화면 대부분이 마이 아래라 기본은 마이. */
  fallback?: string
  right?: ReactNode
  backLabel?: string
}) {
  const goBack = useSafeBack(fallback)
  // 🎬 2026-11-03 21차 ③ (대표 승인) — 들어오면 제목이 아래에 **크게** 있고, 내리면 작아지며 머리줄 가운데로 올라간다.
  //   머리줄의 h1 은 그대로 하나다(읽기 프로그램용). 큰 제목은 그림일 뿐이라 aria-hidden.
  const [collapsed, setCollapsed] = useState(false)
  const [k, setK] = useState(0)
  useEffect(() => {
    let raf = 0
    const read = () => { raf = 0; const y = Math.max(0, window.scrollY); setK(Math.min(1, y / 44)); setCollapsed(y > 40) }
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(read) }
    read()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => { window.removeEventListener('scroll', onScroll); if (raf) cancelAnimationFrame(raf) }
  }, [])
  return (
    <>
    <header className={`${SUB_PAGE_HEAD.header} ${collapsed ? SUB_PAGE_HEAD.headerCollapsed : ''}`}>
      <div className={`${SUB_PAGE_HEAD.row} ${wideSides ? SUB_PAGE_HEAD.rowColsWide : SUB_PAGE_HEAD.rowCols} ${SUB_PAGE_HEAD.rowTail}`}>
        <button
          type="button"
          onClick={onBack ?? goBack}
          aria-label={backLabel}
          className={SUB_PAGE_HEAD.back}
        >
          <ArrowLeft className={SUB_PAGE_HEAD.backIcon} strokeWidth={1.6} />
        </button>
        <h1 className={`${SUB_PAGE_HEAD.h1} ${collapsed ? SUB_PAGE_HEAD.h1Shown : SUB_PAGE_HEAD.h1Hidden}`}>{title}</h1>
        <div className={`${SUB_PAGE_HEAD.right} ${wideSides ? SUB_PAGE_HEAD.rightWide : SUB_PAGE_HEAD.rightNarrow}`}>{right}</div>
      </div>
    </header>
    {tabs ? <div className={SUB_PAGE_HEAD.titleWrap}>{tabs}</div> : <div aria-hidden="true" className={SUB_PAGE_HEAD.titleWrap}>
      <p
        className={SUB_PAGE_HEAD.title}
        style={subPageTitleTransform(k)}
      >{title}</p>
    </div>}
    </>
  )
}
