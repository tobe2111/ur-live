/**
 * 🛡️ 2026-05-15: 동적 OG 이미지 generator (SVG → PNG/SVG response)
 *
 * 공동구매 detail page 의 카카오톡 / Twitter 공유용 1200x630 이미지.
 * Cloudflare Workers 는 native canvas 미지원 → SVG 직접 생성하여 image/svg+xml 응답.
 * 카카오/메타 OG 크롤러 모두 SVG 지원.
 *
 * GET /api/og/group-buy/:id  → image/svg+xml (1200x630)
 *
 * Edge cache: 1시간 (group_buy_current 가 자주 바뀌지만 OG image 는 share 시점만 중요)
 */

import { Hono } from 'hono'
import type { Env } from '../types/env'
import { inlineImage, toAbsolute } from '../utils/og-inline-image'
import { generateCuratorSVG, tileWidth, TILE_H, OG_UDAL_SRC, OG_AVATAR_TINT, type CuratorForOG } from '../utils/og-curator-card'
import { generatePassCardSVG, PASS_PHOTO_W, PASS_PHOTO_H } from '../utils/og-pass-card'
import { loadUdalOgPng } from '../utils/og-udal-png'
import { maxTierDiscount } from '../../features/group-buy/api/helpers'

const ogRoutes = new Hono<{ Bindings: Env }>()

interface ProductForOG {
  id: number
  name: string
  image_url: string | null
  restaurant_name: string | null
  price: number | null
  original_price: number | null
  discount_rate: number | null
  group_buy_tiers: string | null
}

// ============================================================
// 큐레이터 OG image (migration 0278, 2026-05-25)
// 1200×630 SVG — 큐레이터 핸들 + 닉네임 + bio + 핀 thumbnail grid (top 4)
// ============================================================
ogRoutes.get('/curator/:handle', async (c) => {
  const { DB } = c.env
  const handleRaw = c.req.param('handle').replace(/\.(png|jpg|svg)$/, '').toLowerCase()

  try {
    const curator = await DB.prepare(
      `SELECT id, handle, name, bio, profile_image FROM users WHERE handle = ? LIMIT 1`,
    ).bind(handleRaw).first<CuratorForOG>()

    if (!curator) {
      return new Response(
        '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="#11141C"/><text x="600" y="315" font-size="48" font-family="sans-serif" fill="#9CA3AF" text-anchor="middle">큐레이터를 찾을 수 없어요</text></svg>',
        { status: 404, headers: { 'Content-Type': 'image/svg+xml' } },
      )
    }

    const { results: pins } = await DB.prepare(
      `SELECT COALESCE(p.thumbnail, p.image_url) AS thumb
       FROM product_pins pp JOIN products p ON p.id = pp.product_id
       WHERE pp.user_id = ? AND p.is_active = 1
       ORDER BY pp.position ASC LIMIT 4`,
    ).bind(curator.id).all<{ thumb: string | null }>()
    const thumbs = (pins ?? []).map(r => r.thumb || '').filter(Boolean)

    // 🖼️ 2026-09-28: 사진을 **카드 안에 박아** 넣는다. 외부 `<image href>` 는 카톡이 안 그린다
    //   (그래서 라이브 카드가 새까맸다 — `og-inline-image.ts` 머리말에 실측을 적어 뒀다).
    //   전부 fail-soft: 못 받으면 null → 카드는 사진 없이 그려진다(빈 칸을 보여주지 않는다).
    const origin = new URL(c.req.url).origin
    //   받을 크기는 카드가 그릴 크기와 **같은 식**(`tileWidth`)으로 정한다 — 정사각으로 받아
    //   가로로 늘린 타일이 생기지 않게.
    const tw = Math.round(tileWidth(thumbs.length))
    // 🦦 2026-10-12: 프로필이 없으면 **유달이**를 얼굴로 쓴다(대표 지시). `contain` + 원 색 배경 —
    //   `cover` 면 몸이 잘리고, 배경을 안 주면 jpeg 가 투명을 못 담아 검정 상자가 된다(실측).
    //   프로필이 있으면 유달이는 **받지도 않는다**(쓸모없는 subrequest 를 만들지 않는다).
    const hasProfile = !!String(curator.profile_image || '').trim()
    const [profileUri, udalUri, ...tileUris] = await Promise.all([
      inlineImage(curator.profile_image, origin, 232, 232, fetch, c.env.IMAGES),
      hasProfile
        ? Promise.resolve(null)
        : inlineImage(OG_UDAL_SRC, origin, 232, 232, fetch, c.env.IMAGES, { fit: 'contain', background: OG_AVATAR_TINT }),
      ...thumbs.map(t => inlineImage(t, origin, tw, TILE_H, fetch, c.env.IMAGES)),
    ])

    const svg = generateCuratorSVG(curator, profileUri, tileUris.filter((u): u is string => !!u), udalUri)
    return new Response(svg, {
      headers: {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Cache-Control': 'public, max-age=1800, s-maxage=1800',
      },
    })
  } catch (err) {
    console.error('[og-image curator]', err)
    return c.text('error', 500)
  }
})

