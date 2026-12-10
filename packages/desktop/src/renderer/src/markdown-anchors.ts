type HastNode = {
  type: string
  value?: string
  tagName?: string
  properties?: Record<string, unknown>
  children?: HastNode[]
}

const HEADINGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6'])
const USER_CONTENT_PREFIX = 'user-content-'

function headingText(node: HastNode): string {
  if (node.type === 'text') return node.value ?? ''
  if (node.type === 'element' && node.tagName === 'br') return ' '
  return (node.children ?? []).map(headingText).join('')
}

// GitHub-style slug so README tables of contents match both Latin and CJK headings.
export function headingSlug(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-')
}

// Uses scoped data-anchor attributes instead of raw IDs so document headings cannot collide with host DOM IDs.
export function rehypeHeadingAnchors() {
  return (tree: HastNode): void => {
    const used = new Set<string>()
    const counts = new Map<string, number>()
    const walk = (node: HastNode): void => {
      if (node.type === 'element' && node.tagName && HEADINGS.has(node.tagName)) {
        const base = headingSlug(headingText(node))
        if (base) {
          let slug = base
          let suffix = counts.get(base) ?? 0
          while (used.has(slug)) {
            suffix += 1
            slug = `${base}-${suffix}`
          }
          counts.set(base, suffix)
          used.add(slug)
          node.properties = { ...node.properties, dataAnchor: slug }
        }
      }
      for (const child of node.children ?? []) walk(child)
    }
    walk(tree)
  }
}

export function decodeAnchorFragment(fragment: string): string {
  try {
    return decodeURIComponent(fragment)
  } catch {
    return fragment
  }
}

export type AnchorElement = {
  getAttribute(name: string): string | null
}

function directValuesOf(element: AnchorElement, attrs: readonly string[]): string[] {
  const values: string[] = []
  for (const attr of attrs) {
    const value = element.getAttribute(attr)
    if (value) values.push(value)
  }
  return values
}

function compatValuesOf(element: AnchorElement): string[] {
  const values: string[] = []
  for (const attr of ['id', 'name', 'data-anchor-alias']) {
    const value = element.getAttribute(attr)
    if (!value || !value.startsWith(USER_CONTENT_PREFIX)) continue
    const stripped = value.slice(USER_CONTENT_PREFIX.length)
    values.push(stripped)
    // rehype-sanitize prefixes IDs unconditionally, so GFM footnotes end up double-prefixed.
    if (stripped.startsWith(USER_CONTENT_PREFIX)) values.push(stripped.slice(USER_CONTENT_PREFIX.length))
  }
  return values
}

export function findMarkdownAnchor<T extends AnchorElement>(
  root: { querySelectorAll(selectors: string): Iterable<T> },
  fragment: string
): T | null {
  const raw = fragment.replace(/^#/, '')
  if (!raw) return null
  const decoded = decodeAnchorFragment(raw)
  const direct = new Set([decoded, raw])
  const compat = new Set([decoded, raw, `${USER_CONTENT_PREFIX}${decoded}`, `${USER_CONTENT_PREFIX}${raw}`])
  if (decoded.startsWith(USER_CONTENT_PREFIX)) compat.add(decoded.slice(USER_CONTENT_PREFIX.length))
  const candidates = [...root.querySelectorAll('[data-anchor], [data-anchor-alias], [id], a[name]')]

  // Check exact heading anchors first, then exact IDs/names, then sanitized user-content- fallbacks.
  for (const element of candidates) {
    if (directValuesOf(element, ['data-anchor']).some((value) => direct.has(value))) return element
  }
  for (const element of candidates) {
    if (directValuesOf(element, ['id', 'name']).some((value) => direct.has(value))) return element
  }
  for (const element of candidates) {
    if (compatValuesOf(element).some((value) => compat.has(value))) return element
  }
  const directLower = new Set([...direct].map((value) => value.toLowerCase()))
  for (const element of candidates) {
    if (directValuesOf(element, ['data-anchor']).some((value) => directLower.has(value.toLowerCase()))) return element
  }
  for (const element of candidates) {
    if (directValuesOf(element, ['id', 'name']).some((value) => directLower.has(value.toLowerCase()))) return element
  }
  const compatLower = new Set([...compat].map((value) => value.toLowerCase()))
  for (const element of candidates) {
    if (compatValuesOf(element).some((value) => compatLower.has(value.toLowerCase()))) return element
  }
  return null
}
