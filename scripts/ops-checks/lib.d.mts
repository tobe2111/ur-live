/** 타입 선언 — 구현·근거는 lib.mjs. */
export const UA: string
export const DB: { MAIN: string; ADS_LEADS: string; ADS_COMPANY: string }
export function isSelectOnly(sql: unknown): boolean
export function d1Select(dbId: string, sql: string, params?: unknown[]): Promise<Array<Record<string, any>>>
export function d1One(dbId: string, sql: string, params?: unknown[]): Promise<Record<string, any>>
export function httpStatus(url: string): Promise<number>
export function httpJson(url: string): Promise<{ status: number; body: any }>
export function ghJson(path: string): Promise<any>
export function toKst(utc: unknown): string
export function kstDate(offsetDays?: number, now?: number): string
export function won(n: unknown): string
export function num(n: unknown): string
export function esc(s: unknown): string
export class Report {
  constructor(title: string)
  title: string
  problems: string[]
  sections: Array<{ heading: string; lines: string[] }>
  unchecked: string[]
  problem(text: string): void
  section(heading: string, lines: Array<string | false | null | undefined>): void
  step(label: string, fn: () => Promise<void> | void): Promise<void>
  toJSON(opts?: { alwaysSend?: boolean; subjectOk?: string; subjectBad?: string }): { title: string; subject: string; problemCount: number; send: boolean; text: string; html: string }
}
export function renderText(r: Report, subject: string): string
export function renderHtml(r: Report, subject: string): string
export function saveReport(r: Report, opts?: { alwaysSend?: boolean; subjectOk?: string; subjectBad?: string }): ReturnType<Report['toJSON']>
