#!/usr/bin/env python3
"""Rebuild compact Qinghe street maps. Python 3, shapely and osmium are required.

Run with --help. Shanghai and Guangzhou use OSM XML or a Geofabrik PBF.
Beijing uses the existing Jinsong GeoJSON samples.
"""
import argparse
import collections
import datetime
import json
import math
import re
from pathlib import Path

from shapely.geometry import LineString, Polygon, box, shape
from shapely.ops import unary_union

HERE = Path(__file__).resolve().parent
REPO = HERE.parent.parent
ENGLISH_NAMES = json.loads((HERE / 'english-names.json').read_text(encoding='utf-8'))
REGIONS = {
    'beijing': ('Beijing', 'Jinsong', 'beijing', (116.44765, 39.88295, 116.45495, 39.88645)),
    'shanghai': ('Shanghai', 'Caoyang First Village', 'shanghai', (121.39945, 31.23910, 121.4052, 31.2438)),
    'guangzhou': ('Guangzhou', 'Shamian', 'guangdong', (113.2343, 23.10765, 113.2442, 23.1113)),
}
ROAD_WIDTH = {'motorway': 13, 'trunk': 13, 'primary': 13, 'secondary': 10, 'tertiary': 8,
              'residential': 6, 'unclassified': 5, 'pedestrian': 4.5, 'service': 3.8,
              'living_street': 4, 'cycleway': 2.5, 'footway': 2, 'path': 1.8, 'steps': 1.6,
              'track': 3}
OSM_TAGS = ('building', 'building:levels', 'height', 'name', 'highway', 'water', 'natural',
            'leisure', 'area', 'landuse', 'place', 'waterway', 'bridge', 'tunnel', 'layer',
            'access', 'bicycle', 'foot', 'width', 'surface')


def decode_metres(raw):
    match = re.fullmatch(r'\s*(\d+(?:\.\d+)?)\s*(m|米|ft)?\s*', str(raw or ''))
    if not match:
        return None
    value = float(match[1]) * (0.3048 if match[2] == 'ft' else 1)
    return value if math.isfinite(value) and value > 0 else None


def parts(geometry, typename):
    if geometry.is_empty:
        return
    if geometry.geom_type == typename:
        yield geometry
    elif hasattr(geometry, 'geoms'):
        for component in geometry.geoms:
            yield from parts(component, typename)


def pbf_features(path, bounds):
    import osmium
    from shapely import wkb

    clip = box(*bounds)
    nearby = clip.buffer(.12).bounds
    factory = osmium.geom.WKBFactory()
    stream = (osmium.FileProcessor(str(path)).with_locations().with_areas()
              .with_filter(osmium.filter.EntityFilter(osmium.osm.WAY | osmium.osm.AREA))
              .with_filter(osmium.filter.KeyFilter('highway', 'building', 'natural', 'waterway', 'leisure', 'landuse', 'place')))
    for obj in stream:
        is_road = obj.is_way() and 'highway' in obj.tags and obj.tags.get('area') != 'yes'
        is_waterline = obj.is_way() and obj.tags.get('waterway') in ('river', 'stream', 'canal')
        is_area = obj.is_area() and (obj.tags.get('building', 'no') != 'no' or
                  obj.tags.get('natural') == 'water' or obj.tags.get('waterway') == 'riverbank' or
                  obj.tags.get('leisure') in ('park', 'garden') or obj.tags.get('landuse') in ('village_green', 'grass') or
                  obj.tags.get('place') == 'island')
        if not (is_road or is_waterline or is_area):
            continue
        linear = is_road or is_waterline
        ring = obj.nodes if linear else next(iter(obj.outer_rings()), None)
        if ring is None or not len(ring) or not ring[0].location.valid():
            continue
        p = ring[0]
        if not (nearby[0] <= p.lon <= nearby[2] and nearby[1] <= p.lat <= nearby[3]):
            if not (is_area and obj.tags.get('natural') == 'water' and 'water' in obj.tags):
                continue
        try:
            geometry = wkb.loads(factory.create_linestring(obj) if linear else factory.create_multipolygon(obj), hex=True)
        except (RuntimeError, ValueError):
            continue
        if not clip.intersects(geometry):
            continue
        feature_id = ('way/' if linear or obj.from_way() else 'relation/') + str(obj.id if linear else obj.orig_id())
        yield feature_id, {k: obj.tags[k] for k in OSM_TAGS if k in obj.tags}, geometry


