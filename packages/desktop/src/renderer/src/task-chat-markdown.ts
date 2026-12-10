import { withoutQuoteMarkers, type ConversationMessage } from '@antumi/protocol'
import { saidText } from './chat-state'
import { t } from './i18n'
import { agentLabel } from './labels'

// Core's structured history is in sequence order across all stages, just as in a handoff.
export function taskChatMarkdown(title: string, messages: readonly ConversationMessage[]): string {
  const sections = messages.flatMap((message) => {
    const body = message.role === 'user' ? withoutQuoteMarkers(saidText(message.text)) : message.text
    if (!body.trim()) return []
    const status = message.complete ? '' : ` · ${t('TaskActions.incompleteTurn')}`
    return [`## #${message.sequence} ${message.role} · ${agentLabel(message.agent)}${status}\n\n${body}`]
  })
  if (!sections.length) throw new Error(t('TaskActions.noMessagesToExport'))
  return [`# ${title}`, ...sections].join('\n\n') + '\n'
}
