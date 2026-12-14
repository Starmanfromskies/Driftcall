// Windows behavior settings saved by the desktop process in userData/settings.json.
// Parsing and validation stay free of Electron so the tests can load this module.
const fs = require('node:fs')

const defaults = Object.freeze({ closeToTray: true, openAtLogin: false, startHidden: false })
const hiddenFlag = '--hidden'

const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

// A missing, damaged or older file falls back to the defaults field by field.
function parse(text) {
  const settings = { ...defaults }
  let data
  try {
    data = JSON.parse(text)
  } catch {
    return settings
  }
  if (record(data))
    for (const key of Object.keys(defaults)) if (typeof data[key] === 'boolean') settings[key] = data[key]
  return settings
}

// Changes from the renderer must name known settings with boolean values.
function merge(current, changes) {
  if (!record(changes)) throw Error('Invalid app settings')
  const next = { ...current }
  for (const [key, value] of Object.entries(changes)) {
    if (!Object.hasOwn(defaults, key) || typeof value !== 'boolean')
      throw Error('Invalid app setting ' + JSON.stringify(key.slice(0, 40)))
    next[key] = value
  }
  return next
}

// Options for app.setLoginItemSettings. A development run passes the app folder
// so Electron does not start its default app at sign-in.
function loginItem(settings, { packaged, appPath, execPath }) {
  const args = packaged ? [] : [appPath]
  if (settings.startHidden) args.push(hiddenFlag)
  return { openAtLogin: settings.openAtLogin, path: execPath, args }
}

const launchedHidden = (argv) => argv.includes(hiddenFlag)

function load(file) {
  try {
    return parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return { ...defaults }
  }
}

function save(file, settings) {
  const text = JSON.stringify(settings, null, 2) + '\n'
  const tmp = file + '.' + process.pid + '.tmp'
  try {
    fs.writeFileSync(tmp, text)
    fs.renameSync(tmp, file)
  } catch {
    // Another program can briefly lock the file on Windows. Write in place instead.
    fs.rmSync(tmp, { force: true })
    fs.writeFileSync(file, text)
  }
}

module.exports = { defaults, hiddenFlag, parse, merge, loginItem, launchedHidden, load, save }
