#!/usr/bin/env node
/**
 * 📈 유어딜 영업 일일 숫자 — AI 예약 작업 "유어딜 영업 일일 보고" 중 **숫자 부분**을 대신한다(AI 사용 0).
 * 매일 아침 메일 한 통. 읽기 전용.
 *
 * 이 프로그램이 보지 않는 것(AI 작업에 남는다): 상황판 갱신 · 인스타·스레드 반응 · 구글 시트(매장 DM·전화 영업)
 *   · "오늘 전화 10곳" 고르기 · 월요일 블로그 초안.
 */
import { Report, DB, d1Select, d1One, num, won, toKst, saveReport, kstDate } from './lib.mjs'
import { YESTERDAY_UTC as Y } from './judge.mjs'

/** 2026-11-18 대표 확인: 시험 셀러 '현정'(24) · 청룡갈비(20) · 박달집흑염소(23)는 실제 영업 대상이 아니다. */
const EXCLUDED_SELLERS = '20,23,24'
/** 계좌·이용권 등록을 기다리는 매장(옛 보고 ⑬). */
const STALLED_SELLERS = '14,25,26,29'
const inYesterday = (col) => `${col} >= ${Y.from} AND ${col} < ${Y.to}`
const inDayBefore = (col) => `${col} >= datetime(${Y.from},'-1 day') AND ${col} < ${Y.from}`
const TEST_USER = "(role='ADMIN' OR LOWER(COALESCE(email,'')) LIKE '%test%' OR COALESCE(name,'') LIKE '%테스트%' OR LOWER(COALESCE(email,'')) LIKE '%example%' OR LOWER(COALESCE(email,'')) LIKE '%ur-team.com' OR LOWER(COALESCE(email,'')) LIKE 'claude%')"

const r = new Report(`영업 숫자 ${kstDate(-1).slice(5)}`)
r.unchecked.push('상황판 갱신', '인스타·스레드 반응', '구글 시트(매장 DM·전화 영업)', '오늘 전화 10곳 목록', '월요일 블로그 초안')
const head = {}

await r.step('매장 이용권', async () => {
  const x = await d1One(DB.MAIN, `SELECT COUNT(*) AS n, SUM(CASE WHEN ${inYesterday('created_at')} THEN 1 ELSE 0 END) AS y FROM products WHERE seller_id IS NOT NULL AND seller_id NOT IN (${EXCLUDED_SELLERS}) AND COALESCE(image_url,'') NOT LIKE '%/demo/%' AND COALESCE(is_active,1)=1 AND UPPER(COALESCE(status,'ACTIVE'))='ACTIVE'`)
  head.vouchers = x.n
  r.section('매장 이용권', [`판매 중 ${num(x.n)}개 (어제 새로 ${num(x.y)}개) · 시험 매장 3곳 제외`])
})

await r.step('매장(셀러)', async () => {
  const x = await d1One(DB.MAIN, `SELECT COUNT(*) AS total, SUM(CASE WHEN status='approved' AND COALESCE(is_active,1)=1 THEN 1 ELSE 0 END) AS active, SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END) AS pending, SUM(CASE WHEN ${inYesterday('created_at')} THEN 1 ELSE 0 END) AS y FROM sellers`)
  const real = await d1Select(DB.MAIN, `SELECT COALESCE(NULLIF(business_name,''), name) AS n FROM sellers WHERE status='approved' AND COALESCE(is_active,1)=1 AND id NOT IN (${EXCLUDED_SELLERS}) AND COALESCE(name,'') NOT LIKE '%[테스트]%' AND COALESCE(business_name,'') NOT LIKE '%[테스트]%' ORDER BY id LIMIT 40`)
  r.section('매장', [`전체 ${num(x.total)} · 승인·활성 ${num(x.active)} · 승인 대기 ${num(x.pending)} · 어제 가입 ${num(x.y)}`, `승인된 실제 매장 후보 ${real.length}곳: ${real.map((s) => s.n).join(', ')}`])
})

