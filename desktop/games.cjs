// Only a recognized game title crosses the renderer bridge. Paths stay in this process.
const fs = require('node:fs')
const path = require('node:path').win32
const { spawn } = require('node:child_process')
const { createInterface } = require('node:readline')
const names = {
  'cs2.exe': 'Counter-Strike 2',
  'csgo.exe': 'Counter-Strike: Global Offensive',
  'dota2.exe': 'Dota 2',
  'valorant-win64-shipping.exe': 'VALORANT',
  'league of legends.exe': 'League of Legends',
  'fortniteclient-win64-shipping.exe': 'Fortnite',
  'rocketleague.exe': 'Rocket League',
  'overwatch.exe': 'Overwatch 2',
  'helldivers2.exe': 'Helldivers 2',
  'gta5.exe': 'Grand Theft Auto V',
  'gta5_enhanced.exe': 'Grand Theft Auto V Enhanced',
  'rdr2.exe': 'Red Dead Redemption 2',
  'eldenring.exe': 'Elden Ring',
  'cyberpunk2077.exe': 'Cyberpunk 2077',
  'tslgame.exe': 'PUBG: Battlegrounds',
  'r5apex.exe': 'Apex Legends',
  'r5apex_dx12.exe': 'Apex Legends',
  'diablo iv.exe': 'Diablo IV',
  'starcraft ii.exe': 'StarCraft II',
  'wow.exe': 'World of Warcraft',
  'wowclassic.exe': 'World of Warcraft Classic',
  'ffxiv_dx11.exe': 'Final Fantasy XIV',
  'genshinimpact.exe': 'Genshin Impact',
  'starrail.exe': 'Honkai: Star Rail',
  'zenlesszonezero.exe': 'Zenless Zone Zero',
  'warframe.x64.exe': 'Warframe',
  'escapefromtarkov.exe': 'Escape from Tarkov',
  'rainbowsix.exe': 'Rainbow Six Siege',
  'rainbowsix_dx12.exe': 'Rainbow Six Siege',
  'deadbydaylight-win64-shipping.exe': 'Dead by Daylight',
  'robloxplayerbeta.exe': 'Roblox',
  'minecraft.windows.exe': 'Minecraft',
  'minecraft.exe': 'Minecraft',
  'witcher3.exe': 'The Witcher 3',
  'bg3.exe': 'Baldur’s Gate 3',
  'bg3_dx11.exe': 'Baldur’s Gate 3',
  'forzahorizon5.exe': 'Forza Horizon 5',
  'rustclient.exe': 'Rust',
  'destiny2.exe': 'Destiny 2',
  'brawlhalla.exe': 'Brawlhalla',
  'terraria.exe': 'Terraria',
  'stardew valley.exe': 'Stardew Valley',
  'sekiro.exe': 'Sekiro',
  'arma3_x64.exe': 'Arma 3',
  'palworld-win64-shipping.exe': 'Palworld',
  'fc26.exe': 'EA SPORTS FC 26',
  'fc25.exe': 'EA SPORTS FC 25',
  'fc24.exe': 'EA SPORTS FC 24',
  'fifa23.exe': 'FIFA 23',
  'bf2042.exe': 'Battlefield 2042',
  'bf1.exe': 'Battlefield 1',
  'bfv.exe': 'Battlefield V',
  'cod.exe': 'Call of Duty',
  'pathofexile.exe': 'Path of Exile',
  'pathofexile_x64.exe': 'Path of Exile',
  'pathofexile2.exe': 'Path of Exile 2',
  'marvel-win64-shipping.exe': 'Marvel Rivals',
  'worldoftanks.exe': 'World of Tanks',
  'aces.exe': 'War Thunder',
  'ts4_x64.exe': 'The Sims 4',
  'heroesofthestorm_x64.exe': 'Heroes of the Storm',
  'osu!.exe': 'osu!',
  'valheim.exe': 'Valheim',
  'factorio.exe': 'Factorio',
  'among us.exe': 'Among Us',
  'starfield.exe': 'Starfield',
  'fallout4.exe': 'Fallout 4',
  'skyrimse.exe': 'Skyrim Special Edition',
}
const title = (v) =>
  String(v || '')
    .replace(/[\\/\x00-\x1f]/g, ' ')
    .trim()
    .slice(0, 100)
