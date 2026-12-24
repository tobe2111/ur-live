import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from '@/lib/i18n-lite'
import api from '@/lib/api'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import AdminLayout from '@/components/AdminLayout'
import { DashboardPageHeader, DashboardLoading } from '@/components/dashboard'
import { Settings, Save, Loader2 } from 'lucide-react'
import { toast } from '@/hooks/useToast'
import { confirmDialog } from '@/components/ui/confirm-dialog'
import PromoBarSection from './admin-platform-settings/PromoBarSection'
import MapMarkerSection from './admin-platform-settings/MapMarkerSection'
import CloudflareCredsSection from './admin-platform-settings/CloudflareCredsSection'
import { CREDENTIAL_KEYS, buildSettingsPayload } from './admin-platform-settings/settings-payload'
import { COMMISSION_BUDGET_FIELDS } from './admin-platform-settings/money-switch-fields'
import SettingRow, { settingControlCls } from './admin-platform-settings/SettingRow'
import { Select } from '@/components/ui/select'

/**
 * 🔁 재수출 — 이 페이지가 이 두 심볼의 **공개 표면**이다(시험·다른 화면이 여기서 가져간다).
 *   구현은 파일 크기 래칫 때문에 `admin-platform-settings/settings-payload.ts` 로 옮겼다.
 */
export { CREDENTIAL_KEYS, buildSettingsPayload }

// 🛡️ 2026-04-22: 실제 코드에서 읽는 키로 정정 (UI-코드 매핑 수정).
// 이전: seller_commission_rate 키가 UI 에만 있고 코드에선 안 읽혀서 어드민 수정이 반영되지 않는 버그.

const SETTINGS_FIELDS = [
  { key: 'commission_rate_default', label: '기본 수수료율 — 일반 상품 (%)', default: '10' },
  { key: 'commission_rate_live', label: '라이브 판매 수수료율 (%)', default: '5' },
  // 💸 2026-10-01 (대표 "5% + vat로 해야해. 부가세 별도"): 이 값은 **그대로 떼는 차감률**이다 —
  //   코드에 부가세 승수가 없으므로 부가세를 별도로 받으려면 값 자체를 5.5 로 올린다(약관과 결과 동일).
  //   ⚠️ 값은 대표가 직접 바꾼다(등급 C). 여기서 `default` 를 올리지 **않는** 이유는 따로 있다 —
  //   `buildSettingsPayload` 는 **바뀐 키만** 보내므로 default 를 고쳐도 저장되는 것은 없다. 대신
  //   `value={settings[f.key] ?? f.default}` 라서 그 키가 platform_settings 에 **없을 때 화면에만**
  //   그 숫자가 뜬다 ⇒ 코드의 자체 폴백(5)과 어긋나면 **화면이 거짓말을 한다.** 그래서 라벨로 안내만 한다.
  { key: 'commission_rate_meal_voucher', label: '이용권(공동구매) 수수료율 (%, 부가세 포함 차감률 — 별도로 받으려면 5.5)', default: '5' },
  { key: 'agency_commission_rate', label: '에이전시 추가 수수료율 (%)', default: '2' },
  { key: 'min_donation', label: '최소 후원 금액 (딜)', default: '500' },
  { key: 'free_shipping_threshold', label: '무료배송 기준 (원)', default: '50000' },
  { key: 'default_shipping_fee', label: '기본 배송비 (원)', default: '3000' },
  { key: 'auto_confirm_days', label: '자동 구매확정 (일)', default: '14' },
  { key: 'return_period_days', label: '반품 가능 기간 (일)', default: '7' },
  // 🕙 2026-09-24: 여기 오래 `settlement_hold_days`(기본 7)가 있었는데 **아무도 안 읽는 키였다**
  //   (전수 grep: 검증표 한 줄 외에 참조 0). 그런데 라벨이 '정산 대기 기간'이라, 유보를 줄이거나
  //   끄려고 그 값을 고치면 **아무 일도 안 일어난다** — 돈이 안 나가는데 화면은 고쳤다고 말한다.
  //   진짜 키는 `payout_hold_days`(payout-hold.ts)이고 그게 #1521 이 적어 둔 **롤백 수단**인데
  //   이 화면에 없어서 대표가 닿을 수 없었다("머니 경로의 롤백 시간이 곧 손실 크기다" — 그 PR 본문).
  { key: 'payout_hold_days', label: '정산 유보 기간 (역일 · 기본 14 = 영업일 10일, 0이면 유보 없음)', default: '14' },
  { key: 'invite_reward_amount', label: '초대 보상 딜', default: '1000' },
  { key: 'review_reward_text', label: '텍스트 리뷰 보상 (딜)', default: '100' },
  { key: 'review_reward_image', label: '이미지 리뷰 보상 (딜)', default: '300' },
  { key: 'review_reward_video', label: '영상 리뷰 보상 (딜)', default: '500' },
  { key: 'affiliate_commission_rate', label: '제휴 마케팅 수수료율 (%)', default: '2' },
  // 💸 2026-07-04 F1: 멀티티어 추천트리 요율 어드민 노출 — 코드 기본값(10/3)이 "추천은 CAC라 2%"
  //   결정(2026-06-17)과 어긋남. 예산 캡(INV-CB)이 초과지급은 막지만 기본율 자체도 여기서 조정.
  { key: 'tier1_commission_rate', label: '추천트리 1단계 요율 (%) — 권장 2', default: '10' },
  { key: 'tier2_commission_rate', label: '추천트리 2단계 요율 (%) — 권장 1', default: '3' },
  // 🛡️ 2026-05-25 (migration 0278/0280): 큐레이터 / 호스팅 / 출금 정책 동적화
  { key: 'curator_affiliate_pct', label: '큐레이터 어필리에이트 (%)', default: '1' },
  { key: 'host_incentive_pct', label: '호스팅 인센티브 (%)', default: '1' },
  { key: 'curator_min_withdrawal', label: '큐레이터 최소 출금 (원)', default: '10000' },
  { key: 'curator_withholding_rate', label: '큐레이터 원천징수율 (%)', default: '3.3' },
  { key: 'seller_upgrade_threshold', label: '셀러 승급 안내 누적 정산 (원)', default: '500000' },
  { key: 'pin_max_per_user', label: '유저당 핀 상한 (개)', default: '200' },
  { key: 'hosting_max_active', label: '호스팅 동시 active 상한 (개)', default: '10' },
  { key: 'jeju_extra_fee', label: '제주 추가 배송비 (원)', default: '3000' },
  { key: 'island_extra_fee', label: '도서산간 추가 배송비 (원)', default: '5000' },
]


