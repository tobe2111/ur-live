/**
 * 🛡️ 2026-05-15: 셀러 promo 코드 관리 페이지.
 *
 * URL: /seller/promo-codes
 *
 * 기능:
 *   - 코드 생성 (코드명 + 할인율 + audience + 한도 + 만료)
 *   - 발급 코드 리스트 + 사용 통계
 *   - 코드 비활성화 (soft delete)
 *   - 카카오톡 share (단골에게 공유)
 */

import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Tag, Plus, Copy, Trash2, Share2, Users, CheckCircle2, Megaphone } from 'lucide-react'
import api from '@/lib/api'
import { useApiQuery } from '@/hooks/queries/useApiQuery'
import { toast } from '@/hooks/useToast'
import { getSellerToken, isSellerAuthenticated, redirectToLogin } from '@/lib/seller-auth'
import SellerLayout from '@/components/SellerLayout'
import BrandLoader from '@/components/brand/BrandLoader'
import { DashboardPageHeader } from '@/components/dashboard'
import { confirmDialog } from '@/components/ui/confirm-dialog'
import { formatKSTDate } from '@/utils/date'
import { Select } from '@/components/ui/select'
import { DateInput } from '@/components/ui/date-input'

interface PromoCode {
  id: number
  code: string
  discount_pct: number
  audience: 'all' | 'followers_only' | 'new_users_only' | string
  max_uses: number
  per_user_limit: number
  used_count: number
  is_active: number
  expires_at: string | null
  description: string | null
  redemption_count: number
  created_at: string
}

const AUDIENCE_LABEL: Record<string, string> = {
  all: '모두',
  followers_only: '단골만',
  new_users_only: '처음 온 손님',
}

