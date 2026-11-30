import { layerNames, downloadMap } from './catalog.js';
import { districtBase } from './cartography.js';

const $ = id => document.getElementById(id);
function urlLink(text, href) {
  const a = document.createElement('a'); a.href = href; a.textContent = text; a.target = '_blank'; a.rel = 'noopener'; return a;
}

export function setupDistrictMenu(region) {
  const {data} = region;
  document.body.dataset.city = region.id;
  $('area-title').textContent = region.title;
  $('area-description').textContent = region.description;
  $('minimap-title').textContent = $('pause-city').textContent = region.city + ' · ' + region.title;
  $('area-cartogram').hidden = !data;
  $('building-options').hidden = region.id !== 'beijing';
  if (data) {
    const canvas = $('area-plan');
    districtBase(canvas.getContext('2d'), data, canvas.width, 'dark', 7);
    $('plan-location').textContent = region.city + ' · ' + region.title;
    $('plan-size').textContent = Math.round(data.width) + ' × ' + Math.round(data.depth) + ' m';
    $('plan-source').textContent = 'Streets © OpenStreetMap · ' + layerNames[region.layer];
  }
  function change(city, layer = 'osm') {
    if (city === region.id && layer === region.layer) return;
    const hash = new URLSearchParams({city});
    if (layer !== 'osm') hash.set('buildings',layer);
    location.hash = hash.toString();
  }
  window.addEventListener('hashchange', () => location.reload());
  for (const button of document.querySelectorAll('#city-choices [data-city]')) {
    button.setAttribute('aria-pressed',String(button.dataset.city === region.id));
    button.onclick = () => change(button.dataset.city);
  }
  for (const button of $('building-options').querySelectorAll('button')) {
    button.setAttribute('aria-pressed',String(button.dataset.layer === region.layer));
    button.onclick = () => change('beijing',button.dataset.layer);
  }
  $('map-origin').textContent = data ? region.city + ' · ' + region.title + '. Shops, orders, handoff locations and building facades are fictional.' : 'Qinghe Waterfront is a fictional district.';
  $('data-details').textContent = !data ? 'Its streets and buildings are generated locally.' : region.overlay
    ? 'The streets follow OpenStreetMap. Building outlines and estimated heights come from ' + layerNames[region.layer] + '. Some building positions may differ from the street map.'
    : 'Streets and building outlines follow OpenStreetMap. Heights and road widths are estimated where the map has no measurements.';
  const links = $('data-links');
  if (data) links.append(urlLink('© OpenStreetMap contributors · ODbL 1.0','https://www.openstreetmap.org/copyright'));
  if (region.layer === 'cmab') links.append(urlLink('CMAB · Zhang, Zhao & Long · CC BY 4.0','https://doi.org/10.6084/m9.figshare.27992417.v7'));
  if (region.layer === 'globfp') links.append(urlLink('3D-GloBFP · Che et al. · CC BY 4.0','https://doi.org/10.6084/m9.figshare.28904453.v4'));
  if (region.id === 'guangzhou') links.append(urlLink('Shamian Christ Church · Tsdsj/guangzhou-3d · MIT / ODbL','https://github.com/Tsdsj/guangzhou-3d/tree/8e985efd338e85692b78c28c163c77e3daf08342'));
  $('download-map').hidden = !data; $('download-map').onclick = () => downloadMap(region);
  $('map-credits-button').onclick = () => $('map-credits').showModal();
  $('close-credits').onclick = () => $('map-credits').close();
}
