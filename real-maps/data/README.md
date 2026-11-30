# Geographic data

Deliver Man uses mapped building outlines, street centerlines, parks and water features to place its neighborhoods. Façades, storefronts, characters, delivery addresses and events are original game designs. Street widths and building heights are approximate where source data is missing.

| District | Bounds (west, south, east, north; degrees) | Source snapshot |
| --- | --- | --- |
| Jinsong, Beijing | 116.44765, 39.88295, 116.45495, 39.88645 | [Geofabrik Beijing extract, November 29, 2026](https://download.geofabrik.de/asia/china/beijing/beijing-261129.osm.pbf), cropped to the Jinsong area. |
| Caoyang First Village, Shanghai | 121.39945, 31.23910, 121.4052, 31.2438 | [OSM bounding-box extract](https://api.openstreetmap.org/api/0.6/map?bbox=121.39945,31.23910,121.4052,31.2438), November 30, 2026. [Mapped neighborhood](https://www.openstreetmap.org/way/494311442). |
| Shamian, Guangzhou | 113.2343, 23.10765, 113.2442, 23.1113 | [OSM bounding-box extract](https://api.openstreetmap.org/api/0.6/map?bbox=113.2343,23.10765,113.2442,23.1113), November 30, 2026. [Mapped island](https://www.openstreetmap.org/relation/6679655). |

## OpenStreetMap

`beijing.json`, `shanghai.json`, `guangzhou.json`, their OpenStreetMap feature names, and `landmarks.json` contain data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the [Open Data Commons Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

The derivatives select features and tags, crop street lines and water areas, retain whole buildings whose centroids lie inside the bounds, and split roads at shared vertices. Feature identifiers retain the original OSM way or relation number followed by local component and road-segment numbers. English labels and transliterations for the extracts are in `english-names.json`; `localName` preserves the source label where a translation was applied.

Local coordinates are meters, with X pointing east and Z pointing south. Each JSON file records the WGS84 longitude and latitude of its origin. Coordinates are projected using the local radii of curvature of the WGS84 ellipsoid at the center of the extract. Road elevation changes, bridge clearance and delivery entrances have not been surveyed. The Shamian shoreline follows the mapped island, and the width of Caoyang Ring Canal is represented approximately from its centerline.

For buildings, `heightSource: tag` uses the OSM height tag; `levels` estimates three meters per mapped floor; `illustrative` supplies an assumed height. Road widths have comparable source flags.

## Alternate Beijing building layers

The two overlays share the Jinsong origin. Each building uses the estimated height supplied with its own footprint, and delivery stops are placed independently for the selected layer. Its footprint divisions and positions may disagree with OSM.

- **CMAB v7** (`beijing-cmab.json`) contains 64 roof outlines with predicted heights. Yecheng Zhang, Huimin Zhao and Ying Long. [Dataset](https://doi.org/10.6084/m9.figshare.27992417.v7) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- **3D-GloBFP, Part IX, Tile 2292** (`beijing-globfp.json`) contains 168 footprints with estimated heights. The dataset represents buildings around 2020. Yangzi Che, Xuecao Li, Xiaoping Liu et al. [Dataset](https://doi.org/10.6084/m9.figshare.28904453.v4) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

Modifications to both layers include selecting a subset, converting to local metric coordinates, retaining polygon holes, rounding positions to centimeters and mapping properties for rendering. Each layer's `attribution` field includes the source download, authorship, source checksum and transformation details.

## Geographic landmarks

Each of the eight entries in `landmarks.json` records its OSM ID, source URL, WGS84 coordinates and position in the local scene. Building pins use polygon centroids. Park pins use the center of the cropped area or a representative point within the polygon if the centroid falls outside. The Jinsong Area One pin uses its [mapped residential land-use polygon](https://www.openstreetmap.org/way/980766801/history/2). [Beijing Municipal Commission of Planning and Natural Resources: Jinsong neighborhood history](https://ghzrzyw.beijing.gov.cn/zhengwuxinxi/zxzt/wsghs/2021dyj/d4j/202102/t20210210_2281725.html).

Three Guangzhou landmarks were cross-checked against the corresponding OSM way IDs in Tsdsj's Guangzhou 3D research. C01 is Shamian Christ Church (way 509641361), C07 is the Wanbao Building (way 352610312), and B3 is the Church of Our Lady of Lourdes (way 392765468). See the [church research notes](https://github.com/Tsdsj/guangzhou-3d/blob/8e985efd338e85692b78c28c163c77e3daf08342/docs/P3-C01%E6%B2%99%E9%9D%A2%E4%BC%9A%E5%A0%82%E7%8B%AC%E7%AB%8B%E6%A0%B7%E4%BB%B6-2026-09-26.md), [Shamian Street records](https://github.com/Tsdsj/guangzhou-3d/blob/8e985efd338e85692b78c28c163c77e3daf08342/data/detail/shamian-dajie.json) and the [separate church model credits](../shamian-landmark/NOTICE.md).

## Rebuilding the extracts

With Python, Shapely and PyOsmium installed, run `python real-maps/data/build.py beijing` to rebuild the three Beijing variants from the included Jinsong GeoJSON. For Shanghai or Guangzhou, download the corresponding XML extract from the table and run `python real-maps/data/build.py shanghai shanghai.osm` or `python real-maps/data/build.py guangzhou guangzhou.osm`, using `--snapshot-date YYYY-MM-DD` for the date of the source. The tool also accepts a matching Geofabrik PBF. Live OSM downloads reflect subsequent edits.
