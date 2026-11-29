/**
 * 🖼️ 에이전시 프로필 동그라미 (2026-11-29) — 사진이 있으면 사진, 없으면 이름 첫 글자.
 * 마이 머리 · 에이전시 정보 · 초대 링크 화면이 같은 부품을 쓴다(한 곳만 사진이 되는 일이 없게).
 */
import { useState } from 'react'
import { cfImage } from '@/utils/cf-image'

export default function AgencyAvatar({ name, url, size = 48 }: { name: string; url?: string | null; size?: number }) {
  const [broken, setBroken] = useState(false)
  const box = { width: size, height: size }
  if (url && !broken) {
    return (
      <img src={cfImage(url, { width: size * 2, height: size * 2, fit: 'cover' })} alt="" aria-hidden="true"
        width={size} height={size} style={box} onError={() => setBroken(true)}
        className="shrink-0 rounded-full object-cover bg-gray-100 dark:bg-[#1A1A1A]" />
    )
  }
  return (
    <span style={{ ...box, fontSize: Math.round(size / 3) }} aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-full bg-brand-tint font-semibold text-brand-text">
      {(name || '에').slice(0, 1)}
    </span>
  )
}