/**
 * 🥡 **운영 정책 — 입력칸이 없어 대표가 넣을 방법이 없던 값들** (2026-08-03 신설)
 *
 * 실측으로 드러났다: 대표가 2026-08-02 에 미수령 정책을 확정(냉장 0% · 실온 유예 3일)했는데
 * `platform_settings` 를 직접 조회하니 **두 값 다 없었다.** 원인은 결정 누락이 아니라
 * **넣을 화면이 없었던 것**이다. `operator_support_contact` 도 같은 상태라 운영자 문의 카드가
 * 아예 렌더되지 않고 있었다. 이 세션의 감사 주제(*"코드는 있는데 연결·등록되지 않음"*)가
 * 설정값 층에서 반복된 사례다.
 *
 * 🔴 **빈 값의 의미가 0 이 아니다.** `shared/pickup-refund.ts` 의 `pct()` 는 빈 문자열을
 *   **미설정**으로 보고 기본값(100% = 전액 환불)으로 되돌린다 — *"값이 없을수록 소비자에게
 *   유리해야 한다"* 는 원칙이다. 그래서 여기 기본값은 **빈 문자열**이다. 숫자를 미리 채워 두면
 *   저장 한 번에 **머니 정책이 조용히 바뀐다**(0% = 환불 없음).
 *
 * ⚠️ 이 값들만으로는 아무 일도 일어나지 않는다 — 실제 적용은 게이트
 *   `pickup_unclaimed_policy_enabled`(기본 OFF, `/admin/system-monitoring`)가 켜져야 한다.
 */
