'use strict';

// Bugsnax support for Vortex. Original extension by Saint Baron.
// Maintenance update: robust store discovery, safer installer instructions,
// and installation of mixed ZIP / loose-file packages without silent loss.

const path = require('path');
const { fs, log, util } = require('vortex-api');

const GAME_ID = 'bugsnax';
const STEAM_ID = '674140';
const EPIC_ID = 'Bonytail';
const XBOX_ID = '31281YoungHorses.Bugsnax';
const EXECUTABLE = 'Bugsnax.exe';
const STORE_IDS = [STEAM_ID, EPIC_ID, XBOX_ID];

// The game loads ZIP mods in its installation directory. In mixed packages,
// files outside those ZIPs are copied as root-relative game replacements.
const MOD_EXTENSIONS = new Set([
  '.zip', '.xml', '.json', '.ini', '.cfg', '.dds', '.png', '.jpg',
  '.jpeg', '.tga', '.bmp', '.obj', '.x', '.fbx', '.wav', '.ogg',
  '.bank', '.fsb', '.fmod', '.pak', '.dat', '.txt',
]);

function warn(message, error) {
  if (typeof log === 'function') {
    const detail = error && error.message ? `: ${error.message}` : '';
    log('warn', `[Bugsnax] ${message}${detail}`);
  }
}

async function isGameDirectory(gamePath) {
  if (!gamePath || typeof gamePath !== 'string') {
    return false;
  }
  try {
    const stat = await fs.statAsync(path.join(gamePath, EXECUTABLE));
    return stat.isFile();
  } catch (error) {
    if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') {
      warn(`Cannot inspect game executable under ${gamePath}`, error);
    }
    return false;
  }
}

