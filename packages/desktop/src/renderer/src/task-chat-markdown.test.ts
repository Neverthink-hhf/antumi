import { composeMessage, handoffMessage, type ConversationMessage } from '@antumi/protocol'
import { describe, expect, it } from 'vitest'
import { taskChatMarkdown } from './task-chat-markdown'

describe('task chat Markdown', () => {
  const message: ConversationMessage = {
    sequence: 12, stageId: 'plan', conversationId: 'task-chat', role: 'user', agent: 'claude',
    eventKey: 'chat:opening:user', complete: true, text: 'Plan the release', createdAt: 20
  }

  it('keeps the recorded order, agent, Markdown and incomplete turns across stages', () => {
    const history: ConversationMessage[] = [
      message,
      { ...message, sequence: 15, role: 'assistant', text: '1. Check the tag\n2. Write **notes**' },
      { ...message, sequence: 22, stageId: 'run', agent: 'codex', text: handoffMessage('/handoff.md', 'Go ahead'), createdAt: 10, complete: false }
    ]
    expect(taskChatMarkdown('Release notes', history)).toBe([
      '# Release notes',
      '## #12 user · Claude Code\n\nPlan the release',
      '## #15 assistant · Claude Code\n\n1. Check the tag\n2. Write **notes**',
      '## #22 user · Codex · 回合未完成\n\nGo ahead\n'
    ].join('\n\n'))
  })

  it('preserves quoted text and the note without internal quote markers', () => {
    const text = composeMessage([{ text: 'Keep this detail', note: 'See above', source: 'item-1' }], 'Which step?')
    const markdown = taskChatMarkdown('Review', [{ ...message, text }])
    expect(markdown).toContain('Keep this detail')
    expect(markdown).toContain('See above')
    expect(markdown).toContain('Which step?')
    expect(markdown).not.toContain('item-1')
  })

  it('keeps the stored image count and marks a partial reply at the end of the transcript', () => {
    const markdown = taskChatMarkdown('Review', [
      { ...message, text: '（附了 2 张图片）' },
      { ...message, sequence: 13, role: 'assistant', complete: false, text: 'I have checked the first diagram.' }
    ])
    expect(markdown).toContain('（附了 2 张图片）')
    expect(markdown).toContain('## #13 assistant · Claude Code · 回合未完成\n\nI have checked the first diagram.')
  })

  it('does not download an empty chat or expose an internal handoff with no user note', () => {
    expect(() => taskChatMarkdown('Draft', [])).toThrow('可导出的消息')
    expect(() => taskChatMarkdown('Draft', [{ ...message, text: handoffMessage('/private/handoff.md') }])).toThrow('可导出的消息')
  })
})