await r.step('주문·매출', async () => {
  const q = (range) => `SELECT COUNT(*) AS c, COALESCE(SUM(total_amount),0) AS s FROM orders WHERE payment_status='approved' AND ${range}`
  const y = await d1One(DB.MAIN, q(inYesterday('created_at')))
  const b = await d1One(DB.MAIN, q(inDayBefore('created_at')))
  head.orders = y.c
  r.section('주문 (결제 완료)', [`어제 ${num(y.c)}건 ${won(y.s)} · 그제 ${num(b.c)}건 ${won(b.s)}`])
})

await r.step('유저 가입', async () => {
  const x = await d1One(DB.MAIN, `SELECT COUNT(*) AS total, SUM(CASE WHEN NOT ${TEST_USER} THEN 1 ELSE 0 END) AS real_n, SUM(CASE WHEN NOT ${TEST_USER} AND ${inYesterday('created_at')} THEN 1 ELSE 0 END) AS y, SUM(CASE WHEN NOT ${TEST_USER} AND ${inYesterday('created_at')} AND kakao_id IS NOT NULL THEN 1 ELSE 0 END) AS yk, SUM(CASE WHEN NOT ${TEST_USER} AND created_at >= datetime('now','-7 days') THEN 1 ELSE 0 END) AS d7, SUM(CASE WHEN NOT ${TEST_USER} AND created_at >= datetime('now','-30 days') THEN 1 ELSE 0 END) AS d30 FROM users`)
  head.signups = x.y; head.usersReal = x.real_n
  r.section('유저 가입', [`어제 ${num(x.y)}명 (카카오 ${num(x.yk)}) · 최근 7일 ${num(x.d7)} · 30일 ${num(x.d30)}`, `실제 유저 누적 ${num(x.real_n)} (전체 ${num(x.total)}, 시험·내부 계정 제외)`])
})

await r.step('유입 출처', async () => {
  const land = await d1Select(DB.MAIN, `SELECT src, COUNT(*) AS c FROM acquisition_landings WHERE ${inYesterday('created_at')} GROUP BY src ORDER BY c DESC LIMIT 10`)
  const claim = await d1Select(DB.MAIN, `SELECT src, COUNT(*) AS c FROM user_acquisition WHERE ${inYesterday('claimed_at')} GROUP BY src ORDER BY c DESC LIMIT 10`)
  const cum = await d1One(DB.MAIN, 'SELECT COUNT(*) AS c FROM user_acquisition')
  const fmt = (rows) => (rows.length ? rows.map((x) => `${x.src} ${x.c}`).join(' · ') : '없음')
  r.section('유입 출처 (어제)', [`방문: ${fmt(land)}`, `가입 연결: ${fmt(claim)} (누적 ${num(cum.c)})`])
})

await r.step('멈춘 매장', async () => {
  const rows = await d1Select(DB.MAIN, `SELECT s.id, COALESCE(NULLIF(s.business_name,''), s.name) AS n, CASE WHEN COALESCE(TRIM(s.bank_account),'')='' THEN 0 ELSE 1 END AS bank, (SELECT COUNT(*) FROM products p WHERE p.seller_id = s.id) AS products FROM sellers s WHERE s.id IN (${STALLED_SELLERS}) ORDER BY s.id`)
  r.section('계좌·이용권을 기다리는 매장', rows.map((x) => `${x.n}: 계좌 ${x.bank ? '입력됨' : '없음'} · 이용권 ${x.products}개${x.bank && x.products ? ' → 해결' : ''}`))
})

