import test from 'node:test'
import assert from 'node:assert/strict'
import picker from '../desktop/tenor-media.cjs'

test('Tenor website search handles spaces, Persian and punctuation without changing the route', () => {
  assert.equal(picker.searchURL('  dancing    cat '), 'https://tenor.com/search/dancing-cat-gifs')
  assert.equal(decodeURIComponent(picker.searchURL('خنده')), 'https://tenor.com/search/خنده-gifs')
  assert.equal(picker.searchURL('a/b?c#d'), 'https://tenor.com/search/a%2Fb%3Fc%23d-gifs')
  assert.equal(picker.searchURL('  '), 'https://tenor.com/search/reactions-gifs')
})

test('Tenor links and GIF downloads stay on their respective origins', () => {
  assert.ok(picker.tenorPage('https://tenor.com/view/reaction-123'))
  assert.ok(!picker.tenorPage('https://tenor.com.invalid/search'))
  for (const link of [
    'http://media.tenor.com/a.gif',
    'https://tenor.com/a.gif',
    'https://media.tenor.com.invalid/a.gif',
    'file:///a.gif',
    'https://media.tenor.com/h.mp4',
    'https://media.tenor.com@invalid.com/x.gif',
  ]) {
    assert.equal(picker.gifURL(link), undefined)
  }
  assert.ok(picker.gifURL('https://media1.tenor.com/m/a/b.gif'))
})

test('the selected GIF keeps its original bytes and rejected formats never become attachments', async () => {
  const url = 'https://media.tenor.com/path/ok.gif'
  const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64')
  const response = await picker.selectedGif(async (link, opts) => {
    assert.equal(link, url)
    assert.equal(opts.credentials, 'omit')
    assert.equal(opts.redirect, 'error')
    return new Response(gif)
  }, url)
  assert.deepEqual(response, gif)
  await assert.rejects(
    picker.selectedGif(async () => new Response('<html>error</html>'), url),
    /did not return a GIF/,
  )
  await assert.rejects(
    picker.selectedGif(async () => new Response('', { status: 404 }), url),
    /Could not load/,
  )
  await assert.rejects(
    picker.selectedGif(async () => new Response(new Uint8Array(8 * 1024 * 1024 + 1)), url),
    /8 MiB/,
  )
})
