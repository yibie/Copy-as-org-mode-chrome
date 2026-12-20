import { test } from 'node:test'
import assert from 'node:assert/strict'
import { titleAndUrl } from '../src/title-and-url'

test('title on the first line, bare url on the second', () => {
  assert.equal(titleAndUrl('Never Gonna [Give] You Up', 'https://a.com/x?y=1').org,
    'Never Gonna [Give] You Up\nhttps://a.com/x?y=1')
})

test('a multi-line link text becomes one line', () => {
  assert.equal(titleAndUrl('  Some\n  link\ttext ', 'https://a.com').org, 'Some link text\nhttps://a.com')
})

test('an empty title falls back to the url', () => {
  assert.equal(titleAndUrl(' \n', 'https://a.com').org, 'https://a.com\nhttps://a.com')
})

test('html is escaped', () => {
  assert.equal(titleAndUrl('a<b>&', 'https://a.com/?q="x"').html,
    'a&lt;b&gt;&amp;<br><a href="https://a.com/?q=&quot;x&quot;">https://a.com/?q=&quot;x&quot;</a>')
})