export default function SellerPromoCodesPage() {
  const navigate = useNavigate()
  const headers = { Authorization: `Bearer ${getSellerToken()}` }

  // 🛡️ 2026-06-03 Tier2(대시보드): 수동 페칭 → useApiQuery.
  // 🏭 2026-06-04 (사용자 신고 403): /api/promo/* 는 인터셉터 seller_token 자동주입 prefix 가
  //   아님(/api/seller·/api/youtube·/api/supply 만) → 토큰 미부착 → 서버 requireAuth 가 유저세션으로
  //   인식(type!=='seller') → 403. create/delete 처럼 seller Bearer 헤더를 명시 전달.
  const { data: codes = [], isLoading: loading, refetch } = useApiQuery<PromoCode[]>(
    ['seller', 'promo-codes'], '/api/promo/seller/list',
    { select: (r: any) => (r?.success ? r.data || [] : []), headers },
  )
  const loadCodes = () => refetch()
  const [showCreate, setShowCreate] = useState(false)
  const [form, setForm] = useState({
    code: '',
    discount_pct: 10,
    audience: 'followers_only' as 'all' | 'followers_only' | 'new_users_only',
    max_uses: 100,
    per_user_limit: 1,
    expires_at: '',
    description: '',
  })
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!isSellerAuthenticated()) { redirectToLogin(navigate); return }
    loadCodes()
  }, [])


  async function createCode() {
    const code = form.code.trim().toUpperCase()
    if (!/^[A-Z0-9]{4,20}$/.test(code)) { toast.error('코드는 영어 대문자와 숫자로 네 글자부터예요'); return }
    if (form.discount_pct < 1 || form.discount_pct > 99) { toast.error('할인율은 1부터 99까지예요'); return }

    setSubmitting(true)
    try {
      const res = await api.post('/api/promo/create', {
        code,
        discount_pct: form.discount_pct,
        audience: form.audience,
        max_uses: form.max_uses,
        per_user_limit: form.per_user_limit,
        expires_at: form.expires_at || null,
        description: form.description,
      }, { headers })
      if (res.data?.success) {
        toast.success(`${code} 코드를 만들었어요`)
        setShowCreate(false)
        setForm({ ...form, code: '', description: '' })
        loadCodes()
      } else {
        toast.error(res.data?.error || '만들지 못했어요. 잠시 뒤 다시 눌러 주세요')
      }
    } catch (err) {
      const e = err as { response?: { data?: { error?: string } } }
      toast.error(e?.response?.data?.error || '만들지 못했어요. 잠시 뒤 다시 눌러 주세요')
    } finally {
      setSubmitting(false)
    }
  }

  async function deleteCode(id: number, code: string) {
    if (!(await confirmDialog(`${code} 코드를 그만 쓸까요? 이미 쓴 기록은 남아요.`))) return
    try {
      await api.delete(`/api/promo/${id}`, { headers })
      toast.success('이제 이 코드는 쓸 수 없어요')
      loadCodes()
    } catch {
      toast.error('처리하지 못했어요')
    }
  }

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code)
      toast.success('코드를 복사했어요')
    } catch { toast.error('복사하지 못했어요') }
  }

  async function shareCode(c: PromoCode) {
    const text = `${c.discount_pct}% 할인 코드: ${c.code}\n${c.description || ''}\n유어딜에서 결제할 때 넣어 주세요`
    if (navigator.share) {
      try { await navigator.share({ title: `${c.discount_pct}% 할인`, text }); return } catch { /* canceled */ }
    }
    try {
      await navigator.clipboard.writeText(text)
      toast.success('보낼 말을 복사했어요')
    } catch { toast.error('처리하지 못했어요') }
  }

  // 🛡️ 2026-05-15: 단골 전원에게 코드 push 알림 발송 (notify-followers 통합)
  async function pushToFollowers(c: PromoCode) {
    if (!(await confirmDialog(`단골 전원에게 "${c.code}" 코드를 알릴까요?`))) return
    try {
      const audienceLabel = c.audience === 'followers_only' ? '단골 전용' : c.audience === 'new_users_only' ? '신규 전용' : '모두'
      const res = await api.post('/api/seller-public/notify-followers', {
        title: `${c.discount_pct}% 할인 코드 ${c.code}`,
        message: `${c.description || audienceLabel + ' 할인'}. 결제할 때 코드를 넣어 주세요`,
        url: '/group-buy',
        reason: 'custom',
      }, { headers })
      if (res.data?.success) {
        const sent = res.data.data?.sent ?? 0
        const total = res.data.data?.total_followers ?? 0
        toast.success(`단골 ${total}명 중 ${sent}명에게 보냈어요`)
      } else {
        toast.error(res.data?.error || '보내지 못했어요')
      }
    } catch (err) {
      const e = err as { response?: { status?: number; data?: { error?: string } } }
      if (e?.response?.status === 429) toast.error('조금 뒤에 다시 보내 주세요. 10분에 다섯 번까지예요')
      else toast.error(e?.response?.data?.error || '보내지 못했어요')
    }
  }

  return (
    <SellerLayout title="할인 코드">
      <div className="mx-auto max-w-5xl space-y-4">
        <DashboardPageHeader
          title="할인 코드"
          subtitle="단골이나 새 손님에게 줄 할인 코드를 만들어요"
          icon={<Tag className="h-5 w-5" />}
        />

        {/* 신규 발급 */}
        {!showCreate ? (
          <button
            onClick={() => setShowCreate(true)}
            className="ur-btn ur-btn-lg ur-btn-primary w-full flex items-center justify-center gap-2 shadow-md"
          >
            <Plus className="w-4 h-4" /> 할인 코드 만들기
          </button>
        ) : (
          <div className="bg-white rounded-[var(--dash-radius,16px)] p-5 border border-gray-200 space-y-3">
            <p className="text-sm font-bold text-gray-900">새 할인 코드</p>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">코드 (영어 대문자, 숫자)</label>
              <input
                value={form.code}
                onChange={e => setForm(f => ({ ...f, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20) }))}
                placeholder="DANGOL10"
                className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm text-gray-900 font-mono focus:border-brand focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">할인율 (%)</label>
                <input
                  type="number" min="1" max="99"
                  value={form.discount_pct}
                  onChange={e => setForm(f => ({ ...f, discount_pct: Number(e.target.value) }))}
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm text-gray-900 focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">대상</label>
                <Select
                  value={form.audience}
                  onChange={e => setForm(f => ({ ...f, audience: e.target.value as typeof f.audience }))}
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm text-gray-900 focus:border-brand focus:outline-none"
                >
                  <option value="followers_only">단골만</option>
                  <option value="new_users_only">처음 온 손님만</option>
                  <option value="all">모두</option>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">모두 몇 번까지 (0은 제한 없음)</label>
                <input
                  type="number" min="0" max="100000"
                  value={form.max_uses}
                  onChange={e => setForm(f => ({ ...f, max_uses: Number(e.target.value) }))}
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm text-gray-900 focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">한 사람이 몇 번까지</label>
                <input
                  type="number" min="1" max="100"
                  value={form.per_user_limit}
                  onChange={e => setForm(f => ({ ...f, per_user_limit: Number(e.target.value) }))}
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm text-gray-900 focus:border-brand focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">언제까지 (선택)</label>
              <DateInput
                type="date"
                value={form.expires_at}
                onChange={e => setForm(f => ({ ...f, expires_at: e.target.value }))}
                className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm text-gray-900 focus:border-brand focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">설명 (선택)</label>
              <input
                value={form.description}
                onChange={e => setForm(f => ({ ...f, description: e.target.value.slice(0, 200) }))}
                placeholder="단골 감사 이벤트"
                className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm text-gray-900 focus:border-brand focus:outline-none"
              />
            </div>
            <div className="flex gap-2">
              <button onClick={() => setShowCreate(false)} className="flex-1 py-2.5 bg-gray-100 text-gray-700 rounded-lg text-sm font-bold">취소</button>
              <button onClick={createCode} disabled={submitting} className="ur-btn ur-btn-md ur-btn-primary flex-1">
                {submitting ? '만드는 중' : '만들기'}
              </button>
            </div>
          </div>
        )}

        {/* 코드 리스트 */}
        {loading ? (
          <BrandLoader />
        ) : codes.length === 0 ? (
          <div className="bg-white rounded-[var(--dash-radius,16px)] p-8 border border-gray-200 text-center">
            <Tag className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <p className="text-sm font-bold text-gray-900">아직 만든 코드가 없어요</p>
          </div>
        ) : (
          <div className="space-y-2">
            {codes.map(c => (
              <div key={c.id} className={`bg-white rounded-[var(--dash-radius,16px)] p-4 border ${c.is_active ? 'border-gray-200' : 'border-gray-100 opacity-60'}`}>
                <div className="flex items-start justify-between mb-2">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline gap-2">
                      <code className={`font-mono text-base font-extrabold ${c.is_active ? 'text-brand-text' : 'text-gray-400'}`}>{c.code}</code>
                      <span className="px-1.5 py-0.5 bg-brand-tint text-brand-text rounded text-[10px] font-bold">{c.discount_pct}%</span>
                      <span className="text-[10px] text-gray-500">{AUDIENCE_LABEL[c.audience] || c.audience}</span>
                      {!c.is_active && <span className="text-[10px] text-gray-400">사용 안 함</span>}
                    </div>
                    {c.description && <p className="text-xs text-gray-600 mt-0.5">{c.description}</p>}
                    <div className="flex items-center gap-3 mt-1.5 text-[11px] text-gray-500">
                      <span className="flex items-center gap-1"><Users className="w-3 h-3" /> 사용 {c.redemption_count}{c.max_uses > 0 && `/${c.max_uses}`}</span>
                      <span>1인당 {c.per_user_limit}회</span>
                      {c.expires_at && <span>~{formatKSTDate(c.expires_at)}</span>}
                    </div>
                  </div>
                  {c.is_active && (
                    <div className="flex gap-1 shrink-0">
                      <button onClick={() => copyCode(c.code)} className="p-1.5 hover:bg-gray-100 rounded" aria-label="코드 복사">
                        <Copy className="w-3.5 h-3.5 text-gray-600" />
                      </button>
                      <button onClick={() => shareCode(c)} className="p-1.5 hover:bg-gray-100 rounded" aria-label="공유">
                        <Share2 className="w-3.5 h-3.5 text-gray-600" />
                      </button>
                      <button
                        onClick={() => pushToFollowers(c)}
                        className="p-1.5 hover:bg-brand-tint rounded"
                        aria-label="단골에게 알림"
                      >
                        <Megaphone className="w-3.5 h-3.5 text-brand-text" />
                      </button>
                      <button onClick={() => deleteCode(c.id, c.code)} className="p-1.5 hover:bg-gray-100 rounded" aria-label="그만 쓰기">
                        <Trash2 className="w-3.5 h-3.5 text-tone-bad" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

      </div>
    </SellerLayout>
  )
}
