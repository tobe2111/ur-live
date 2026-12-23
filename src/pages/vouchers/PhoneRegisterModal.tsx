/** 📱 교환권을 받을 휴대폰 번호 등록 창 — `VoucherDetailPage` 에서 분리(2026-12-23). 딜 교환과 카드 결제가 같이 쓴다. */
import { formatPhone } from '@/utils/format-phone'

export default function PhoneRegisterModal({ phone, setPhone, consent, setConsent, onClose, onSave }: {
  phone: string; setPhone: (v: string) => void; consent: boolean; setConsent: (v: boolean) => void; onClose: () => void; onSave: () => void
}) {
  return (
    <div className="fixed inset-0 z-[10100] flex items-end sm:items-center justify-center p-4 ur-veil" onClick={() => onClose()}>
      <div className="ur-glass ur-pop-card w-full max-w-sm p-5 overflow-hidden ur-dialog-in" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-[15px] font-bold text-gray-900 dark:text-white mb-2">휴대폰 번호 등록</h3>
        <p className="text-[12px] text-gray-600 dark:text-gray-300 mb-5">
          기프티쇼 교환권은 휴대폰 MMS 로 발송됩니다.<br/>
          발송 받을 번호를 입력해주세요.
        </p>
        <input
          type="tel" inputMode="numeric" maxLength={13}
          value={phone}
          onChange={(e) => setPhone(formatPhone(e.target.value))}
          onKeyDown={(e) => { if (e.key === 'Enter') onSave() }}
          placeholder="010-1234-5678"
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-[15px] text-gray-900 dark:text-white mb-3"
          autoFocus
        />

        {/* 🛡️ 2026-05-24: 개인정보보호법 — 수집·이용 동의 + 보유기간 명시. */}
        <label className="flex items-start gap-2 mb-3 cursor-pointer">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            className="mt-1 w-4 h-4 accent-gray-900"
          />
          <span className="text-[12px] text-gray-700 dark:text-gray-200 leading-relaxed">
            <b>휴대폰 번호 수집·이용에 동의</b>합니다 (필수)
            <br/>
            <span className="text-gray-500 dark:text-gray-400">
              · 수집 항목: 휴대폰 번호<br/>
              · 이용 목적: 기프티쇼 교환권 MMS 발송 / 알림톡 발송<br/>
              · 보유 기간: 회원 탈퇴 시까지 (탈퇴 후 즉시 파기)
            </span>
          </span>
        </label>

        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => { onClose(); setConsent(false) }}
            className="py-2 border border-gray-200 rounded-lg text-[15px] font-bold text-gray-700 dark:text-gray-200"
          >
            취소
          </button>
          <button
            onClick={() => onSave()}
            disabled={!phone || !consent}
            className="py-2 bg-brand text-white rounded-lg text-[15px] font-bold disabled:opacity-40"
          >
            저장하고 계속
          </button>
        </div>
      </div>
    </div>
  )
}
