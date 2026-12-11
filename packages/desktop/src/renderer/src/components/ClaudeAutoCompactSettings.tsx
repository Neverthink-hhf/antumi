import { useEffect, useState } from 'react'
import { setChatSettings, useCore } from '../core-store'
import { t } from '../i18n'
import { SettingsRow, Toggle } from './SettingsControls'

// Claude Code infers a window for a model it does not know, which a CLI configured outside Antumi
// (ccswitch, say) can leave at 1M. An explicit window lets long chats compact before they grow that far.
const DEFAULT_WINDOW = 200_000
const MIN_WINDOW = 10_000
const MAX_WINDOW = 10_000_000

export function ClaudeAutoCompactSettings() {
  const tokens = useCore((state) => state.chatSettings?.claudeAutoCompactWindow)
  const [draft, setDraft] = useState('')
  const [invalid, setInvalid] = useState(false)
  useEffect(() => {
    setDraft(tokens == null ? '' : String(tokens))
    setInvalid(false)
  }, [tokens])
  // An older core keeps no window.
  if (tokens === undefined) return null
  const commit = () => {
    if (tokens === null) return
    const next = Number(draft)
    if (!Number.isInteger(next) || next < MIN_WINDOW || next > MAX_WINDOW) {
      setInvalid(true)
      return
    }
    setInvalid(false)
    if (next !== tokens) void setChatSettings({ claudeAutoCompactWindow: next })
  }
  return <>
    <SettingsRow
      label={t('ClaudeAutoCompactSettings.title')}
      description={t('ClaudeAutoCompactSettings.description')}
      control={(labelId) => (
        <Toggle labelId={labelId} checked={tokens !== null} onChange={(on) => void setChatSettings({ claudeAutoCompactWindow: on ? DEFAULT_WINDOW : null })} />
      )}
    />
    {tokens !== null && (
      <SettingsRow
        label={t('ClaudeAutoCompactSettings.window')}
        description={t('ClaudeAutoCompactSettings.windowDescription')}
        control={(labelId) => (
          <span className="settings-number">
            <input className="input" type="number" min={MIN_WINDOW} max={MAX_WINDOW} step={1000} inputMode="numeric"
              aria-labelledby={labelId} aria-invalid={invalid || undefined} value={draft}
              onChange={(event) => { setDraft(event.target.value); setInvalid(false) }}
              onBlur={commit}
              onKeyDown={(event) => { if (event.key === 'Enter') commit() }} />
            <span>{t('ClaudeAutoCompactSettings.tokens')}</span>
          </span>
        )}
      />
    )}
    {invalid && <p className="settings-row-description" role="alert">{t('ClaudeAutoCompactSettings.invalid', { min: MIN_WINDOW.toLocaleString(), max: MAX_WINDOW.toLocaleString() })}</p>}
  </>
}
