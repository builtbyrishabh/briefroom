export type Brief = { title: string; body: string }

export function readBrief(saved: string | null): Brief {
  if (saved) {
    try {
      const data: unknown = JSON.parse(saved)
      if (
        data &&
        typeof data === 'object' &&
        'title' in data &&
        typeof data.title === 'string' &&
        'body' in data &&
        typeof data.body === 'string'
      ) {
        return { title: data.title, body: data.body }
      }
    } catch {
      // An interrupted or malformed local save should not prevent opening the editor.
    }
  }
  return { title: '', body: '' }
}

export function formatBrief({ title, body }: Brief): string {
  return [title.trim(), body.trim()].filter(Boolean).join('\n\n')
}