def projection(bounds):
    west, south, east, north = bounds
    center = [(west + east) / 2, (south + north) / 2]
    radians = math.pi / 180
    lat = center[1] * radians
    scale = 1 - 0.0066943799901413165 * math.sin(lat) ** 2
    sx = radians * 6378137 * math.cos(lat) / math.sqrt(scale)
    sz = radians * 6378137 * (1 - 0.0066943799901413165) / scale ** 1.5
    def project(p):
        return (round((p[0] - center[0]) * sx, 2), round((center[1] - p[1]) * sz, 2))
    def points(raw):
        result = []
        for p in raw:
            q = project(p)
            if not result or q != result[-1]:
                result.append(q)
        return result
    return center, round((east-west)*sx,2), round((north-south)*sz,2), points


def build_height_layers():
    _, _, _, points = projection(REGIONS['beijing'][3])
    for source in ('cmab', 'globfp'):
        geo = json.loads((REPO/'prototypes/beijing-jinsong/data'/f'{source}.geojson').read_text())
        buildings = []
        for feature in geo['features']:
            data = feature['properties']
            for index, polygon in enumerate(parts(shape(feature['geometry']), 'Polygon')):
                rings = [points(r.coords) for r in [polygon.exterior, *polygon.interiors]]
                buildings.append(dict(id=f"{feature['id']}:{index}", name='', kind='yes',
                                      height=data['height_m'], heightSource=f'{source}-estimate', rings=rings))
        attribution = dict(geo['attribution'])
        attribution['gameChanges'] = 'Projection into a local metric frame (X east, Z south), coordinates rounded to centimetres, polygon parts separated for rendering.'
        (HERE/f'beijing-{source}.json').write_text(json.dumps(dict(buildings=buildings,attribution=attribution),ensure_ascii=False,separators=(',',':'),allow_nan=False)+'\n')


