import * as esbuild from 'esbuild';
import { mkdir, copyFile, cp, readFile, readdir, writeFile } from 'node:fs/promises';
await mkdir('dist', { recursive: true });
await esbuild.build({
  entryPoints: ['main3d.js'], bundle: true, format: 'esm',
  outfile: 'dist/bundle.js', minify: true, logLevel: 'info',
});
await Promise.all(['index.html', 'scene.css', 'phone.css'].map(file => copyFile(file, 'dist/' + file)));
await cp('character-assets', 'dist/character-assets', { recursive: true });
await copyFile('opengame-runtime/NOTICES.txt','dist/OpenGame-NOTICES.txt');
await copyFile('character-motion/NOTICE.md','dist/Motion-CREDITS.md');
await mkdir('dist/map-data',{recursive:true});
for (const name of await readdir('real-maps/data')) {
  if (name.endsWith('.json') || name === 'README.md') await copyFile('real-maps/data/'+name,'dist/map-data/'+name);
}
const landmarkNotices = (await Promise.all(['LICENSE.txt','NOTICE.md','parameters.json'].map(name =>
  readFile('real-maps/shamian-landmark/'+name,'utf8')))).join('\n\n');
await writeFile('dist/map-data/SHAMIAN-NOTICES.txt',landmarkNotices);

// The desktop edition also opens directly from Finder or Explorer, without a server.
const files = (await readdir('character-assets')).filter(name => name.endsWith('.webp'));
const textures = Object.fromEntries(await Promise.all(files.map(async name => {
  const bytes = await readFile('character-assets/' + name);
  return ['./character-assets/' + name, 'data:image/webp;base64,' + bytes.toString('base64')];
})));
const [page, sceneStyle, phoneStyle, script, credits, notices, threeLicense, geoNotices, motionCredits] = await Promise.all(
  ['index.html', 'scene.css', 'phone.css', 'dist/bundle.js', 'character-assets/CREDITS.md','opengame-runtime/NOTICES.txt','node_modules/three/LICENSE','real-maps/data/README.md','character-motion/NOTICE.md'].map(path => readFile(path, 'utf8'))
);
const offline = page
  .replace('<html lang="en">','<html lang="en" data-offline-game>')
  .replace('<link rel="stylesheet" href="./scene.css">', () => '<style>' + sceneStyle + '</style><style data-phone-styles>' + phoneStyle + '</style>')
  .replace(/<script id="game-loader">[\s\S]*?<\/script>/, () =>
    '<script type="application/json" id="embedded-textures">' + JSON.stringify(textures) + '</script>\n' +
    '<script type="text/plain" id="asset-credits">' + [credits,motionCredits,notices,threeLicense,geoNotices,landmarkNotices].join('\n\n').replace(/<\/script/gi,'<\\/script') + '</script>\n' +
    '<script type="module">' + script.replace(/<\/script/gi, '<\\/script') + '</script>');
await writeFile('dist/deliver-man.html', offline);