async function findGame() {
  // Look up the store installations first; never let a hard-coded Xbox path
  // override a recognised Steam or Epic installation.
  try {
    const game = await util.GameStoreHelper.findByAppId(STORE_IDS);
    if (game && await isGameDirectory(game.gamePath)) {
      return game.gamePath;
    }
  } catch (error) {
    warn('Game-store discovery failed; trying the XboxGames fallback', error);
  }

  // Some legacy Xbox / Microsoft Store installs aren't indexed correctly.
  // This is a fallback only, and it checks for the EXE, not just a directory.
  for (const letter of 'CDEFGHIJKLMNOPQRSTUVWXYZAB') {
    const candidate = path.win32.join(`${letter}:\\`, 'XboxGames', 'Bugsnax', 'Content');
    if (await isGameDirectory(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

async function requiresLauncher(gamePath) {
  if (!gamePath) {
    return undefined;
  }
  for (const dll of ['steam_api.dll', 'steam_api64.dll']) {
    try {
      const stat = await fs.statAsync(path.join(gamePath, dll));
      if (stat.isFile()) {
        return { launcher: 'steam' };
      }
    } catch (error) {
      if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') {
        warn(`Could not inspect ${dll}`, error);
      }
    }
  }
  return undefined;
}

// Vortex's installer provides archive-relative filenames. Validate these
// before creating any deployment instructions; never deploy outside the game.
function archiveFiles(files) {
  if (!Array.isArray(files)) {
    throw new Error('Bugsnax installer did not receive a file list.');
  }
  return files
    .filter(file => typeof file === 'string' && file.length > 0 && !/[\\/]$/.test(file))
    .map(source => {
      const relative = source.replace(/\\/g, '/').replace(/^\.\//, '');
      const segments = relative.split('/');
      if (relative.startsWith('/') || /^[a-zA-Z]:/.test(relative) ||
          relative.includes('\0') || segments.some(s => s === '..' || s === '')) {
        throw new Error(`Unsafe path in Bugsnax mod archive: ${source}`);
      }
      return {
        source,
        relative,
        name: segments[segments.length - 1],
        extension: path.posix.extname(relative).toLowerCase(),
      };
    });
}

function isDocumentation(entry) {
  const name = entry.name.toLowerCase();
  // Never exclude nested data files named readme.txt: only top-level docs.
  return !entry.relative.includes('/') && (
    /^(readme|license|licence|copying|changelog|credits|installation)([._ -]|$)/i.test(name) ||
    ['.md', '.nfo', '.url'].includes(entry.extension)
  );
}

function isModContent(entry) {
  if (isDocumentation(entry)) {
    return false;
  }
  if (entry.relative.toLowerCase().startsWith('content/') ||
      entry.relative.toLowerCase().startsWith('config/')) {
    return true;
  }
  // A plain text file by itself isn't sufficient evidence of mod content.
  return entry.extension !== '.txt' && MOD_EXTENSIONS.has(entry.extension);
}

function testSupportedContent(files, gameId) {
  if (gameId !== GAME_ID) {
    return Promise.resolve({ supported: false, requiredFiles: [] });
  }
  try {
    const entries = archiveFiles(files);
    return Promise.resolve({
      supported: entries.some(isModContent),
      requiredFiles: [],
    });
  } catch (error) {
    // If an archive is malformed, don't claim it and don't intercept other
    // installers. Validation will be repeated during installation.
    warn('Ignoring an archive containing unsafe file paths', error);
    return Promise.resolve({ supported: false, requiredFiles: [] });
  }
}

function assertUniqueDestinations(instructions) {
  const byName = new Map();
  for (const instruction of instructions) {
    const key = instruction.destination.replace(/\\/g, '/').toLowerCase();
    if (byName.has(key)) {
      throw new Error(
        `Two Bugsnax mod files would overwrite the same destination ` +
        `(${instruction.destination}): ${byName.get(key)} and ${instruction.source}`
      );
    }
    byName.set(key, instruction.source);
  }
}

function preventUnsafeRootReplacement(entry) {
  // Game binaries should never be silently replaced as sidecar files.
  if (/\.(exe|dll|bat|cmd|ps1|msi|scr)$/i.test(entry.name)) {
    throw new Error(
      `Refusing to replace executable game files automatically: ${entry.relative}. ` +
      'Install this specialised mod manually after checking its instructions.'
    );
  }
}

function sanitizedArchiveName(destinationPath) {
  const stageName = path.basename(destinationPath).replace(/\.installing$/i, '');
  const safeName = stageName.replace(/[^a-zA-Z0-9._ -]/g, '_')
    .replace(/^[. ]+|[. ]+$/g, '').slice(0, 100) || 'BugsnaxMod';
  return `${safeName}.zip`;
}

async function installContent(files, destinationPath) {
  const entries = archiveFiles(files);
  const content = entries.filter(entry => !isDocumentation(entry));
  if (!content.some(isModContent)) {
    throw new Error('No recognised Bugsnax mod content was found in this archive.');
  }

  const zips = content.filter(entry => entry.extension === '.zip');
  if (zips.length > 0) {
    // Double-zipped (or multi-ZIP) mod: deploy the inner ZIPs intact.
    // Some authors put all files under a single top-level wrapper directory.
    // Drop that wrapper only when it clearly surrounds a game-root Content/
    // or Config/ directory. Otherwise, keep the declared relative paths.
    const firstParts = content.map(entry => entry.relative.split('/'));
    const wrapper = firstParts.every(parts => parts.length > 1 &&
      parts[0].toLowerCase() === firstParts[0][0].toLowerCase()) &&
      firstParts.some(parts => ['content', 'config'].includes(parts[1].toLowerCase()));

    const instructions = zips.map(entry => ({
      type: 'copy',
      source: entry.source,
      destination: entry.name,
    }));

    // Previously, every other file disappeared when even one ZIP existed.
    // Preserve game-root replacement files and their relative directories.
    for (const entry of content.filter(item => item.extension !== '.zip')) {
      preventUnsafeRootReplacement(entry);
      instructions.push({
        type: 'copy',
        source: entry.source,
        destination: entry.relative.split('/').slice(wrapper ? 1 : 0).join(path.sep),
      });
    }
    assertUniqueDestinations(instructions);
    return { instructions };
  }

  // Vortex extracts a single-ZIP mod before calling its installer. Rebuild
  // it as a ZIP in the game's root, preserving the original directory tree.
  // Use the Vortex 7-Zip utility rather than reading potentially >2 GB ZIPs
  // into a JS Buffer (the old generateFile limit).
  if (!destinationPath || typeof destinationPath !== 'string') {
    throw new Error('Bugsnax installer did not receive a staging directory.');
  }
  const archiveName = sanitizedArchiveName(destinationPath);
  const archivePath = path.join(destinationPath, archiveName);
  const rootItems = await fs.readdirAsync(destinationPath);
  if (rootItems.some(item => item.toLowerCase() === archiveName.toLowerCase())) {
    throw new Error(`Refusing to overwrite existing staged file: ${archiveName}`);
  }
  let inputNames = rootItems.filter(item => !isDocumentation({
    name: item,
    relative: item,
    extension: path.extname(item).toLowerCase(),
  }) && item !== '__MACOSX' && item !== '.DS_Store');
  if (inputNames.length === 0) {
    throw new Error('No mod files remain after excluding documentation.');
  }

  // Correct the common pattern MyMod/Content/... while leaving an actual
  // Content/... game root intact. 7-Zip stores each selected child by name.
  let inputDirectory = destinationPath;
  if (inputNames.length === 1 &&
      !['content', 'config'].includes(inputNames[0].toLowerCase())) {
    const onlyPath = path.join(destinationPath, inputNames[0]);
    try {
      const innerItems = await fs.readdirAsync(onlyPath);
      if (innerItems.some(name => ['content', 'config'].includes(name.toLowerCase()))) {
        inputNames = innerItems.filter(name => name !== '__MACOSX' && name !== '.DS_Store');
        inputDirectory = onlyPath;
      }
    } catch (error) {
      if (error.code !== 'ENOTDIR' && error.code !== 'ENOENT') {
        warn('Unable to inspect potential archive wrapper', error);
      }
    }
  }

  try {
    const szip = new util.SevenZip();
    await szip.add(
      archivePath,
      inputNames.map(item => path.join(inputDirectory, item)),
      { raw: ['-r'] }
    );
    const result = await fs.statAsync(archivePath);
    if (!result.isFile() || result.size === 0) {
      throw new Error('7-Zip did not produce a non-empty archive.');
    }
  } catch (error) {
    warn('Mod repacking failed', error);
    throw new Error(`Unable to repackage Bugsnax mod as a ZIP: ${error.message}`);
  }

  return {
    instructions: [{
      type: 'copy',
      source: archiveName,
      destination: archiveName,
    }],
  };
}

function main(context) {
  context.registerGame({
    id: GAME_ID,
    name: 'Bugsnax',
    mergeMods: true,
    queryPath: findGame,
    queryModPath: () => '.',
    logo: 'gameart.png',
    executable: () => EXECUTABLE,
    requiredFiles: [EXECUTABLE],
    requiresLauncher,
    environment: { SteamAPPId: STEAM_ID },
    details: {
      steamAppId: Number(STEAM_ID),
      nexusPageId: GAME_ID,
    },
  });
  context.registerInstaller('bugsnax-mod', 25, testSupportedContent, installContent);
  return true;
}

module.exports = { default: main };