export const OPS_POLICY_FIELDS: Array<{ key: string; label: string; hint: string; text?: boolean; wide?: boolean }> = [
  {
    // 📮 2026-12-16 (대표 "발송 켜기"): 알림톡 승인 목록 — 코드 곳곳에서 '어드민에 적으면 나간다'고 하는데
    //   **적을 칸이 어느 화면에도 없었다**. 카카오 검수 21개 승인 후 켜려다 발견.
    //   형식은 `lib/text-notice.ts` parseTemplateCodeMap — 이름만, 또는 `이름=SENS코드`, 쉼표·줄바꿈 구분.
    key: 'alimtalk_approved_templates',
    label: '알림톡 승인 템플릿 목록',
    hint: '카카오 검수를 통과한 템플릿만 적는다. 형식: 우리이름=SENS코드 를 쉼표로 구분(예: voucher_issued=voucherissued). 비우거나 빠진 템플릿은 알림톡이 안 나가고 기록만 남는다 — 적는 순간 실제 발송이 시작된다',
    text: true,
    wide: true,
  },
  {
    // 🎯 2026-08-12: 파일럿 매장을 정해도 **넣을 칸이 없었다**(어느 화면에도 없음).
    //   ⚠️ 반드시 `text: true` — 값이 `5,12` 형태라 위 커미션 배열에 두면 `validateSetting` 이
    //   `Number('5,12')=NaN` 으로 **저장 자체를 거부**한다(이 세션이 실제로 그렇게 만들 뻔했다).
    key: 'flip_pilot_seller_ids',
    label: '8월 flip 파일럿 매장 (seller_id)',
    hint: '파일럿 매장이 정해지면 seller_id 를 쉼표로 구분해 넣는다(예: 5,12). 비우면 파일럿 스코프 없음',
    text: true,
  },
  {
    // ✉️ 2026-12-14 (대표 "칸 만들어줘"): 읽는 코드(ops-report.ts)는 있는데 **넣을 칸이 없었다** — DB 에 직접 넣어야만 했다.
    key: 'ops_digest_email',
    label: '운영 요약 메일 받는 주소',
    hint: '비우면 매일 운영 요약·주간 리포트·정산 준비 알림이 메일로 안 가고 어드민 벨·디스코드로만 간다. 예: jiwon@ur-team.com',
    text: true,
  },
  {
    key: 'operator_support_contact',
    label: '운영자 문의 연락처',
    hint: '비우면 셀러 화면의 문의 카드가 **아예 안 뜬다**(현재 상태). 전화·이메일·카카오 링크 중 하나',
    text: true,
  },
  {
    // 🔍 2026-09-16 (결재 `2026-09-16-ocr-license-automation.md`): 서류 OCR 자동 승인.
    //   ⚠️ `text: true` — 값이 'true'/'false' 문자열이라 숫자 검증 배열에 두면 저장이 거부된다.
    key: 'ocr_auto_verify_enabled',
    label: '서류 OCR 자동 승인',
    hint: "기본 꺼짐. 'true' 로 켜면 등록증 추출값이 전부 맞을 때 승인이 자동으로 난다. 켜기 전 S-OCR 절차(실사진 정확도)를 먼저 돌 것 — 자동 반려는 어떤 값으로도 켜지지 않는다",
    text: true,
  },
  {
    // 📮 2026-09-21: 이 게이트는 `OPS_GATES` 에만 있고 **켤 화면이 없었다** — 코드에만 존재하고
    //   영영 OFF 로 남는 모양이다(`ops-gate-reachable` 이 잡았다). CI 가 스택된 PR 에는 안 돌아
    //   묻혀 있던 결함이다.
    //   ⚠️ `text: true` — 값이 'true'/'false' 문자열이라 숫자 검증 배열에 두면 저장이 거부된다.
    key: 'store_owner_notice_enabled',
    label: '사장님 매장 등록 통보(알림톡)',
    hint: "기본 꺼짐. 'true' 로 켜도 템플릿 `store_listed`(카카오 검수 통과)가 alimtalk_approved_templates 에 없으면 안 나간다. 자동 발송은 없고 /admin/store-owner 에서 눌러야 나간다 — 켜기 전 S-OWNERNOTICE 절차",
    text: true,
  },
  {
    // 📮 2026-10-18 (대표 "4,5,6번 하자"): 자동 안내 셋 — 전부 기본 꺼짐. ⚠️ `text: true`('true'/'false' 문자열).
    key: 'seller_daily_report_enabled',
    label: '사장님 일일 리포트 메일',
    hint: "기본 꺼짐. 'true' 면 승인된 사장님 전원에게 어제 판매·사용·후기를 아침에 메일로(활동 0 인 날은 안 보냄). 켜기 전 S-NUDGES",
    text: true,
  },
  {
    key: 'review_request_enabled',
    label: '이용권 사용 다음 날 후기 요청',
    hint: "기본 꺼짐. 'true' 면 이용권을 쓴 다음 날 손님에게 앱 알림 1건(후기 안 쓴 경우만, 이용권당 1회). 켜기 전 S-NUDGES",
    text: true,
  },
  {
    key: 'seller_docs_nudge_enabled',
    label: '서류 빠진 사장님 보완 안내',
    hint: "기본 꺼짐. 'true' 면 심사 대기 중 서류가 빠진 매장에 가입 3일째·7일째 한 번씩 알림+메일. 켜기 전 S-NUDGES",
    text: true,
  },
  {
    key: 'agent_search_enabled',
    label: 'AI 비서 검색 창구(찾기 전용)',
    hint: "기본 꺼짐. 'true' 면 GET /api/agent/search 가 열려 AI 비서가 이용권을 찾아 우리 상세 주소를 건넬 수 있다(결제는 사람이 상세에서). 켜기 전 결재 2026-10-19-ai-agent-channel · S-AGENT",
    text: true,
  },
  {
    key: 'agent_checkout_enabled',
    label: 'AI 비서 결제 링크(손님이 확인 후 결제)',
    hint: "기본 꺼짐. 'true' 면 GET /api/agent/checkout 이 금액과 결제 링크를 준다 — 손님이 링크를 열면 구매 창이 그 수량으로 열리고 직접 결제한다(AI 는 결제 안 함). 검색 창구도 켜져 있어야 동작. 켜기 전 S-AGENT-5·6",
    text: true,
  },
  {
    // 🏠 2026-10-24 생활 견적 — 참여권 카드 충전. 꺼져 있어도 사장님은 가입 무료 참여권으로 견적을 보낸다.
    key: 'home_service_charge_enabled',
    label: '생활 견적 참여권 카드 충전',
    hint: "기본 꺼짐. 'true' 면 /life/pro 에서 사장님이 참여권 묶음을 카드로 충전한다. 켜기 전 S-HOME 실결제 절차(5장 충전 → 견적 → 취소 반환).",
    text: true,
  },
  {
    // 🎁 2026-10-31 무상 체험 — 신청권(노쇼 방지 보증금) 카드 구매. 꺼져 있어도 가입 혜택 무료 3회는 쓴다. 화면: /admin/seeding
    key: 'seeding_pass_charge_enabled',
    label: '무상 체험 신청권 카드 구매',
    hint: "기본 꺼짐. 'true' 면 /my-seeding 에서 신청권 묶음을 카드로 산다. 켜기 전 S-SEED 실결제 절차(5장 구매 → 일정 제출 1장 → 매장 취소 반환).",
    text: true,
  },
  {
    // 🏠 2026-11-09 재방문 즉시 표시 SW(결재 2026-11-09-revisit-instant-shell). 2026-04-27 SW 사고 이력 — 기본 꺼짐. 끄면 손님 폰의 SW 가 다음 로드에 자기 해제.
    key: 'shell_sw_enabled',
    label: '재방문 즉시 표시(shell-sw)',
    hint: "기본 꺼짐. 'true' 면 손님 폰이 마지막 홈/상세 화면을 저장해 두고 재방문 때 서버를 기다리지 않고 바로 보여준다(로그인·결제·API 주소는 손대지 않음). 켜기 전 S-SHELLSW 절차(?__shellsw=1 로 자기 폰에서 카카오 로그인·결제 복귀 확인).",
    text: true,
  },
  {
    // ✉️ 2026-11-17 외국인 이용권 발급 이메일(worker/utils/voucher-email-send.ts). 발송은 결재 — 켜기 전 S-VMAIL.
    key: 'voucher_email_enabled',
    label: '외국인 이용권 발급 이메일',
    hint: "기본 꺼짐. 'true' 면 해외 간편결제 손님에게 결제 직후 이용권 링크 메일(en·ja·zh·ko)을 보낸다. 켜기 전 S-VMAIL 절차.",
    text: true,
  },
  {
    key: 'home_service_quotes_disabled',
    label: '생활 견적 운영 중지(비상)',
    hint: "기본 꺼짐(=운영). 'true' 면 손님 요청 접수와 사장님 견적 보내기가 멈춘다. 충전된 참여권은 그대로.",
    text: true,
  },
  {
    key: 'home_service_packages',
    label: '생활 견적 참여권 묶음(JSON)',
    hint: '예: [{"key":"p5","credits":5,"price":5000,"label":"5장"}] — 비우거나 형식이 틀리면 기본 묶음(5장 5,000 / 10장 9,000 / 30장 24,000).',
    text: true,
  },
  {
    // 💬 2026-10-10: 카카오톡 채널 챗봇으로 매장 관리(연결·오늘 판매·사용 처리·판매 중지). 스킬 자체는
    //   `KAKAO_SKILL_SECRET` 가 따로 켠다 — 이 값은 그 위의 **매장 관리** 명령만 연다.
    //   ⚠️ `text: true` — 값이 'true'/'false' 문자열이라 숫자 검증 배열에 두면 저장이 거부된다.
    key: 'kakao_bot_store_ops_enabled',
    label: '카카오톡 매장 관리(챗봇)',
    hint: "기본 꺼짐. 'true' 로 켜면 셀러 대시보드 [바우처 스캔] 화면에서 연결 코드를 받아 채널에서 `연결 123456` 으로 매장을 연결할 수 있다. 꺼져 있으면 연결·명령은 '준비 중' 이고 FAQ 는 그대로. 켜기 전 S-KAKAOBOT 절차",
    text: true,
  },
  {
    // 🕐 2026-09-21: 같은 이유로 노출 유예도 켤 자리가 없었다(숫자라 게이트 명부엔 안 잡힌다).
    //   0·빈값이면 마커를 **아예 안 쓴다** ⇒ 오늘과 byte-동일. 상한 168(=7일)은 코드가 클램프한다.
    key: 'store_exposure_grace_hours',
    label: '신규 매장 메인 노출 유예 (시간)',
    hint: '비우거나 0 이면 유예 없음(현재 상태 — 승인 즉시 노출). 24 를 넣으면 승인 후 24시간 동안 메인 피드에 안 뜬다. 매장 확인 통화가 끝나면 즉시 풀린다. 최대 168(7일)',
  },
  {
    key: 'pickup_unclaimed_cold_pct',
    label: '냉장·냉동 미수령 환불 (%)',
    hint: '대표 확정값 0(환불 없음 — 상품 폐기). 비우면 100(전액 환불)으로 동작한다',
  },
  {
    key: 'pickup_unclaimed_room_grace_days',
    label: '실온 미수령 유예 (일)',
    hint: '대표 확정값 3. 이 기간 안에 찾아가면 전액. 비우면 0(유예 없음)',
  },
  {
    key: 'pickup_unclaimed_room_pct',
    label: '실온 유예 경과 후 환불 (%)',
    hint: '비우면 100(전액). 유예 이후를 깎으려면 **명시해야** 한다',
  },
]

