/**
 * 🦦 "아직 없어요"를 말하는 한 자리 (2026-12-25). 손님 목록 화면의 빈 상태가 화면마다 손으로 적혀 있어서
 * 버튼이 네모·알약, 글자가 12·13·15px, 유달이가 96·104·128px 로 갈라져 있었다. 못 불러온 것은 `list-load-error` 가 말한다.
 */
import { Link } from 'react-router-dom'
import type { ComponentProps, ReactNode } from 'react'
import Udal from '@/components/mascot/Udal'

export function ListEmpty({ title, desc, cta, mood = 'empty', children }: {
  title: string; desc?: string; cta?: { label: string; to: string }; mood?: ComponentProps<typeof Udal>['mood']; children?: ReactNode
}) {
  return (
    <div className="px-6 py-12 text-center">
      <Udal mood={mood} size={96} className="block mx-auto mb-5" />
      <h2 className="text-[16px] font-semibold text-gray-900 dark:text-white">{title}</h2>
      {desc && <p className="mt-1 text-[13px] leading-relaxed text-balance text-gray-500 dark:text-gray-400">{desc}</p>}
      {children}
      {cta && <Link to={cta.to} className="mt-5 inline-flex h-11 items-center rounded-full bg-brand px-6 text-[15px] font-medium text-white active:opacity-90">{cta.label}</Link>}
    </div>
  )
}
