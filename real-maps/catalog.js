import beijing from './data/beijing.json' with { type: 'json' };
import shanghai from './data/shanghai.json' with { type: 'json' };
import guangzhou from './data/guangzhou.json' with { type: 'json' };
import cmab from './data/beijing-cmab.json' with { type: 'json' };
import globfp from './data/beijing-globfp.json' with { type: 'json' };

export const districts = {
  beijing: { title: 'Jinsong', city: 'Beijing', data: beijing, description: 'Ride along Jinsong West Street, from a neighborhood noodle shop to the gate of a brick apartment courtyard.' },
  shanghai: { title: 'Caoyang First Village', city: 'Shanghai', data: shanghai, description: 'Turn off Lanxi Road and follow the lanes between the homes of Caoyang First Village.' },
  guangzhou: { title: 'Shamian', city: 'Guangzhou', data: guangzhou, description: 'Follow the river through Shamian, park under the trees and carry your order to the arcade.' },
  qinghe: { title: 'Qinghe Waterfront', city: 'Qinghe', data: null, description: 'Follow the road from Alley Noodles to the east bay. Other couriers wait for work along the promenade.' },
};
const layers = { cmab, globfp };
export const layerNames = { osm: 'OSM footprints', cmab: 'CMAB estimates', globfp: '3D-GloBFP estimates' };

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