function catalog(roots, read = (f) => fs.readFileSync(f, 'utf8'), list = (f) => fs.readdirSync(f)) {
  const dirs = new Map()
  const add = (folder, name) => {
    if (folder && path.isAbsolute(folder) && title(name))
      dirs.set(path.normalize(folder).replace(/\\+$/, '').toLowerCase(), title(name))
  }
  for (const entry of roots.gog || []) add(entry.path, entry.name)
  const steam = roots.steam
  if (steam) {
    const libraries = new Set([steam])
    try {
      for (const [, folder] of read(path.join(steam, 'steamapps', 'libraryfolders.vdf')).matchAll(
        /"path"\s+"([^"]+)"/gi,
      ))
        libraries.add(folder.replaceAll('\\\\', '\\'))
    } catch {}
    for (const base of libraries) {
      const apps = path.join(base, 'steamapps')
      try {
        for (const file of list(apps).filter((f) => /^appmanifest_\d+\.acf$/i.test(f))) {
          try {
            const data = read(path.join(apps, file)),
              dir = data.match(/"installdir"\s+"([^"]+)"/i)?.[1]
            if (dir) add(path.join(apps, 'common', dir), data.match(/"name"\s+"([^"]+)"/i)?.[1])
          } catch {}
        }
      } catch {}
    }
  }
  const epic = roots.epic && path.normalize(roots.epic)
  if (epic)
    try {
      for (const file of list(epic).filter((f) => f.endsWith('.item'))) {
        try {
          const info = JSON.parse(read(path.join(epic, file)))
          if (info.LaunchExecutable && !info.bIsIncompleteInstall) add(info.InstallLocation, info.DisplayName)
        } catch {}
      }
    } catch {}
  return dirs
}
function detect(files, dirs, custom = {}, paths = path) {
  for (const file of files) {
    const exe = paths.basename(file).toLowerCase()
    if (Object.hasOwn(custom, exe) && title(custom[exe])) return title(custom[exe])
    if (/(?:launcher|unins\d*|crashreport|webhelper|installer|updater|easyanticheat|redist)/i.test(exe))
      continue
    if (Object.hasOwn(names, exe)) return names[exe]
    if (paths.sep === '/' && Object.hasOwn(names, exe + '.exe')) return names[exe + '.exe']
    if (exe === 'javaw.exe' && /\\minecraft launcher\\|\\\.minecraft\\/i.test(file)) return 'Minecraft'
    const xbox = file.match(/\\XboxGames\\([^\\]+)\\Content\\/i)
    if (xbox) return title(xbox[1])
    let parent = paths.dirname(file).toLowerCase()
    while (parent !== paths.dirname(parent)) {
      if (dirs.has(parent)) return dirs.get(parent)
      parent = paths.dirname(parent)
    }
  }
  return ''
}
function observe(custom, emit) {
  if (process.platform === 'linux') return require('./linux-games.cjs').observe(custom, emit)
  // A single idle worker avoids starting a shell on every sample. No command lines or window titles.
  // Enumerate directly via .NET Process with explicit Dispose() to avoid PowerShell pipeline overhead and handle leaks.
  const script = [
    "$ErrorActionPreference='SilentlyContinue'",
    '[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)',
    '$n=0;$last=""',
    'while($true){',
    'try{[void][Diagnostics.Process]::GetProcessById(' + process.pid + ')}catch{break}',
    'if($n%50 -eq 0){',
    "$steam=(Get-ItemProperty 'HKCU:\\Software\\Valve\\Steam').SteamPath",
    "$gog=@(Get-ChildItem 'HKLM:\\SOFTWARE\\WOW6432Node\\GOG.com\\Games'|Get-ItemProperty|Select-Object path,gameName)",
    '[Console]::WriteLine((@{steam=$steam;gog=$gog}|ConvertTo-Json -Compress -Depth 4))',
    '}',
    '$list=[Collections.Generic.List[string]]::new()',
    'foreach($pr in [Diagnostics.Process]::GetProcesses()){',
    'try{if($pr.MainWindowHandle -ne [IntPtr]::Zero){$fp=$null;try{$fp=$pr.MainModule.FileName}catch{};if($fp){$list.Add($fp)}else{$list.Add($pr.ProcessName+".exe")}}}finally{$pr.Dispose()}',
    '}',
    '$list.Sort();$sig=[string]::Join("|",$list)',
    'if($sig -ne $last -or $n -eq 0){$last=$sig;[Console]::WriteLine((@{files=@($list)}|ConvertTo-Json -Compress))}',
    '$n++;Start-Sleep -Seconds 12',
    '}',
  ].join('\n')
  const p = spawn(
    path.join(
      process.env.SystemRoot || 'C:\\Windows',
      'System32',
      'WindowsPowerShell',
      'v1.0',
      'powershell.exe',
    ),
    ['-NoProfile', '-NonInteractive', '-Command', script],
    { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] },
  )
  let dirs = new Map(),
    stopped = false
  createInterface({ input: p.stdout }).on('line', (line) => {
    if (stopped) return
    try {
      const obj = JSON.parse(line)
      if (Array.isArray(obj.files)) emit(detect(obj.files, dirs, custom))
      else
        dirs = catalog({
          steam: obj.steam,
          gog: (obj.gog || []).map((g) => ({ path: g.path, name: g.gameName })),
          epic: process.env.ProgramData
            ? path.join(process.env.ProgramData, 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests')
            : '',
        })
    } catch {}
  })
  p.on('error', () => {
    if (!stopped) emit(null)
  })
  p.on('exit', () => {
    if (!stopped) emit(null)
  })
  return () => {
    stopped = true
    p.kill()
  }
}
module.exports = { catalog, detect, observe }
