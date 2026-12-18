import * as esbuild from 'esbuild';
import { mkdir, copyFile, readFile, readdir, writeFile } from 'node:fs/promises';
await mkdir('dist', { recursive: true });
const options={
  entryPoints: ['main3d.js'], bundle: true, format: 'esm',
  loader:{'.task':'binary','.wasm':'binary'},
  outfile: 'dist/bundle.js', minify: true, logLevel: 'info',
};
await esbuild.build(options);
await Promise.all(['index.html', 'scene.css', 'phone.css', 'fitting-room.css','story.css'].map(file => copyFile(file, 'dist/' + file)));
const assetFolders = ['character-assets','streetscape','interior-art','speech','portraits'];
const files = [], artCredits = [];
for (const folder of assetFolders) {
  await mkdir('dist/' + folder, {recursive:true});
  for (const file of await readdir(folder)) {
    const path = folder + '/' + file;
    if (file.endsWith('.webp')) files.push(path);
    if (file === 'CREDITS.md' && folder !== 'character-assets') artCredits.push(await readFile(path,'utf8'));
    if (/\.(webp|txt|md)$/i.test(file)) await copyFile(path, 'dist/' + path);
  }
}
await copyFile('opengame-runtime/NOTICES.txt','dist/OpenGame-NOTICES.txt');
await copyFile('character-motion/NOTICE.md','dist/Motion-CREDITS.md');
const rapierLicense = 'Rapier 3D · Dimforge · https://github.com/dimforge/rapier\n\n' +
  await readFile('node_modules/@dimforge/rapier3d-compat/LICENSE','utf8');
await writeFile('dist/Rapier-LICENSE.txt',rapierLicense);
await mkdir('dist/map-data',{recursive:true});
for (const name of await readdir('real-maps/data')) {
  if (name.endsWith('.json') || name === 'README.md') await copyFile('real-maps/data/'+name,'dist/map-data/'+name);
}
const landmarkNotices = (await Promise.all(['LICENSE.txt','NOTICE.md','parameters.json'].map(name =>
  readFile('real-maps/shamian-landmark/'+name,'utf8')))).join('\n\n');
await writeFile('dist/map-data/SHAMIAN-NOTICES.txt',landmarkNotices);

// The desktop edition also opens directly from Finder or Explorer, without a server.
const textures = Object.fromEntries(await Promise.all(files.map(async name => {
  const bytes = await readFile(name);
  return ['./' + name, 'data:image/webp;base64,' + bytes.toString('base64')];
})));
const [page, sceneStyle, phoneStyle, script, credits, notices, threeLicense, geoNotices, motionCredits] = await Promise.all(
  ['index.html', 'scene.css', 'phone.css', 'dist/bundle.js', 'character-assets/CREDITS.md','opengame-runtime/NOTICES.txt','node_modules/three/LICENSE','real-maps/data/README.md','character-motion/NOTICE.md'].map(path => readFile(path, 'utf8'))
);
const studioStyle = await readFile('fitting-room.css','utf8');
const storyStyle = await readFile('story.css','utf8');
const offline = script => page
  .replace('<link rel="stylesheet" href="./story.css">', () => '<style>' + storyStyle + '</style>')
  .replace('<link rel="stylesheet" href="./fitting-room.css">', () => '<style>' + studioStyle + '</style>')
  .replace('<html lang="zh-CN">','<html lang="zh-CN" data-offline-game>')
  .replace('<link rel="stylesheet" href="./scene.css">', () => '<style>' + sceneStyle + '</style><style data-phone-styles>' + phoneStyle + '</style>')
  .replace(/<script id="game-loader">[\s\S]*?<\/script>/, () =>
    '<script type="application/json" id="embedded-textures">' + JSON.stringify(textures) + '</script>\n' +
    '<script type="text/plain" id="asset-credits">' + [credits,...artCredits,motionCredits,notices,threeLicense,geoNotices,landmarkNotices,rapierLicense].join('\n\n').replace(/<\/script/gi,'<\\/script') + '</script>\n' +
    '<script type="module">' + script.replace(/<\/script/gi, '<\\/script') + '</script>');
await writeFile('dist/青禾骑手日记.html', offline(script));
