import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatBrief, readBrief } from '@briefroom/core'

test('an absent, malformed or incompatible save opens an empty brief', () => {
  for (const input of [null, '{', 'null', '{"title":0,"body":"hello"}']) {
    assert.deepEqual(readBrief(input), { title: '', body: '' })
  }
})

test('saving preserves edits and exporting preserves paragraph breaks', () => {
  const draft = { title: '  Research  ', body: 'One\n\nTwo\n' }
  assert.deepEqual(readBrief(JSON.stringify(draft)), draft)
  assert.equal(formatBrief(draft), 'Research\n\nOne\n\nTwo')
})

test('export skips missing fields', () => {
  assert.equal(formatBrief({ title: '', body: 'A goal' }), 'A goal')
  assert.equal(formatBrief({ title: ' ', body: '\n' }), '')
})