export default function AdminPlatformSettingsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [settings, setSettings] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  /** 저장 성공 횟수 — 자격 섹션이 입력칸을 닫고 '설정됨 · 끝4자리' 로 되돌리는 신호. */
  const [savedTick, setSavedTick] = useState(0)
  const h = { headers: { Authorization: `Bearer ${localStorage.getItem('admin_token')}` } }

  useEffect(() => {
    if (!localStorage.getItem('admin_token')) navigate('/admin/login', { replace: true })
  }, [navigate])

  // 🛡️ 2026-06-03 Tier2(대시보드): 수동 페칭 → useApiQuery. 편집형이라 데이터 도착 시 시드.
  const settingsQ = useApiQuery<Record<string, string>>(['admin', 'platform-settings'], '/api/admin/tools/settings', { select: (r: any) => (r?.success ? r.data || {} : {}) })
  const loading = settingsQ.isLoading
  /**
   * 🩸 **시드는 한 번만** (2026-08-02 대표 신고 "입력이 된건지 안된건지" — 실제 데이터 손실).
   *
   *   원래는 `settingsQ.data` 가 바뀔 때마다 **입력 폼 전체를 서버 값으로 덮어썼다.** 그런데 이 페이지는
   *   편집 폼이고, RQ 는 창 포커스 복귀 등으로 **사용자가 타이핑하는 중에도 리페치**한다.
   *   실제 시나리오: 토큰을 붙여넣고 → 다른 창에 다녀오고 → 돌아오면 리페치가 **방금 붙여넣은 값을
   *   서버의 옛 값으로 되돌려** 놓는다 → '저장' 을 눌러도 **옛 값이 다시 저장된다.**
   *   화면에는 여전히 "설정됨" 이 떠 있어서 성공한 것처럼 보인다.
   *   ⇒ 실측으로 확인: 대표가 새 토큰을 넣었는데 저장된 값의 해시가 옛 토큰과 같았다(길이는 우연히 동일).
   *
   *   고침: **첫 도착 때만 시드**한다. 이후 서버 값 반영이 필요하면 저장 성공 시 명시적으로 다시 시드한다.
   */
  const seeded = useRef(false)
  /**
   * 🩸 2026-08-25 — **서버가 준 스냅샷을 그대로 보관한다.** 저장은 이 스냅샷과 *다른* 키만 보낸다.
   *   왜 필요한지는 아래 `save()` 의 주석에 있다(전체를 보내면 저장이 통째로 실패한다).
   */
  const serverSnapshot = useRef<Record<string, string>>({})
  useEffect(() => {
    if (settingsQ.data && !seeded.current) {
      seeded.current = true
      serverSnapshot.current = settingsQ.data
      setSettings(settingsQ.data)
    }
  }, [settingsQ.data])

  function validateSetting(key: string, value: string): string | null {
    const n = Number(value)
    if (!Number.isFinite(n)) return `${key}: 숫자 값만 허용됩니다`
    if (n < 0) return `${key}: 0 이상이어야 합니다`
    // 수수료/할인율 (%) — 0~100 사이 (pct 표기 포함 — pg_reserve_pct 등)
    if (key.includes('rate') || key.includes('percent') || key.includes('pct')) {
      if (n < 0 || n > 100) return `${key}: 0~100 사이 값만 허용됩니다`
    }
    // 금액/딜 — 상한 1억
    if (key.includes('amount') || key.includes('fee') || key.includes('threshold') || key.includes('donation') || key.includes('reward')) {
      if (n > 100_000_000) return `${key}: 1억 이하여야 합니다`
    }
    // 일(days) — 1~365
    if (key.endsWith('_days')) {
      if (n < 0 || n > 365) return `${key}: 0~365일 사이여야 합니다`
    }
    return null
  }

  const save = async () => {
    // Pre-save validation
    for (const f of SETTINGS_FIELDS) {
      const v = settings[f.key] ?? f.default
      const err = validateSetting(f.key, v)
      if (err) { toast.error(err); return }
    }
    // [INV-CB] 커미션 예산 필드 — select 는 옵션값 검증, 숫자형만 validateSetting
    for (const f of COMMISSION_BUDGET_FIELDS) {
      const v = settings[f.key] ?? f.default
      if (f.options) {
        if (!f.options.some(o => o.value === v)) { toast.error(`${f.key}: 허용되지 않는 값`); return }
      } else if (f.pattern) {
        if (!f.pattern.re.test(String(v).trim())) { toast.error(`${f.label}: ${f.pattern.message}`); return }
      } else {
        const err = validateSetting(f.key, v)
        if (err) { toast.error(err); return }
      }
    }
    // 🥡 운영 정책 — **빈 값은 통과시킨다**(미설정 = 소비자에게 유리한 기본값). 텍스트형은 숫자 검증 제외.
    for (const f of OPS_POLICY_FIELDS) {
      const v = (settings[f.key] ?? '').trim()
      if (!v || f.text) continue
      const err = validateSetting(f.key, v)
      if (err) { toast.error(err); return }
    }
    setSaving(true)
    try {
      /**
       * 🩸 2026-08-25 — **바뀐 키만 보낸다. 전체를 보내면 저장이 반드시 실패한다.**
       *
       *   이 폼은 서버가 준 `platform_settings` **전체**로 시드된다(그 테이블의 모든 행).
       *   그런데 거기엔 설정이 아닌 것들이 잔뜩 들어 있다 — `cron_hb:*` 하트비트만 **129개**,
       *   그 밖에 `backup_chunk:*` 커서 등. 예전 코드는 그 전부를 `{ ...settings }` 로 PUT 했고,
       *   서버는 키 하나당 D1 write 를 **순차로** 돌린다. 무료 플랜은 인보케이션당 서브리퀘스트가
       *   50 이라, 200개짜리 페이로드는 **매번 한도에서 끊긴다** → 500 → 화면엔 "저장 실패".
       *   ⇒ 대표가 무엇을 입력하든 저장이 안 됐다. 값이 틀려서가 아니라 **페이로드가 커서**.
       *   (하트비트가 쌓이면서 조용히 넘어간 선이라, 8월 어느 날부터 이 페이지가 통째로 먹통이었다.)
       *
       * 🔒 빈 자격 값은 여전히 **보내지 않는다** — 이 endpoint 는 받은 키를 그대로 upsert 하므로
       *   빈 문자열을 보내면 저장돼 있던 토큰이 지워진다('교체'만 누르고 저장해도 날아간다).
       */
      const { payload, creds } = buildSettingsPayload(settings, serverSnapshot.current)
      if (Object.keys(payload).length === 0) {
        toast.info('변경된 값이 없습니다')
        return
      }
      await api.put('/api/admin/tools/settings', payload, h)
      /**
       * 🔎 **자격은 무엇이 바뀌었는지 말해 준다** — 위 필터가 조용히 걸러 내므로, 자격을 안 바꿨는데도
       *   "저장되었습니다" 만 뜨면 대표는 반영 여부를 알 길이 없다(실제로 그래서 옛 토큰이 남아 있었다).
       */
      toast.success(creds.length
        ? `설정 저장 · ${creds.join('·')} 교체됨`
        : t('admin.platformSettings.saveSuccess', { defaultValue: '설정이 저장되었습니다' }))
      // 저장분을 서버에서 되읽어 '설정됨' 표시(끝 4자리)를 새 값으로 갱신 — 시드는 여기서만 다시 연다.
      seeded.current = false
      await settingsQ.refetch().catch(() => undefined)
      setSavedTick(n => n + 1)
    } catch (err) {
      /**
       * 🩸 2026-08-25 — **서버가 이유를 말해 주는데 화면이 버렸다.**
       *   이 endpoint 는 검증 위반 시 400 + `error` 에 **어느 키가 왜 틀렸는지**를 담아 준다.
       *   그런데 여기서 통째로 삼키고 "저장 실패" 만 띄워, 대표가 토큰을 넣어도 왜 안 되는지
       *   알 길이 없었다(그날 왕복 4회). 401 은 api 인터셉터가 따로 처리하므로 여기 오면
       *   대개 검증 거부이거나 네트워크다 — **셋을 구분해서 말한다.**
       */
      const e = err as { response?: { status?: number; data?: { error?: string } } }
      const status = e?.response?.status
      const detail = e?.response?.data?.error
      toast.error(
        detail ? `저장 실패 — ${detail}`
          : status === 401 || status === 403 ? '저장 실패 — 세션이 끊겼습니다. 다시 로그인해 주세요.'
          : status ? `저장 실패 (HTTP ${status})`
          : '저장 실패 — 서버에 닿지 못했습니다(네트워크).',
      )
    }
    finally { setSaving(false) }
  }

  return (
    <AdminLayout title={t('admin.pages.platformSettings')}>
      <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6 lg:p-8">
        <DashboardPageHeader
          title={t('admin.pages.platformSettings')}
          subtitle={t('admin.platformSettings.subtitle', { defaultValue: '수수료율, 정책, 기본값 등 플랫폼 파라미터' })}
          icon={<Settings className="h-5 w-5" />}
          actions={
            <button onClick={save} disabled={saving}
              className="ur-btn ur-btn-md ur-btn-primary inline-flex items-center gap-1.5 disabled:opacity-50">
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              {t('admin.platformSettings.save', { defaultValue: '저장' })}
            </button>
          }
        />

        {/* 🛡️ 2026-05-25: KT Alpha 운영 seller 자동 생성 + admin_seller_id 자동 set */}
        <KtAlphaSystemSellerSection />

        {loading ? <DashboardLoading /> : (
          <>
          <div className="bg-white rounded-xl border border-gray-200 divide-y divide-gray-100">
            {SETTINGS_FIELDS.map(f => (
              <SettingRow
                key={f.key}
                label={f.label}
                hint={`${t('admin.platformSettings.defaultLabel', { defaultValue: '기본값' })}: ${f.default}`}
              >
                <input
                  value={settings[f.key] ?? f.default}
                  onChange={e => setSettings(prev => ({ ...prev, [f.key]: e.target.value }))}
                  className={settingControlCls('sm:w-24', 'text-right')}
                />
              </SettingRow>
            ))}
          </div>

          {/* 💸 [INV-CB] 커미션 예산 아비터 — 2026-07-04 재원 구조 개편. 활성화는 staging 검증 후. */}
          <div className="bg-white rounded-xl border border-gray-200">
            <div className="px-5 pt-4 pb-2">
              <h3 className="text-sm font-bold text-gray-900">커미션 예산 아비터 (INV-CB)</h3>
              <p className="text-xs text-gray-400 mt-0.5">
                플랫폼 부담 성장 커미션(핀 추천·멀티티어·영입자·에이전시)의 주문당 총액 캡.
                활성화 전 staging 실결제 검증 필수 — 설계: commission-funding-restructure.md
              </p>
            </div>
            <div className="divide-y divide-gray-100">
              {COMMISSION_BUDGET_FIELDS.map(f => (
                <SettingRow key={f.key} label={f.label} hint={f.hint}>
                  {f.options ? (
                    <Select
                      value={settings[f.key] ?? f.default}
                      onChange={e => setSettings(prev => ({ ...prev, [f.key]: e.target.value }))}
                      className={settingControlCls(undefined, 'sm:w-auto bg-white')}
                    >
                      {f.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </Select>
                  ) : (
                    <input
                      value={settings[f.key] ?? f.default}
                      onChange={e => setSettings(prev => ({ ...prev, [f.key]: e.target.value }))}
                      className={settingControlCls('sm:w-28', 'text-right')}
                    />
                  )}
                </SettingRow>
              ))}
            </div>
          </div>

          {/* 🥡 운영 정책 — 결정은 있었는데 넣을 화면이 없던 값들(2026-08-03 실측) */}
          <div className="bg-white rounded-xl border border-gray-200">
            <div className="px-5 pt-4 pb-2">
              <h3 className="text-sm font-bold text-gray-900">운영 정책 (미수령 · 문의 · 운영 알림)</h3>
              <p className="text-xs text-gray-400 mt-0.5">
                비워 두면 <span className="font-semibold text-gray-600">소비자에게 유리한 기본값</span>(전액 환불)으로 동작한다 — 0 이 아니다.
                미수령 정책의 실제 적용은 게이트 <code className="text-[11px]">pickup_unclaimed_policy_enabled</code>(기본 OFF, 시스템 모니터링)가 켜져야 한다.
              </p>
            </div>
            <div className="divide-y divide-gray-100">
              {OPS_POLICY_FIELDS.map(f => (
                <SettingRow key={f.key} label={f.label} hint={f.hint}>
                  <input
                    value={settings[f.key] ?? ''}
                    placeholder="미설정"
                    autoComplete="off" name={`ops-${f.key}`} // 브라우저가 로그인 아이디를 여기 채우지 않게(2026-11-26)
                    onChange={e => setSettings(prev => ({ ...prev, [f.key]: e.target.value }))}
                    className={settingControlCls(f.wide ? 'sm:w-[32rem]' : f.text ? 'sm:w-56' : 'sm:w-28', f.text ? '' : 'text-right')}
                  />
                </SettingRow>
              ))}
            </div>
          </div>

          {/* 📣 2026-08-19 (대표 확정): 소비자 홈 최상단 프로모 바 — 켜고 끄기 + 문구/버튼/색 */}
          <PromoBarSection settings={settings} setSettings={setSettings} />
          <MapMarkerSection settings={settings} setSettings={setSettings} />

          {/* ☁️ 진단용 Cloudflare 자격 — 입력칸이 없어 대표가 넣을 방법이 없던 것(2026-07-29) */}
          <CloudflareCredsSection settings={settings} setSettings={setSettings} savedTick={savedTick} onSave={save} saving={saving} />

          {/* 📊 Q10 캡 관측성 — 발동 이력 (order-commissions 가 Σ요청>예산 주문만 기록) */}
          <CommissionCapLogsSection />
          </>
        )}
      </div>
    </AdminLayout>
  )
}

