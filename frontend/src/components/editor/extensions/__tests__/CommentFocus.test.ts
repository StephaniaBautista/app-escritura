import { Editor } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { describe, expect, it } from 'vitest'
import { CommentFocus, commentDecorations, commentFocusKey } from '../CommentFocus'

describe('comment focus decorations', () => {
  it('marks only the commented top-level block', () => {
    const editor = new Editor({ extensions: [StarterKit, CommentFocus], content: '<p>Uno.</p><p>Dos.</p><p>Tres.</p>' })
    const found = commentDecorations(editor.state.doc, { blockIndex: 1, nonce: 'c1' }).find()
    expect(found).toHaveLength(1)
    expect(found[0].from).toBe(editor.state.doc.child(0).nodeSize)
    const attrs = (found[0] as unknown as { type: { attrs: Record<string, unknown> } }).type.attrs
    expect(attrs).toMatchObject({ class: 'editor-comment-focus' })
    editor.destroy()
  })

  it('stores the focus block in the plugin state without touching the manuscript', () => {
    const editor = new Editor({ extensions: [StarterKit, CommentFocus], content: '<p>Uno.</p><p>Dos.</p>' })
    const before = editor.getJSON()
    editor.view.dispatch(editor.state.tr.setMeta(commentFocusKey, { blockIndex: 1, nonce: 'c1' }))
    expect(commentFocusKey.getState(editor.state)).toEqual({ blockIndex: 1, nonce: 'c1' })
    expect(editor.getJSON()).toEqual(before)
    editor.view.dispatch(editor.state.tr.setMeta(commentFocusKey, { blockIndex: null, nonce: null }))
    expect(commentFocusKey.getState(editor.state)?.blockIndex).toBeNull()
    editor.destroy()
  })
})
