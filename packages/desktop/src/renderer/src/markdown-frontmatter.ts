import YAML from 'yaml'

export type FrontmatterValue =
  | { kind: 'text'; text: string }
  | { kind: 'list'; items: readonly string[] }

export type FrontmatterEntry = {
  key: string
  value: FrontmatterValue
}

// Bound the scan so a large Markdown file starting with a horizontal rule cannot trigger backtracking or a huge YAML parse.
const MAX_FRONTMATTER_CHARS = 16384
const FRONTMATTER = /^(?:\uFEFF)?---[ \t]*\r?\n(?![ \t]*\r?\n)([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false
  const proto: unknown = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function isPrimitive(value: unknown): value is string | number | boolean | null | undefined | Date {
  return value === null || value === undefined || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' || value instanceof Date
}

function formatPrimitive(value: string | number | boolean | null | undefined | Date): string {
  if (value === null || value === undefined) return ''
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? String(value) : value.toISOString()
  if (typeof value === 'string') return value.replace(/\r?\n$/, '')
  return String(value)
}

function formatValue(value: unknown): FrontmatterValue {
  if (isPrimitive(value)) return { kind: 'text', text: formatPrimitive(value) }
  if (Array.isArray(value)) {
    if (value.length === 0) return { kind: 'text', text: '[]' }
    if (value.every((item) => item !== null && item !== undefined && isPrimitive(item))) {
      const items = value.map(formatPrimitive)
      if (items.every((item) => item.length > 0)) return { kind: 'list', items }
    }
  }
  return { kind: 'text', text: YAML.stringify(value).trim() }
}

// Extracts a leading YAML mapping so files like SKILL.md or notes do not turn `---` into a setext heading.
export function extractFrontmatter(text: string): { entries: readonly FrontmatterEntry[]; body: string } {
  const head = text.length > MAX_FRONTMATTER_CHARS ? text.slice(0, MAX_FRONTMATTER_CHARS) : text
  const match = FRONTMATTER.exec(head)
  if (!match) return { entries: [], body: text }
  // Reject a truncated match at the 16 KiB boundary that did not reach a real newline or real EOF.
  if (match[0].length < text.length && !match[0].endsWith('\n')) return { entries: [], body: text }
  try {
    const doc = YAML.parseDocument(match[1] ?? '', { logLevel: 'silent' })
    if (doc.errors.length > 0) return { entries: [], body: text }
    const parsed: unknown = doc.toJS({ maxAliasCount: 25 })
    if (!isPlainObject(parsed)) return { entries: [], body: text }
    const entries = Object.entries(parsed)
      .filter(([key]) => key.trim().length > 0)
      .map(([key, value]) => ({ key, value: formatValue(value) }))
    if (entries.length === 0) return { entries: [], body: text }
    return { entries, body: text.slice(match[0].length) }
  } catch {
    return { entries: [], body: text }
  }
}
