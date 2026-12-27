import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { chromium, _electron as electron } from 'playwright'
import { preview } from 'vite'

const require = createRequire(import.meta.url)

async function exerciseEditor(page) {
  page.setDefaultTimeout(10000)
  const download = page.getByRole('button', { name: 'Download brief' })
  const title = page.getByRole('textbox', { name: 'Title' })
  const body = page.getByRole('textbox', { name: 'Details' })
  assert.equal(await download.isDisabled(), true)
  await title.fill('Launch plan')
  await body.fill('Prepare drafts.\n\nReview together.')
  assert.equal(await page.getByRole('status').textContent(), 'Saved locally')
  await page.reload()
  assert.equal(await title.inputValue(), 'Launch plan')
  assert.equal(await body.inputValue(), 'Prepare drafts.\n\nReview together.')
  assert.equal(await page.locator('#count').textContent(), '6 words')
  return download
}

test('web build saves, reloads and exports a brief, including with storage blocked', async (t) => {
  const dist = dirname(require.resolve('@briefroom/web/index.html'))
  const server = await preview({
    root: dirname(dist),
    configFile: false,
    preview: { host: '127.0.0.1', port: 0 },
  })
  t.after(() => server.close())
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 375, height: 750 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(server.resolvedUrls.local[0])
  const download = await exerciseEditor(page)
  const [firstFile] = await Promise.all([page.waitForEvent('download'), download.click()])
  assert.equal(firstFile.suggestedFilename(), 'brief.txt')
  assert.equal(
    await readFile(await firstFile.path(), 'utf8'),
    'Launch plan\n\nPrepare drafts.\n\nReview together.',
  )
  assert.equal(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth), true)
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new Error('Blocked')
      },
    })
  })
  await page.reload()
  await page.getByLabel('Details').fill('Keep this copy')
  assert.match(await page.getByRole('status').textContent(), /Unsaved/)
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button').click(),
  ])
  assert.equal(await readFile(await file.path(), 'utf8'), 'Keep this copy')
  assert.deepEqual(errors, [])
})

test('desktop loads the production web build and supports the same draft flow', async () => {
  const profile = await mkdtemp(join(tmpdir(), 'briefroom-test-'))
  try {
    const app = await electron.launch({
      executablePath: require('electron'),
      args: [
        ...(process.platform === 'linux' ? ['--ozone-platform=headless', '--disable-gpu'] : []),
        `--user-data-dir=${profile}`,
        require.resolve('@briefroom/desktop'),
      ],
      timeout: 20000,
    })
    try {
      const page = await app.firstWindow({ timeout: 10000 })
      const button = await exerciseEditor(page)
      assert.ok(page.url().startsWith('file:'))
      // Electron owns downloads in the main process. Keep the export inside the test profile.
      const target = join(profile, 'brief.txt')
      const pending = await app.evaluateHandle(
        ({ session }, path) => ({
          done: new Promise((resolve) => {
            const timer = setTimeout(() => resolve('timeout'), 10000)
            session.defaultSession.once('will-download', (_, item) => {
              item.setSavePath(path)
              item.once('done', (_, state) => {
                clearTimeout(timer)
                resolve(state)
              })
            })
          }),
        }),
        target,
      )
      await button.click()
      assert.equal(await pending.evaluate((handle) => handle.done), 'completed')
      assert.equal(
        await readFile(target, 'utf8'),
        'Launch plan\n\nPrepare drafts.\n\nReview together.',
      )
    } finally {
      await app.close()
    }
  } finally {
    await rm(profile, { recursive: true, force: true, maxRetries: 3 })
  }
})
