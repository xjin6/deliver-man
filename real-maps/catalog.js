import beijing from './data/beijing.json' with { type: 'json' };
import shanghai from './data/shanghai.json' with { type: 'json' };
import guangzhou from './data/guangzhou.json' with { type: 'json' };
import cmab from './data/beijing-cmab.json' with { type: 'json' };
import globfp from './data/beijing-globfp.json' with { type: 'json' };

export const districts = {
  beijing: { title: '劲松北社区', city: '北京', data: beijing, description: '沿劲松西街跑一单，从街边的小店送到居民楼下。' },
  shanghai: { title: '曹杨一村', city: '上海', data: shanghai, description: '从兰溪路拐进新村，沿着住宅区的小路寻找交接点。' },
  guangzhou: { title: '荔湾沙面', city: '广州', data: guangzhou, description: '骑过沙面的树荫和临江街道，在廊下停好车，步行交餐。' },
  qinghe: { title: '青禾海滨', city: '青禾', data: null, description: '从巷口面馆一路骑到东岸，在海滨步道遇见等单的同行。' },
};
const layers = { cmab, globfp };
export const layerNames = { osm: 'OSM 楼廓', cmab: 'CMAB 估高', globfp: '3D-GloBFP 估高' };

export function selectionFromHash(hash) {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const requested = params.get('city');
  const id = Object.hasOwn(districts, requested) ? requested : 'beijing';
  const layer = id === 'beijing' && Object.hasOwn(layers, params.get('buildings')) ? params.get('buildings') : 'osm';
  const entry = districts[id];
  const overlay = layer === 'osm' ? null : layers[layer];
  return { ...entry, id, layer, overlay, data: overlay ? { ...entry.data, buildings: overlay.buildings } : entry.data };
}

export function downloadMap(region) {
  const raw = districts[region.id].data;
  const data = region.overlay ? { openStreetMap: raw, buildingOverlay: region.overlay } : raw;
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url; link.download = region.id + '-' + region.layer + '.json'; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
