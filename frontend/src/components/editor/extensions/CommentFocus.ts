import { Extension } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

export interface CommentFocusState {
  blockIndex: number | null
  nonce: string | null
}

export const commentFocusKey = new PluginKey<CommentFocusState>('commentFocus')

export function commentDecorations(doc: Node, state: CommentFocusState): DecorationSet {
  if (state.blockIndex === null) return DecorationSet.empty
  const items: Decoration[] = []
  let index = 0
  doc.forEach((node, offset) => {
    if (index === state.blockIndex) {
      items.push(Decoration.node(offset, offset + node.nodeSize, { class: 'editor-comment-focus' }))
    }
    index += 1
  })
  return DecorationSet.create(doc, items)
}

export const CommentFocus = Extension.create({
  name: 'commentFocus',
  addProseMirrorPlugins() {
    return [new Plugin<CommentFocusState>({
      key: commentFocusKey,
      state: {
        init: () => ({ blockIndex: null, nonce: null }),
        apply(transaction, previous) {
          const next = transaction.getMeta(commentFocusKey) as CommentFocusState | undefined
          return next ?? previous
        },
      },
      props: {
        decorations: (state) => commentDecorations(state.doc, commentFocusKey.getState(state) ?? { blockIndex: null, nonce: null }),
      },
    })]
  },
})
