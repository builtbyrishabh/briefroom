import { formatBrief, readBrief } from '@briefroom/core'

const storageKey = 'briefroom.draft.v1'

export function mountBrief(root: HTMLElement) {
  root.innerHTML = `
    <header>
      <div class="brand">
        <svg width="33" height="32" viewBox="0 0 33 32" aria-hidden="true">
          <path d="M1 8 15 2v23L1 31Z" fill="#254bda"/>
          <path d="M10 7 24 1v23l-14 6Z" fill="#7796ff"/>
          <path d="M19 9 32 3v22l-13 6Z" fill="#173395"/>
        </svg>
        Briefroom
      </div>
      <span id="status" role="status">Local draft</span>
    </header>
    <main>
      <div class="intro">
        <h1>Draft a brief</h1>
        <p>What do you want to accomplish, and how will you know it’s done?</p>
      </div>
      <section aria-label="Brief editor">
        <input aria-label="Title" placeholder="Untitled brief" maxlength="160">
        <textarea aria-label="Details" placeholder="Describe your goal, the context and any constraints…"></textarea>
        <footer>
          <span id="count"></span>
          <button disabled>
            <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
              <path d="M10 2v10m-4-4 4 4 4-4M3 13v4h14v-4"/>
            </svg>
            Download brief
          </button>
        </footer>
      </section>
    </main>`

  const title = root.querySelector('input')
  const body = root.querySelector('textarea')
  const download = root.querySelector('button')
  const status = root.querySelector('#status')
  const count = root.querySelector('#count')
  if (!title || !body || !download || !status || !count) throw new Error('Incomplete editor markup')
  const draft = () => ({ title: title.value, body: body.value })

  const update = () => {
    const text = formatBrief(draft())
    const words = text ? text.split(/\s+/u).length : 0
    count.textContent = words === 1 ? '1 word' : `${words} words`
    download.disabled = !text
  }

  try {
    const saved = readBrief(localStorage.getItem(storageKey))
    title.value = saved.title
    body.value = saved.body
    if (title.value || body.value) status.textContent = 'Saved locally'
  } catch {
    status.textContent = 'Storage unavailable'
  }
  update()

  root.addEventListener('input', () => {
    update()
    try {
      localStorage.setItem(storageKey, JSON.stringify(draft()))
      status.textContent = 'Saved locally'
    } catch {
      status.textContent = 'Unsaved · download to keep a copy'
    }
  })

  download.addEventListener('click', () => {
    const file = new Blob([formatBrief(draft())], { type: 'text/plain;charset=utf-8' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(file)
    link.download = 'brief.txt'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  })
}