def build(region, pbf, snapshot_date=None):
    city, district, province, bounds = REGIONS[region]
    center, width_m, depth_m, points = projection(bounds)
    clip = box(*bounds)
    snapshot = snapshot_date or datetime.date(2026,11,29)
    source_url = f'https://download.geofabrik.de/asia/china/{province}/{province}-{snapshot:%y%m%d}.osm.pbf'
    if region == 'beijing':
        j = json.loads((REPO/'prototypes/beijing-jinsong/data/osm.geojson').read_text())
        features = [(f['id'], f['properties'], shape(f['geometry'])) for f in j['features']]
        source_url = j['source']
        snapshot = datetime.date(2026,11,29)
    else:
        features = pbf_features(pbf, bounds)
        if pbf.suffix == '.osm':
            source_url = 'https://api.openstreetmap.org/api/0.6/map?bbox=' + ','.join(map(str,bounds))
            snapshot = snapshot_date or datetime.date.today()
    buildings, roads, water, parks, islands = [], [], [], [], []
    waterlines = []
    for fid, tags, geom in features:
        name = tags.get('name', '')
        if 'highway' in tags and geom.geom_type in ('LineString', 'MultiLineString'):
            kind = tags['highway']
            if kind not in ROAD_WIDTH and not kind.endswith('_link'):
                continue
            for i, line in enumerate(parts(geom.intersection(clip), 'LineString')):
                coords = points(line.coords)
                if len(coords) < 2:
                    continue
                width = decode_metres(tags.get('width')) or (5.5 if kind.endswith('_link') else ROAD_WIDTH[kind])
                road = dict(id=f'{fid}:{i}',name=name,kind=kind,width=round(min(24,max(1,width)),2),points=coords)
                road.update({k: tags[k] for k in ('layer','bridge','tunnel','access','bicycle','foot','surface') if k in tags})
                roads.append(road)
        elif tags.get('waterway') in ('river','canal','stream') and geom.geom_type == 'LineString':
            for i, line in enumerate(parts(geom.intersection(clip),'LineString')):
                coords = points(line.coords)
                if len(coords) >= 2:
                    waterlines.append((fid+f':{i}', name, tags, LineString(coords)))
        elif tags.get('building','no') != 'no':
            for i, poly in enumerate(parts(geom,'Polygon')):
                if not clip.covers(poly.centroid):
                    continue
                rings = [points(r.coords) for r in [poly.exterior, *poly.interiors]]
                if len(rings[0]) < 4:
                    continue
                h = decode_metres(tags.get('height'))
                floors = decode_metres(tags.get('building:levels'))
                kind = tags['building']
                default_h = (3.4 if kind in ('roof','garage','garages','shed','hut','kiosk')
                             else {'beijing':12,'shanghai':12,'guangzhou':10.5}[region])
                buildings.append(dict(id=f'{fid}:{i}',name=name,kind=kind,rings=rings,
                                      height=round(min(350,h or (floors * 3 if floors else default_h)),2),
                                      heightSource='tag' if h else 'levels' if floors else 'illustrative'))
        elif geom.geom_type in ('Polygon','MultiPolygon'):
            if not geom.is_valid:
                geom = geom.buffer(0)
            for i, poly in enumerate(parts(geom.intersection(clip),'Polygon')):
                rings=[points(r.coords) for r in [poly.exterior,*poly.interiors]]
                if len(rings[0])<4:continue
                feature = dict(id=f'{fid}:{i}',name=name,rings=rings)
                if tags.get('place') == 'island':
                    islands.append(feature)
                elif tags.get('natural') == 'water' or tags.get('waterway') == 'riverbank':
                    water.append(feature)
                else:
                    parks.append(feature)
    # Some small streams have only an OSM centreline. Avoid duplicating reaches
    # with a surveyed outline and distinguish decorative widths in the payload.
    mapped_water = unary_union([Polygon(a['rings'][0],a['rings'][1:]) for a in water])
    region_box = box(-width_m/2, -depth_m/2, width_m/2, depth_m/2)
    for fid, name, tags, line in waterlines:
        width = decode_metres(tags.get('width')) or (10 if tags['waterway'] in ('river','canal') else 2)
        if not mapped_water.is_empty and line.intersection(mapped_water.buffer(1)).length > line.length*.5:
            continue
        footprint = line.buffer(width/2,cap_style=2,join_style=2).intersection(region_box).difference(mapped_water)
        for i, poly in enumerate(parts(footprint,'Polygon')):
            rings=[[(round(x,2),round(z,2)) for x,z in r.coords] for r in [poly.exterior,*poly.interiors]]
            water.append(dict(id=fid+f':{i}',name=name,rings=rings,geometrySource='mapped-centreline',width=width,
                              widthSource='tag' if decode_metres(tags.get('width')) else 'illustrative'))
    # Split by existing shared OSM vertices only. Crossing lines lacking a shared
    # node (e.g. an overpass) must not acquire a fictional junction.
    seen = collections.Counter()
    for road in roads:
        seen.update(set(road['points']))
    segments = []
    for road in roads:
        coords = road['points']
        indices = [0] + [i for i in range(1,len(coords)-1) if seen[coords[i]]>1] + [len(coords)-1]
        for index,(a,b) in enumerate(zip(indices,indices[1:])):
            segments.append({**road, 'id':road['id']+f':{index}', 'points':coords[a:b+1]})
    result=dict(id=region,city=city,district=district,origin=[round(v,8) for v in center],bbox=bounds,
                width=width_m,depth=depth_m,buildings=buildings,roads=segments,
                water=water,parks=parks,islands=islands,credit='© OpenStreetMap contributors · ODbL 1.0',
                sourceUrl=source_url,observationDate=snapshot.isoformat(),license='https://opendatacommons.org/licenses/odbl/1-0/')
    for theme in ('roads', 'buildings', 'water', 'parks', 'islands'):
        for feature in result[theme]:
            original = feature['name']
            if original in ENGLISH_NAMES:
                feature.update(localName=original, name=ENGLISH_NAMES[original])
    (HERE/(region+'.json')).write_text(json.dumps(result,ensure_ascii=False,separators=(',',':'),allow_nan=False)+'\n')
    print(city,district,len(buildings),'buildings',len(roads),'ways',len(segments),'road segments',
          len(water),'water',len(parks),'parks',len(islands),'islands')
    if region == 'beijing':
        build_height_layers()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('region',choices=REGIONS)
    parser.add_argument('pbf',type=Path,nargs='?',help='OSM bounding-box XML (.osm) or regional Geofabrik PBF')
    parser.add_argument('--snapshot-date',type=datetime.date.fromisoformat,help='date of the input file (YYYY-MM-DD)')
    args = parser.parse_args()
    if args.region != 'beijing' and not args.pbf:
        parser.error('pass the matching regional PBF')
    build(args.region,args.pbf,args.snapshot_date)
