/** 타입 선언 — 구현·근거는 judge.mjs. */
export const NOISE_ERROR: RegExp
export function isNoiseError(msg: unknown): boolean
export const FRONT_ERROR_ALERT: number
export function latestDeployVerdicts(runs: Array<{ name: string; status: string; conclusion: string | null; created_at?: string }>, names: string[]): Array<{ name: string; ok: boolean; missing?: boolean; conclusion?: string | null; at?: string }>
export function judgeKt(x: { lastSyncAt?: string | null; balance?: string | number | null; threshold?: string | number | null; now?: number }): Array<{ kind: 'sync' | 'balance'; text: string }>
export function judgeAiTeam(rows: Array<{ team: string; routine?: string | null; state: string; created_at: string }>, now?: number): Array<{ team: string; routine?: string | null; why: string }>
export type VitalsPage = { url: string; runs: Array<{ fcp: number; lcp: number; cls: number; tbt: number }>; failed: number }
export function parseVitals(stdout: string): VitalsPage[]
export const VITALS_LIMIT: { fcp: number; lcp: number; cls: number }
export function judgeVitals(pages: VitalsPage[]): Array<{ url: string; ok: boolean; fcp?: number; lcp?: number; cls?: number; why: string }>
export const YESTERDAY_UTC: { from: string; to: string }
export const LAST_24H: string
export const STRUCTURAL: RegExp[]
export const DOCS: string[]
export function staleStructural(changedFiles: string[]): string[]
