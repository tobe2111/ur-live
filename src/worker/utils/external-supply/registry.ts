/**
 * 🔌 외부 공급처 목록 — 새 공급처(예: 식당 예약 회사)는 여기 한 줄을 더하면
 * 어드민 동기화·조회(`/api/admin/external-supply/*`)가 그대로 붙는다.
 */
import type { ExternalSupplier } from './types'
import { createOndaSupplier, type OndaEnv } from './onda/onda-supplier'

export type ExternalSupplyEnv = OndaEnv

const FACTORIES: Record<string, (env: ExternalSupplyEnv) => ExternalSupplier> = {
  onda: (env) => createOndaSupplier(env),
}

export const EXTERNAL_SUPPLIER_IDS = Object.keys(FACTORIES)

export function getExternalSupplier(env: ExternalSupplyEnv, id: string): ExternalSupplier | null {
  const f = Object.prototype.hasOwnProperty.call(FACTORIES, id) ? FACTORIES[id] : undefined
  return f ? f(env) : null
}
