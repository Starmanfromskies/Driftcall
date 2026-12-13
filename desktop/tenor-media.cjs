function searchURL(query) {
  const slug = query.trim().replace(/\s+/gu, '-') || 'reactions'
  return 'https://tenor.com/search/' + encodeURIComponent(slug) + '-gifs'
}
function tenorPage(link) {
  try {
    const u = new URL(link)
    return u.origin === 'https://tenor.com' && !u.username && !u.password
  } catch {
    return false
  }
}
function gifURL(link) {
  try {
    const u = new URL(link)
    if (
      u.protocol === 'https:' &&
      !u.port &&
      !u.username &&
      !u.password &&
      /^media\d*\.tenor\.com$/i.test(u.hostname) &&
      /\.gif$/i.test(u.pathname)
    )
      return u.href
  } catch {}
}
async function selectedGif(fetcher, link, signal) {
  const url = gifURL(link)
  if (!url) throw Error('Choose a GIF from Tenor.')
  const r = await fetcher(url, {
    signal,
    credentials: 'omit',
    redirect: 'error',
    headers: { Accept: 'image/gif' },
  })
  if (!r.ok || !r.body) throw Error('Could not load this GIF. Select another result or retry.')
  const chunks = []
  let size = 0
  for await (const part of r.body) {
    size += part.length
    if (size > 8 * 1024 * 1024)
      throw Error('This result exceeds the 8 MiB inline preview size. Select another GIF.')
    chunks.push(part)
  }
  const data = Buffer.concat(chunks)
  if (!/^GIF8[79]a$/.test(data.toString('ascii', 0, 6)))
    throw Error('Tenor did not return a GIF. Select another result.')
  return data
}
module.exports = { searchURL, tenorPage, gifURL, selectedGif }
