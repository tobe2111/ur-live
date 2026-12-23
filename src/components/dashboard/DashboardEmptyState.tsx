/**
 * 🛡️ 2026-04-22 배치 127: 빈 상태 컴포넌트
 *
 * 🧹 2026-08-31: `border-2 border-dashed` 제거. 점선은 "여기 뭔가 들어올 자리"라는 뜻인데
 *   바로 안의 문구가 이미 그 말을 하고 있었다 — **같은 말을 두 번**. 그리고 점선 테두리는
 *   화면을 미완성으로 읽히게 한다(대표: "AI가 만든 티"). 실선 없이 톤 차이로만 구분한다.
 * 🧹 2026-12-23: 회색 상자와 동그라미 아이콘 칸도 걷었다 — 화면마다 빈 자리 모양이 달라 `owner-kit/NextStep` 과 한 모양으로.
 */
import type { ReactNode } from 'react'

interface DashboardEmptyStateProps {
  icon?: ReactNode
  title: string
  description?: string
  action?: ReactNode
}

export default function DashboardEmptyState({ icon, title, description, action }: DashboardEmptyStateProps) {
  return (
    <div className="px-6 py-14 text-center">
      {icon && <div className="mb-3 flex justify-center text-gray-300" aria-hidden="true">{icon}</div>}
      <h3 className="text-[16px] font-semibold text-gray-900">{title}</h3>
      {description && <p className="mx-auto mt-2 max-w-sm break-keep text-[13px] leading-relaxed text-gray-500">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}
