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
function normalizeCustom(custom) {
  const out = Object.create(null)
  if (!custom || typeof custom !== 'object') return out
  for (const [k, v] of Object.entries(custom)) {
    const key = String(k || '').trim().toLowerCase()
    const val = title(v)
    if (key && val) out[key] = val
  }
  return out
}
function detect(files, dirs, custom = {}, paths = path) {
  const customMap = normalizeCustom(custom)
  for (const file of files) {
    const exe = paths.basename(file).toLowerCase()
    if (customMap[exe]) return customMap[exe]
    if (paths.sep === '/' && customMap[exe + '.exe']) return customMap[exe + '.exe']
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
  const normalized = normalizeCustom(custom)
  if (process.platform === 'linux') return require('./linux-games.cjs').observe(normalized, emit)
  // A single idle worker avoids starting a shell on every sample. No command lines or window titles.
  // Run the entire poll loop in compiled Win32/C# (EnumWindows + QueryFullProcessImageNameW +
  // WaitForSingleObject + K32EmptyWorkingSet) so PowerShell never stays resident in RAM (~6-10 MB WS)
  // and only visible windowed processes are inspected instead of enumerating all system processes.
  const script = [
    "$ErrorActionPreference='SilentlyContinue'",
    '[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)',
    'Add-Type -TypeDefinition @"',
    'using System;',
    'using System.Collections.Generic;',
    'using System.Runtime.InteropServices;',
    'using System.Text;',
    'using Microsoft.Win32;',
    'public static class LucidGameWatch {',
    '  delegate bool EnumProc(IntPtr h, IntPtr l);',
    '  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr l);',
    '  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);',
    '  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);',
    '  [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr OpenProcess(uint a, bool i, uint pid);',
    '  [DllImport("kernel32.dll", CharSet=CharSet.Unicode)] static extern bool QueryFullProcessImageNameW(IntPtr h, int f, StringBuilder b, ref int s);',
    '  [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr h, uint ms);',
    '  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);',
    '  [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();',
    '  [DllImport("kernel32.dll")] static extern bool K32EmptyWorkingSet(IntPtr h);',
    '  static string Esc(string s) {',
    '    if (string.IsNullOrEmpty(s)) return "";',
    '    var sb = new StringBuilder(s.Length + 8);',
    '    foreach (char c in s) {',
    '      if (c == \'\\\\\') sb.Append("\\\\\\\\");',
    '      else if (c == \'"\') sb.Append("\\\\\\"");',
    '      else if (c >= 32) sb.Append(c);',
    '    }',
    '    return sb.ToString();',
    '  }',
    '  static void EmitCatalog() {',
    '    string steam = "";',
    '    try { using (var k = Registry.CurrentUser.OpenSubKey("Software\\\\Valve\\\\Steam")) { if (k != null) steam = Convert.ToString(k.GetValue("SteamPath") ?? ""); } } catch {}',
    '    var sb = new StringBuilder("{\\"steam\\":\\""); sb.Append(Esc(steam)); sb.Append("\\",\\"gog\\":[");',
    '    bool first = true;',
    '    try {',
    '      using (var g = Registry.LocalMachine.OpenSubKey("SOFTWARE\\\\WOW6432Node\\\\GOG.com\\\\Games")) {',
    '        if (g != null) {',
    '          foreach (var name in g.GetSubKeyNames()) {',
    '            try {',
    '              using (var sub = g.OpenSubKey(name)) {',
    '                if (sub == null) continue;',
    '                string p = Convert.ToString(sub.GetValue("path") ?? "");',
    '                string gn = Convert.ToString(sub.GetValue("gameName") ?? "");',
    '                if (p.Length == 0 && gn.Length == 0) continue;',
    "                if (!first) sb.Append(',');",
    '                first = false;',
    '                sb.Append("{\\"path\\":\\""); sb.Append(Esc(p)); sb.Append("\\",\\"gameName\\":\\""); sb.Append(Esc(gn)); sb.Append("\\"}");',
    '              }',
    '            } catch {}',
    '          }',
    '        }',
    '      }',
    '    } catch {}',
    '    sb.Append("]}");',
    '    Console.WriteLine(sb.ToString());',
    '  }',
    '  static List<string> VisibleExes() {',
    '    var seen = new HashSet<uint>();',
    '    var list = new List<string>();',
    '    var sb = new StringBuilder(512);',
    '    EnumWindows((h, l) => {',
    '      if (!IsWindowVisible(h)) return true;',
    '      uint pid; GetWindowThreadProcessId(h, out pid);',
    '      if (pid == 0 || !seen.Add(pid)) return true;',
    '      IntPtr proc = OpenProcess(0x1000, false, pid);',
    '      if (proc != IntPtr.Zero) {',
    '        try { int cap = sb.Capacity; if (QueryFullProcessImageNameW(proc, 0, sb, ref cap) && cap > 0) list.Add(sb.ToString(0, cap)); }',
    '        finally { CloseHandle(proc); }',
    '      }',
    '      return true;',
    '    }, IntPtr.Zero);',
    '    list.Sort(StringComparer.OrdinalIgnoreCase);',
    '    return list;',
    '  }',
    '  public static void Run(uint parentPid) {',
    '    IntPtr parent = OpenProcess(0x00100000, false, parentPid);',
    '    if (parent == IntPtr.Zero) return;',
    '    try {',
    '      string last = "";',
    '      int n = 0;',
    '      while (true) {',
    '        if (n % 40 == 0) EmitCatalog();',
    '        var list = VisibleExes();',
    '        string sig = string.Join("|", list);',
    '        if (sig != last || n == 0) {',
    '          last = sig;',
    '          var sb = new StringBuilder("{\\"files\\":[");',
    '          for (int i = 0; i < list.Count; i++) {',
    "            if (i > 0) sb.Append(',');",
    "            sb.Append('\"'); sb.Append(Esc(list[i])); sb.Append('\"');",
    '          }',
    '          sb.Append("]}");',
    '          Console.WriteLine(sb.ToString());',
    '        }',
    '        if (n == 0 || n % 10 == 0) { GC.Collect(); GC.WaitForPendingFinalizers(); GC.Collect(); K32EmptyWorkingSet(GetCurrentProcess()); }',
    '        n++;',
    '        if (WaitForSingleObject(parent, 15000) != 258) break;',
    '      }',
    '    } finally { CloseHandle(parent); }',
    '  }',
    '}',
    '"@',
    '[LucidGameWatch]::Run(' + process.pid + ')',
  ].join('\n')
  let dirs = new Map(),
    stopped = false,
    p = null
  // Defer spawning the watcher briefly so startup and sign-in stay instantaneous.
  const boot = setTimeout(() => {
    if (stopped) return
    p = spawn(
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
    createInterface({ input: p.stdout }).on('line', (line) => {
      if (stopped) return
      try {
        const obj = JSON.parse(line)
        if (Array.isArray(obj.files)) emit(detect(obj.files, dirs, normalized))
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
  }, 4000)
  return () => {
    stopped = true
    clearTimeout(boot)
    p?.kill()
  }
}
module.exports = { catalog, detect, normalizeCustom, observe }
