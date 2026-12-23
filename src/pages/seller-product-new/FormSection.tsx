import type { ReactNode } from 'react'

/** 상품 등록의 한 묶음 — 상자·아이콘·설명 없이 제목과 칸만(2026-12-23 대표 *"최대한 심플하고 쉽게"*). 묶음은 여백이 가른다. */
export default function FormSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-3 text-[16px] font-semibold text-gray-900">{title}</h2>
      <div className="space-y-3">{children}</div>
    </section>
  )
}