ogRoutes.get('/group-buy/:id', async (c) => {
  const { DB } = c.env
  const idRaw = c.req.param('id').replace(/\.(png|jpg|svg)$/, '')
  const id = Number(idRaw)
  if (!Number.isFinite(id) || id <= 0) {
    return c.text('invalid id', 400)
  }

  try {
    const product = await DB.prepare(`
      SELECT id, name, image_url, restaurant_name, price, original_price, discount_rate, group_buy_tiers
      FROM products
      WHERE id = ?
    `).bind(id).first<ProductForOG>()
    // 🔗 2026-10-11 라이브 실측: 카테고리를 옛 목록으로 걸러서 그 밖의 이용권(예: 2917 'lifestyle')은
    //   카톡 미리보기 사진이 404 로 비었다. 이용권 페이지가 있는 상품이면 카드를 그린다 — 이름·사진은 이미 공개 정보다.

    if (!product) {
      // fallback: 빈 placeholder SVG
      return new Response(
        '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="#EAF1FE"/><text x="600" y="330" font-size="56" font-weight="800" font-family="sans-serif" fill="#16181C" text-anchor="middle">urdeal.</text></svg>',
        { status: 404, headers: { 'Content-Type': 'image/svg+xml' } }
      )
    }

    // 🦦 2026-10-09 (대표 확정 시안 ②): 사진을 카드 **안에** 박는다 — 외부 `<image href>` 는 카톡이 안 그린다
    //   (그래서 옛 카드의 사진 자리가 비어 있었다). 못 받으면 null → 사진 없는 판으로 그린다.
    const origin = new URL(c.req.url).origin
    const photoUri = await inlineImage(product.image_url, origin, PASS_PHOTO_W, PASS_PHOTO_H, fetch, c.env.IMAGES)
    // 🩸 2026-10-09 라이브 실측: 서버 안에서 부른 cdn-cgi 는 리사이즈가 안 걸려 원본(656KB)이 오고,
    //   한도(160KB)를 넘어 사진이 빠진 판이 나갔다 — 이용권 링크 미리보기에서 **상품 사진이 사라졌다.**
    //   사진이 있는데 못 박았으면 카드를 그리지 않고 **사진 원본으로 보낸다**(이 카드 이전과 같은 미리보기).
    //   사진이 아예 없는 상품만 이름 판 카드를 쓴다.
    const photoAbs = toAbsolute(product.image_url, origin)
    if (!photoUri && photoAbs) return c.redirect(photoAbs, 302)
    const udalUri = await loadUdalOgPng(c.env.ASSETS, origin) // 📦 정적 파일에서(워커 다이어트 2026-10-11)
    // 💸 2026-12-14 대표 *"가격이랑 할인율 얹어줘"* — 상세와 같은 판매가(최대 tier 할인 반영, 공개 라우트와 같은 식).
    const md = maxTierDiscount(product.group_buy_tiers)
    if (md > 0) product.price = Math.round((Number(product.price) || 0) * (1 - md / 100))
    const svg = generatePassCardSVG(product, photoUri, udalUri)
    return new Response(svg, {
      headers: {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Cache-Control': 'public, max-age=3600, s-maxage=3600',
      },
    })
  } catch (err) {
    console.error('[og-image group-buy]', err)
    return c.text('error', 500)
  }
})

export { ogRoutes }