await r.step('제휴 메일 반응', async () => {
  const x = await d1One(DB.ADS_LEADS, `SELECT SUM(CASE WHEN contact_channel='email' AND ${inYesterday('contacted_at')} THEN 1 ELSE 0 END) AS sent, SUM(CASE WHEN ${inYesterday('replied_at')} THEN 1 ELSE 0 END) AS replied, SUM(CASE WHEN status='interested' THEN 1 ELSE 0 END) AS interested, SUM(CASE WHEN opted_out=1 THEN 1 ELSE 0 END) AS excluded, SUM(CASE WHEN email_status='opt_out' THEN 1 ELSE 0 END) AS optout FROM ad_influencer_leads WHERE contacted_at IS NOT NULL OR opted_out=1 OR replied_at IS NOT NULL`)
  r.section('제휴 메일 (인플루언서)', [`어제 보냄 ${num(x.sent)} · 어제 답장 ${num(x.replied)} · 관심 누적 ${num(x.interested)}`, `제안 제외(소개글에 사절 명시) 누적 ${num(x.excluded)} · 실제 수신거부 답장 ${num(x.optout)}`])
})

await r.step('DB 수집', async () => {
  const lines = []
  const stop = (label, y, last) => { if (!Number(y)) { r.problem(`${label} DB 가 어제 하나도 늘지 않았어요 — 수집이 멈춘 것 같아요 (마지막 수집 ${toKst(last)})`) } }
  const sp = await d1One(DB.ADS_LEADS, `SELECT COUNT(*) AS n, SUM(CASE WHEN COALESCE(phone,'')<>'' THEN 1 ELSE 0 END) AS phone, SUM(CASE WHEN ${inYesterday('collected_at')} THEN 1 ELSE 0 END) AS y, SUM(CASE WHEN addr_road LIKE '서울 마포구%' OR addr_road LIKE '서울특별시 마포구%' THEN 1 ELSE 0 END) AS mapo, MAX(collected_at) AS last FROM store_prospects WHERE category IN ('일반음식점','휴게음식점','미용업','숙박업') AND active=1`)
  stop('매장후보', sp.y, sp.last)
  lines.push(`매장후보 ${num(sp.n)} (+${num(sp.y)}) · 전화 있음 ${num(sp.phone)} · 마포구 ${num(sp.mapo)}`)
  const inf = await d1One(DB.ADS_LEADS, `SELECT COUNT(*) AS n, SUM(CASE WHEN ${inYesterday('collected_at')} THEN 1 ELSE 0 END) AS y, SUM(CASE WHEN ${inYesterday('collected_at')} AND COALESCE(email,'')<>'' THEN 1 ELSE 0 END) AS ye, SUM(CASE WHEN COALESCE(email,'')<>'' AND opted_out=0 AND COALESCE(is_brand,0)=0 AND contacted_at IS NULL THEN 1 ELSE 0 END) AS sendable, MAX(collected_at) AS last FROM ad_influencer_leads`)
  stop('인플루언서', inf.y, inf.last)
  lines.push(`인플루언서 ${num(inf.n)} (+${num(inf.y)}, 그중 이메일 ${num(inf.ye)}) · 보낼 수 있는 곳 ${num(inf.sendable)}`)
  const co = await d1One(DB.ADS_COMPANY, `SELECT COUNT(*) AS n, SUM(CASE WHEN COALESCE(email,'')<>'' THEN 1 ELSE 0 END) AS email, SUM(CASE WHEN ${inYesterday('collected_at')} THEN 1 ELSE 0 END) AS y, MAX(collected_at) AS last FROM ad_company_leads WHERE merged_into IS NULL`)
  stop('업체·대행사', co.y, co.last)
  lines.push(`업체·대행사 ${num(co.n)} (+${num(co.y)}) · 이메일 있음 ${num(co.email)}`)
  r.section('DB 수집', lines)
})

saveReport(r, {
  alwaysSend: true,
  subjectOk: `[유어딜 아침 숫자 ${kstDate(-1).slice(5)}] 이용권 ${num(head.vouchers)} · 가입 ${num(head.signups)}명(누적 ${num(head.usersReal)}) · 주문 ${num(head.orders)}건`,
  subjectBad: `[유어딜 아침 숫자 ${kstDate(-1).slice(5)}] 확인 필요 ${r.problems.length}건 · 이용권 ${num(head.vouchers)} · 가입 ${num(head.signups)}명 · 주문 ${num(head.orders)}건`,
})
