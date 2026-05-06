/////////////////////////////////////////////////
////////////Extension by Saint Baron/////////////
////////////Bugsnax by Young Horses//////////////
/////////////////////////////////////////////////

const path = require('path');
const { fs, log, util } = require('vortex-api');
const fss = require("fs");

const MOD_EXT = '.zip';

// Nexus Mods id for the game.
const GAME_ID = 'bugsnax';

//Game IDs from launchers
const STEAM_ID = '674140';
const EPICAPP_ID = 'Bonytail';
const XBOXAPP_ID = '31281YoungHorses.Bugsnax';

//Find the game's directory using the Steam ID or Epic ID of the game
function findGame() {
  try {
	const drives = ["A","B","C","D","E","F","G","H","I","J","K","L","M","N","O","P","Q","R","S","T","U","V","W","X","Y","Z"];
	
	for (i = 0; i < 26; i++) {
		const XboxPath = drives[i] + ':/XboxGames/Bugsnax/Content/';
		if (fss.existsSync(XboxPath)) {
			return Promise.resolve(XboxPath);	
		}
	}
	return Promise.resolve(XboxPath);
  } catch (err) {
    return util.GameStoreHelper.findByAppId([STEAM_ID, EPICAPP_ID, XBOXAPP_ID])
		.then(game => game.gamePath);
  }
}

async function installContent(files, destinationPath) {
    const zipFiles = files.filter(file => path.extname(file) === MOD_EXT);
    // If it's a double zip, we don't need to repack. 
    if (zipFiles.length) {
        const instructions = zipFiles.map(file => {
            return {
                type: 'copy',
                source: file,
                destination: path.basename(file)
            }
        });
        return Promise.resolve({ instructions });
    }
    // Repack the ZIP
    else {
        const szip = new util.SevenZip();
        const archiveName = path.basename(destinationPath, '.installing') + '.zip';
        const archivePath = path.join(destinationPath, archiveName);
        const rootRelPaths = await fs.readdirAsync(destinationPath);
        await szip.add(archivePath, rootRelPaths.map(relPath => path.join(destinationPath, relPath)), { raw: ['-r'] });
        // No longer using a "generateFile" instruction as fs.readFileAsync() craps out at 2GB+ files. 
        // https://github.com/Nexus-Mods/Vortex/issues/8426
        const instructions = [{
            type: 'copy',
            source: archiveName,
            destination: archiveName,
        }];
        return Promise.resolve({ instructions });
    }
}

 //Returns the game's root directory as the modding folder
function queryModPath(api, gamePath) {
    try {
      fs.statSync(gamePath);
    } catch (parseErr) {
      return '.';
    }
  return gamePath;
}

//Checks for the Steam Launcher for the Steam version of the game
function requiresLauncher(gamePath) {
	return fs.statAsync(path.join(gamePath, 'steam_api.dll'))
		.then(() => Promise.resolve({ launcher: 'steam' }))
		.catch(err => Promise.resolve(undefined));
}

function testSupportedContent(files, gameId) {
  // Make sure we're able to support this mod.
  return Promise.resolve({
    supported: (gameId === GAME_ID),
    requiredFiles: [],
  });
}


//The main function that registers the game extension
function main(context) {
	context.registerGame({
		id: GAME_ID, //Game's ID
		name: 'Bugsnax', //Game's name
		mergeMods: true, //True - mods don't have their own folder
		requiresLauncher, //Requires the launcher to work
		queryPath: findGame, //Fetches the root directory
		queryModPath: (gamePath) => queryModPath(context.api, gamePath), //Fetches the root directory
		logo: 'gameart.jpg', //Filename of the art for the game
		executable: () => 'Bugsnax.exe', //Points to game's executable
		requiredFiles: ['Bugsnax.exe'], //Makes the launcher a required file 
		environment: {
			SteamAPPId: STEAM_ID,
		},
		details: {
			steamAppId: +STEAM_ID,
		},
	});
	
	context.registerInstaller('bugsnax-mod', 25, testSupportedContent, installContent);
	
	return true;
}

module.exports = {
  default: main,
};