// 🛡️ 2026-05-25: KT Alpha 운영 seller 자동 생성 + admin_seller_id 자동 set.
function KtAlphaSystemSellerSection() {
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function init() {
    if (!(await confirmDialog("'유어딜 공식 운영' system seller 자동 생성 + kt_alpha_admin_seller_id 자동 set. 진행하시겠습니까?"))) return
    setLoading(true)
    setError(null)
    try {
      const r = await api.post("/api/admin/kt-alpha/init-system-seller", {}, {
        headers: { Authorization: `Bearer ${localStorage.getItem("admin_token")}` },
      })
      if (r.data?.success) {
        setResult(r.data.message || "완료")
        toast.success(r.data.message || "system seller 설정 완료")
      } else {
        setError(r.data?.error || "실패")
      }
    } catch (err: any) {
      setError(err?.response?.data?.error || err?.message || "실패")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="bg-white border border-rule rounded-xl p-4">
      <h3 className="text-sm font-bold text-tone-warn mb-1">KT Alpha 운영 seller 자동 설정</h3>
      <p className="text-xs text-tone-warn mb-3">
        KT Alpha 자동발송 voucher_orders 가 누구 명의로 기록될지 결정. 기존 fallback (첫 approved seller) → '유어딜 공식 운영' 명의로 분리.<br/>
        클릭 1번 → sellers 신규 row 생성 (idempotent) + platform_settings.kt_alpha_admin_seller_id 자동 set.
      </p>
      <button
        onClick={init}
        disabled={loading}
        className="ur-btn ur-btn-sm ur-btn-primary disabled:opacity-50"
      >
        {loading ? "처리 중..." : "자동 설정"}
      </button>
      {result && <p className="mt-2 text-xs text-tone-ok font-bold">{result}</p>}
      {error && <p className="mt-2 text-xs text-tone-bad font-bold">{error}</p>}
    </div>
  )
}

// 📊 2026-07-05 (운영 감사 Q10): 커미션 예산 캡 발동 이력 — "캡이 언제 누굴 얼마 깎았나"를
//   어드민이 직접 확인. 발동 0건이면 안내문만(게이트 OFF/여유 예산 = 정상).
function CommissionCapLogsSection() {
  interface CapLog { id: number; order_id: number; budget_krw: number; requested_krw: number; granted_krw: number; detail: string | null; created_at: string }
  const logsQ = useApiQuery<CapLog[]>(
    ['admin', 'commission-budget-logs'],
    '/api/admin/tools/commission-budget-logs',
    { select: (r: any) => (r?.success ? r.data || [] : []) },
  )
  const logs = logsQ.data || []
  return (
    <div className="bg-white rounded-xl border border-gray-200">
      <div className="px-5 pt-4 pb-2">
        <p className="text-sm font-bold text-gray-900">커미션 캡 발동 이력</p>
        <p className="text-xs text-gray-400 mt-0.5">Σ요청 커미션이 주문 예산(수수료−PG준비금)을 넘어 비례/우선 축소가 실행된 주문 — 최근 100건</p>
      </div>
      {logs.length === 0 ? (
        <p className="px-5 pb-4 text-sm text-gray-400">발동 이력이 없습니다 (캡 OFF 또는 예산 내 정상)</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[11px] text-gray-400 border-b border-gray-100">
                <th className="px-5 py-2 font-semibold">주문</th>
                <th className="px-2 py-2 font-semibold text-right">예산</th>
                <th className="px-2 py-2 font-semibold text-right">요청</th>
                <th className="px-2 py-2 font-semibold text-right">배분</th>
                <th className="px-5 py-2 font-semibold">축별 내역 · 시각</th>
              </tr>
            </thead>
            <tbody>
              {logs.map(l => {
                let axes = ''
                try {
                  const d = JSON.parse(l.detail || '[]') as Array<{ key: string; requestedKrw: number; grantedKrw: number }>
                  axes = d.map(g => `${g.key} ${g.requestedKrw.toLocaleString()}→${g.grantedKrw.toLocaleString()}`).join(' · ')
                } catch { /* 표시용 */ }
                return (
                  <tr key={l.id} className="border-b border-gray-50 last:border-0">
                    <td className="px-5 py-2 font-semibold text-gray-900">#{l.order_id}</td>
                    <td className="px-2 py-2 text-right text-gray-600">{Number(l.budget_krw).toLocaleString()}</td>
                    <td className="px-2 py-2 text-right text-tone-bad font-semibold">{Number(l.requested_krw).toLocaleString()}</td>
                    <td className="px-2 py-2 text-right text-gray-900 font-semibold">{Number(l.granted_krw).toLocaleString()}</td>
                    <td className="px-5 py-2 text-[11px] text-gray-500">{axes}<span className="text-gray-300"> · {l.created_at}</span></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

