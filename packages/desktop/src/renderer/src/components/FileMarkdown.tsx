import { t, tr, useLocale } from '../i18n'
import { createContext, useContext, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import Markdown, { type Components } from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize'
import type { ResolvedFile } from '@antumi/protocol'
import { rehypeMath, remarkFileGenerics, remarkMathSyntax, remarkPlugins } from '../markdown-syntax'
import { codeBlockOf } from '../markdown-code-block'
import { extractFrontmatter, type FrontmatterEntry } from '../markdown-frontmatter'
import { showChatFile } from '../file-actions'
import type { FileScope } from '../file-tabs'
import type { MarkdownThemePack } from '../markdown-theme-packs'
import { ChatDiagram } from './ChatDiagram'
import { CopyButton } from './CopyButton'
import { ImageViewer, type ViewerImage } from './ImageViewer'
import { MarkdownSurface } from './MarkdownSurface'
import { readingStyle, useReadingStyle, type ReadingPreferences } from '../reading-style'
import { isAbsolutePath, isImagePath, linkTarget, previewUrl, urlPath, type FileReference } from '../file-links'

// Relative links and images belong to this document, including on Windows.
export function markdownFileReference(href: string, path: string): FileReference | null {
  const target = linkTarget(href)
  if (target?.kind !== 'file') return null
  if (isAbsolutePath(target.path)) return target
  const relative = target.path.split(/[\\/]/).map(encodeURIComponent).join('/')
  const resolved = linkTarget(new URL(relative, `file://${urlPath(path)}`).href)
  return resolved?.kind === 'file' ? { path: resolved.path, line: target.line } : null
}

export const fileRemarkPlugins = [...remarkPlugins, remarkFileGenerics, remarkMathSyntax]
const schema: typeof defaultSchema = {
  ...defaultSchema,
  attributes: {
    ...defaultSchema.attributes,
    blockquote: [...(defaultSchema.attributes?.blockquote ?? []), ['className', 'chat-alert'], ['dataAlert', 'note', 'tip', 'important', 'warning', 'caution']],
    code: [['className', /^language-./, 'math-inline', 'math-display']]
  }
}
const sanitizeFile = () => rehypeSanitize(schema)
export const fileRehypePlugins = [rehypeRaw, sanitizeFile, rehypeMath, rehypeHighlight]

type FileMarkdownScope = {
  file: ResolvedFile
  scope: FileScope
}

const FileMarkdownContext = createContext<FileMarkdownScope | null>(null)
// Prevent wrapping <img> in a zoom <button> inside interactive or content-restricted parents (<a>, <summary>, <picture>).
const InsideRestrictedImageParent = createContext(false)

function viewerImage(path: string, src: string): ViewerImage {
  return { id: src, name: path, width: 0, height: 0, src }
}

function FileMarkdownImage({ path, src, alt, width, height }: {
  path: string
  src: string
  alt?: string
  width?: string | number
  height?: string | number
}) {
  const [openSrc, setOpenSrc] = useState<string | null>(null)
  const [missingSrc, setMissingSrc] = useState<string | null>(null)
  const missing = missingSrc === src
  const open = openSrc === src
  if (missing) {
    return <span className="muted chat-image-missing" title={path}>{tr('ChatMarkdown.imageIsNoLongerAvailable', { value1: path.split(/[\\/]/).at(-1) || path })}</span>
  }
  const name = alt?.trim()
  const label = name ? t('FileImage.viewFullImage', { name }) : t('FileImage.clickToViewFullImage')
  return (
    <>
      <button
        type="button"
        className="file-markdown-image"
        title={t('FileImage.clickToViewFullImage')}
        aria-label={label}
        onClick={() => {
          // Clicking a button does not clear a prior text selection, which would otherwise reopen FileSelectionComment behind the dialog.
          window.getSelection()?.removeAllRanges()
          setOpenSrc(src)
        }}
      >
        <img src={src} alt={alt ?? ''} width={width} height={height} loading="lazy" draggable={false} onError={() => { setMissingSrc(src); setOpenSrc(null) }} />
      </button>
      {open && createPortal(
        <ImageViewer images={[viewerImage(path, src)]} index={0} onIndex={() => {}} onClose={() => setOpenSrc(null)} />,
        document.body
      )}
    </>
  )
}

function FileFrontmatter({ entries, reading }: { entries: readonly FrontmatterEntry[]; reading?: ReadingPreferences }) {
  const savedReading = useReadingStyle()
  return (
    <details className="file-frontmatter" style={reading ? readingStyle(reading) : savedReading}>
      <summary className="file-frontmatter-summary">
        <span className="file-frontmatter-label">{t('FileMarkdown.frontmatter')}</span>
        <span className="file-frontmatter-keys">{entries.map((entry) => entry.key).join(', ')}</span>
      </summary>
      <dl className="file-frontmatter-list">
        {entries.map((entry) => (
          <div key={entry.key} className="file-frontmatter-row">
            <dt title={entry.key}>{entry.key}</dt>
            <dd>
              {entry.value.kind === 'list'
                ? <span className="file-frontmatter-tags">{entry.value.items.map((item, index) => <span key={`${index}:${item}`} className="file-frontmatter-tag">{item}</span>)}</span>
                : entry.value.text}
            </dd>
          </div>
        ))}
      </dl>
    </details>
  )
}

// Module-level components so parent rerenders do not remount ChatDiagram or FileMarkdownImage.
const pre: Components['pre'] = ({ node, ...props }) => {
  const { language, source, diagram } = codeBlockOf(node)
  if (diagram) return <ChatDiagram source={source} code={<pre className="code__pre" {...props} />} />
  return (
    <div className="chat-code">
      <div className="chat-code-header">
        <span className="chat-code-language">{language ?? ''}</span>
        <span className="chat-code-actions">
          <CopyButton text={source} label={t('ChatContextMenu.copyCode')} />
        </span>
      </div>
      <pre className="code__pre" {...props} />
    </div>
  )
}

const components: Components = {
  pre,
  a: ({ href, children, title }) => {
    const context = useContext(FileMarkdownContext)
    const content = <InsideRestrictedImageParent.Provider value={true}>{children}</InsideRestrictedImageParent.Provider>
    const reference = context && href ? markdownFileReference(href, context.file.path) : null
    if (context && reference) return <button type="button" className="chat-link" title={reference.path} onClick={() => void showChatFile(context.scope, reference)}>{content}</button>
    return <a href={href} title={title} target={href?.startsWith('#') ? undefined : '_blank'} rel="noreferrer">{content}</a>
  },
  summary: ({ node: _node, children, ...props }) => (
    <summary {...props}>
      <InsideRestrictedImageParent.Provider value={true}>{children}</InsideRestrictedImageParent.Provider>
    </summary>
  ),
  picture: ({ node: _node, children, ...props }) => (
    <picture {...props}>
      <InsideRestrictedImageParent.Provider value={true}>{children}</InsideRestrictedImageParent.Provider>
    </picture>
  ),
  img: ({ src, alt, width, height }) => {
    const context = useContext(FileMarkdownContext)
    const restricted = useContext(InsideRestrictedImageParent)
    const reference = context && typeof src === 'string' ? markdownFileReference(src, context.file.path) : null
    if (reference && isImagePath(reference.path)) {
      const url = previewUrl(reference.path)
      return restricted
        ? <img src={url} alt={alt ?? ''} width={width} height={height} loading="lazy" draggable={false} />
        : <FileMarkdownImage path={reference.path} src={url} alt={alt} width={width} height={height} />
    }
    if (restricted) return <span>{alt || t('FileMarkdown.image')}</span>
    return <a href={typeof src === 'string' ? src : undefined} target="_blank" rel="noreferrer">{alt || t('FileMarkdown.image')}</a>
  }
}

export function FileMarkdown({ text, file, scope, theme = 'default', packs = [], reading }: { text: string; file: ResolvedFile; scope: FileScope; theme?: string; packs?: readonly MarkdownThemePack[]; reading?: ReadingPreferences }) {
  useLocale((state) => state.locale)
  const { entries: frontmatter, body } = useMemo(() => extractFrontmatter(text), [text])
  const context = useMemo(() => ({ file, scope }), [file, scope])
  return <>
    {frontmatter.length > 0 && <FileFrontmatter entries={frontmatter} reading={reading} />}
    <MarkdownSurface className="file-markdown" theme={theme} packs={packs} reading={reading}>
      <FileMarkdownContext.Provider value={context}>
        <Markdown remarkPlugins={fileRemarkPlugins} rehypePlugins={fileRehypePlugins} components={components}>{body}</Markdown>
      </FileMarkdownContext.Provider>
    </MarkdownSurface>
  </>
}
