const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);

/**
 * Enumerates ALL font families installed on the user's OS (macOS, Windows, Linux).
 * Combined in the renderer with Chromium's Local Font Access API (`window.queryLocalFonts`)
 * to guarantee 100% coverage of system + user-installed fonts.
 */
async function getSystemFonts() {
  const platform = process.platform;
  let families = [];

  try {
    if (platform === 'darwin') {
      families = await getMacFonts();
    } else if (platform === 'win32') {
      families = await getWindowsFonts();
    } else {
      families = await getLinuxFonts();
    }
  } catch (err) {
    console.error('[fontScanner] Primary font scan failed:', err);
  }

  return normalizeFontList(families);
}

async function getMacFonts() {
  // Primary: Cocoa NSFontManager via JXA — super fast (~120ms) and authoritative.
  try {
    const { stdout } = await execFileAsync(
      'osascript',
      [
        '-l',
        'JavaScript',
        '-e',
        "ObjC.import('AppKit'); JSON.stringify(ObjC.deepUnwrap($.NSFontManager.sharedFontManager.availableFontFamilies));",
      ],
      { maxBuffer: 10 * 1024 * 1024, timeout: 10000 }
    );
    const parsed = JSON.parse(stdout.trim());
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch (err) {
    console.warn('[fontScanner] JXA NSFontManager fallback triggered:', err.message);
  }

  // Fallback: system_profiler SPFontsDataType -json
  const { stdout } = await execFileAsync(
    'system_profiler',
    ['SPFontsDataType', '-json'],
    { maxBuffer: 25 * 1024 * 1024, timeout: 15000 }
  );
  const data = JSON.parse(stdout);
  const items = data.SPFontsDataType || [];
  const names = [];
  for (const font of items) {
    if (font.enabled === 'no') continue;
    if (Array.isArray(font.typefaces)) {
      for (const tf of font.typefaces) {
        if (tf.enabled === 'no') continue;
        if (tf.family) names.push(tf.family);
      }
    }
  }
  return names;
}

async function getWindowsFonts() {
  // Uses System.Drawing.Text.InstalledFontCollection (covers both system & per-user fonts)
  const psScript = [
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
    'Add-Type -AssemblyName System.Drawing',
    '$fonts = (New-Object System.Drawing.Text.InstalledFontCollection).Families | ForEach-Object { $_.Name }',
    '$fonts | ConvertTo-Json -Compress',
  ].join('; ');

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', psScript],
      { maxBuffer: 10 * 1024 * 1024, timeout: 15000, windowsHide: true }
    );
    const trimmed = stdout.trim();
    if (trimmed) {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed;
      if (typeof parsed === 'string') return [parsed];
    }
  } catch (err) {
    console.warn('[fontScanner] PowerShell InstalledFontCollection failed:', err.message);
  }

  // Fallback: query Windows Registry for Fonts
  const regPs = [
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
    '$paths = @("HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts", "HKCU:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts")',
    '$names = foreach ($p in $paths) { if (Test-Path $p) { (Get-ItemProperty $p).PSObject.Properties | Where-Object { $_.Name -notlike "PS*" } | ForEach-Object { $_.Name -replace "\\s*\\((TrueType|OpenType|All res)\\)\\s*$", "" } } }',
    '$names | Sort-Object -Unique | ConvertTo-Json -Compress',
  ].join('; ');

  const { stdout } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', regPs],
    { maxBuffer: 10 * 1024 * 1024, timeout: 15000, windowsHide: true }
  );
  const parsed = JSON.parse(stdout.trim() || '[]');
  return Array.isArray(parsed) ? parsed : [];
}

async function getLinuxFonts() {
  const { stdout } = await execFileAsync('fc-list', [':', 'family'], {
    maxBuffer: 10 * 1024 * 1024,
    timeout: 10000,
  });
  return stdout
    .split(/\r?\n/)
    .flatMap((line) => line.split(','))
    .map((s) => s.trim())
    .filter(Boolean);
}

function normalizeFontList(rawList) {
  const set = new Set();
  for (const item of rawList) {
    if (typeof item !== 'string') continue;
    const clean = item.trim();
    if (!clean) continue;
    // Skip hidden internal macOS system fonts (e.g. ".SF NS", ".LastResort")
    if (clean.startsWith('.')) continue;
    set.add(clean);
  }
  return Array.from(set).sort((a, b) =>
    a.localeCompare(b, ['ar', 'en'], { sensitivity: 'base' })
  );
}

module.exports = { getSystemFonts, normalizeFontList };
