import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Markdown from 'react-markdown'
import { describe, expect, it, vi } from 'vitest'
import { findMarkdownAnchor, headingSlug, type AnchorElement } from './markdown-anchors'
import { fileRehypePlugins, fileRemarkPlugins } from './components/FileMarkdown'

vi.hoisted(() => {
  vi.stubGlobal('window', { antumi: undefined, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) })
})

function fakeElement(attrs: Record<string, string>): AnchorElement & { tag: string } {
  return {
    tag: attrs.tag ?? 'h2',
    getAttribute: (name: string) => attrs[name] ?? null
  }
}

function fakeRoot(elements: readonly (AnchorElement & { tag: string })[]) {
  return { querySelectorAll: () => elements }
}

describe('headingSlug', () => {
  it('generates GitHub-style slugs for Latin, punctuation, and CJK headings', () => {
    expect(headingSlug('Quick Start')).toBe('quick-start')
    expect(headingSlug('1. Setup & Run')).toBe('1-setup--run')
    expect(headingSlug('快速开始（macOS）')).toBe('快速开始macos')
    expect(headingSlug('API: foo_bar-baz')).toBe('api-foo_bar-baz')
    expect(headingSlug('???')).toBe('')
  })
})

describe('rehypeHeadingAnchors', () => {
  it('adds unique scoped data-anchor attributes and keeps manual IDs prefixed', () => {
    const html = renderToStaticMarkup(createElement(Markdown, {
      remarkPlugins: fileRemarkPlugins,
      rehypePlugins: fileRehypePlugins
    }, '# Notes\n\n## Notes\n\n## Notes-1\n\n### Hello<br>World\n\n<a id="custom"></a>\n\n## ???'))
    expect(html).toContain('<h1 data-anchor="notes">Notes</h1>')
    expect(html).toContain('<h2 data-anchor="notes-1">Notes</h2>')
    expect(html).toContain('<h2 data-anchor="notes-1-1">Notes-1</h2>')
    expect(html).toContain('<h3 data-anchor="hello-world">Hello<br/>World</h3>')
    expect(html).toContain('id="user-content-custom"')
    expect(html).toContain('<h2>???</h2>')
  })
})

describe('findMarkdownAnchor', () => {
  it('matches data-anchor, encoded CJK fragments, case-insensitive fallbacks, and sanitized IDs', () => {
    const quick = fakeElement({ tag: 'h2', 'data-anchor': 'quick-start' })
    const cjk = fakeElement({ tag: 'h2', 'data-anchor': '快速开始' })
    const manual = fakeElement({ tag: 'a', id: 'user-content-custom' })
    const footnote = fakeElement({ tag: 'li', id: 'user-content-user-content-fn-1' })
    const legacy = fakeElement({ tag: 'a', name: 'user-content-legacy' })
    const root = fakeRoot([quick, cjk, manual, footnote, legacy])

    expect(findMarkdownAnchor(root, '#quick-start')).toBe(quick)
    expect(findMarkdownAnchor(root, 'Quick-Start')).toBe(quick)
    expect(findMarkdownAnchor(root, '#%E5%BF%AB%E9%80%9F%E5%BC%80%E5%A7%8B')).toBe(cjk)
    expect(findMarkdownAnchor(root, '#custom')).toBe(manual)
    expect(findMarkdownAnchor(root, '#user-content-fn-1')).toBe(footnote)
    expect(findMarkdownAnchor(root, '#legacy')).toBe(legacy)
    expect(findMarkdownAnchor(root, '')).toBeNull()
    expect(findMarkdownAnchor(root, '#')).toBeNull()
    expect(findMarkdownAnchor(root, '#missing')).toBeNull()
    expect(findMarkdownAnchor(root, '#%E0%A4%A')).toBeNull()
  })

  it('prefers direct heading anchors over sanitized user-content- compatibility matches', () => {
    const plainHeading = fakeElement({ tag: 'h2', 'data-anchor': 'foo' })
    const manualAnchor = fakeElement({ tag: 'a', id: 'user-content-foo' })
    const literalPrefixedHeading = fakeElement({ tag: 'h2', 'data-anchor': 'user-content-foo' })
    const root = fakeRoot([plainHeading, manualAnchor, literalPrefixedHeading])

    expect(findMarkdownAnchor(root, '#foo')).toBe(plainHeading)
    expect(findMarkdownAnchor(root, '#user-content-foo')).toBe(literalPrefixedHeading)
  })
})
