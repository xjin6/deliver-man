import * as esbuild from 'esbuild';
const context = await esbuild.context({
  entryPoints: ['main3d.js'], bundle: true, format: 'esm',
  loader:{'.task':'binary','.wasm':'binary'},
  outfile: 'bundle.js', sourcemap: false, logLevel: 'info',
});
await context.watch();
const server = await context.serve({ servedir: '.', host: '127.0.0.1', port: 5173 });
console.log('Qinghe delivery prototype: http://127.0.0.1:' + server.port);
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => { await context.dispose(); process.exit(0); });
}
