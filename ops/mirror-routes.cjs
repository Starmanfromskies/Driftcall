// Mirror only a fresh directory signed by the pinned core. Never copy a
// response body or fields outside the public directory schema to GitHub.
const fs = require('node:fs')
const network = require('../desktop/network.cjs')
const { signedDirectory } = require('../desktop/transport.cjs')
async function run() {
  const { issued, nodes, signature } = await network.request(network.core, '/routes')
  if (!signature) {
    console.log('Waiting for signed route support on the core')
    return
  }
  const clean = nodes.map(({ host, cert, updates }) => ({ host, cert, updates }))
  const value = { issued, nodes: clean, signature }
  network.parse(signedDirectory(value, network.core.ca))
  fs.writeFileSync(process.argv[2] || 'routes.json', JSON.stringify(value) + '\n')
  console.log(clean.length, 'verified public gateways')
}
run().catch(() => {
  console.error('Core unavailable or invalid directory. Keeping the last verified mirror.')
  process.exitCode = 1
})
