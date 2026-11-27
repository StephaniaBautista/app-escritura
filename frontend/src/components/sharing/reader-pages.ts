import type { BlockOutline, SharedDocument } from '@/services/sharing'

export interface ReaderPage {
  key: string
  pageId: string | null
  title: string
  blocks: BlockOutline[]
}

export function readerPages(doc: SharedDocument, startTitle: string): ReaderPage[] {
  const pages: ReaderPage[] = []
  if (doc.blocks.some((block) => block.text.trim().length > 0)) {
    pages.push({ key: 'root', pageId: null, title: startTitle, blocks: doc.blocks })
  }
  for (const child of doc.children) {
    pages.push({ key: child.id, pageId: child.id, title: child.title, blocks: child.blocks })
  }
  return pages
}
