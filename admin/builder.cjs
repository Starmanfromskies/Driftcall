const { build } = require('../package.json')
module.exports = {
  appId: 'app.lucid.admin',
  productName: 'Lucid Admin',
  electronVersion: require('../node_modules/electron/package.json').version,
  electronDist: '../node_modules/electron/dist',
  electronFuses: build.electronFuses,
  npmRebuild: false,
  directories: { output: '../release/admin' },
  files: [
    'dist/**/*',
    'main.cjs',
    'preload.cjs',
    'remote.cjs',
    'publish.cjs',
    '*.sh',
    'ports.py',
    'package.json',
    {
      from: '../desktop',
      to: 'desktop',
      filter: ['server.crt', 'host.json', 'network.cjs', 'update.cjs', 'icon.png'],
    },
    { from: '../server', to: 'server', filter: ['*.mjs', '!*.test.mjs', 'package*.json'] },
    {
      from: '../ops',
      to: 'ops',
      filter: ['prepare.sh', 'backup.mjs', 'driftcall.service', 'drift-media.service'],
    },
  ],
  win: { ...build.win, icon: '../build/icon.ico' },
  nsis: {
    oneClick: true,
    perMachine: false,
    createDesktopShortcut: true,
    runAfterFinish: true,
    artifactName: 'LucidAdmin-Setup-${version}.exe',
  },
}
