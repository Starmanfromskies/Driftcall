const fs = require('node:fs')
const assert = require('node:assert/strict')
const { NtExecutable, NtExecutableResource } = require('resedit')

function verifyIcons(exe = 'release/win-unpacked/Lucid.exe') {
  const ico = fs.readFileSync('build/icon.ico')
  assert.ok(
    ico.equals(fs.readFileSync('release/win-unpacked/resources/lucid.ico')),
    'Taskbar icon differs from build/icon.ico',
  )
  const entries = NtExecutableResource.from(NtExecutable.from(fs.readFileSync(exe))).entries
  const icons = entries.filter((e) => e.type === 3).map((e) => Buffer.from(e.bin))
  const count = ico.readUInt16LE(4)
  assert.ok(
    count > 0 && icons.length === count && entries.filter((e) => e.type === 14).length === 1,
    'Unexpected Windows icon resources',
  )
  for (let i = 0; i < count; i++) {
    const item = 6 + i * 16
    const offset = ico.readUInt32LE(item + 12)
    const image = ico.subarray(offset, offset + ico.readUInt32LE(item + 8))
    const index = icons.findIndex((buf) => buf.equals(image))
    assert.ok(index >= 0, 'Executable missing Lucid icon image ' + i)
    icons.splice(index, 1)
  }
  console.log('Verified Lucid taskbar file and', count, 'embedded Windows icons')
}
module.exports = verifyIcons
