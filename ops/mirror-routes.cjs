// Mirror only a fresh directory signed by a pinned core. Never copy a
// response body or fields outside the public directory schema to GitHub.
const fs = require('node:fs')
const network = require('../desktop/network.cjs')
const { signedDirectory, signedDirectoryV2 } = require('../desktop/transport.cjs')

async function fetchRoutes() {
  let lastError
  for (const endpoint of network.allCores()) {
    try {
      return await network.request(endpoint, '/routes')
    } catch (err) {
      lastError = err
    }
  }
  throw lastError || Error('No core server available')
}

async function run() {
  const dir = await fetchRoutes()
  const { issued, nodes, cores, updateOrigin, trafficPriority, signature, signatureV2 } = dir
  if (!signature && !signatureV2) {
    console.log('Waiting for signed route support on the core')
    return
  }
  const trustedCas = network.allCores().map((c) => c.ca)
  let value
  if (typeof signatureV2 === 'string') {
    value = {
      issued,
      nodes,
      cores,
      updateOrigin,
      trafficPriority,
      ...(typeof signature === 'string' ? { signature } : {}),
      signatureV2,
    }
    const verified = signedDirectoryV2(value, trustedCas)
    network.parse(verified.nodes)
    if (verified.cores.length) network.parseCores(verified.cores)
  } else {
    const clean = nodes.map(({ host, cert, updates }) => ({ host, cert, updates }))
    value = { issued, nodes: clean, signature }
    network.parse(signedDirectory(value, network.core.ca))
  }
  fs.writeFileSync(process.argv[2] || 'routes.json', JSON.stringify(value) + '\n')
  console.log(
    (value.nodes?.length || 0) + ' verified public gateways',
    Array.isArray(value.cores) ? '(' + value.cores.length + ' cores)' : '',
  )
}

run().catch(() => {
  console.error('Core unavailable or invalid directory. Keeping the last verified mirror.')
  process.exitCode = 1
})
