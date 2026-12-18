# 实景街区的地理数据

游戏使用地理轮廓、道路中心线和部分绿地水系生成街区。材质、楼面、路幅、交接设施以及游戏人物是《青禾》的场景设计，店铺、住户与订单为剧情设定。截图与模型生成的街景不能作为实际地址或导航使用。

| 游戏街区 | 地理范围（西、南、东、北，经纬度） | 快照与许可 |
|---|---|---|
| 北京朝阳·劲松北社区 | 116.44765, 39.88295, 116.45495, 39.88645 | [Geofabrik 北京，2026-11-29](https://download.geofabrik.de/asia/china/beijing/beijing-261129.osm.pbf)。来源为项目内此前裁出的 OSM 样本。 |
| 上海普陀·曹杨一村 | 121.39945, 31.23910, 121.4052, 31.2438 | [OSM 0.6 范围导出](https://api.openstreetmap.org/api/0.6/map?bbox=121.39945,31.23910,121.4052,31.2438)，2026-11-30。区域定位见 [曹杨一村](https://www.openstreetmap.org/way/494311442)。 |
| 广州荔湾·沙面 | 113.2343, 23.10765, 113.2442, 23.1113 | [OSM 0.6 范围导出](https://api.openstreetmap.org/api/0.6/map?bbox=113.2343,23.10765,113.2442,23.1113)，2026-11-30。区域定位见 [沙面](https://www.openstreetmap.org/relation/6679655)。 |

`beijing.json`、`shanghai.json`、`guangzhou.json` 均为 © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，按 [Open Data Commons Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 提供。每个源要素的数字指定 OSM way 或 relation，后加本样本的组成部分及路段序号。加工包括区域裁切、坐标换算、面积与字段筛选、路网在已有共享顶点处分段及预设示意参数。道路 y 高差、桥梁净空和楼门位置均未实测。沙面保留 OSM 岛岸，曹杨环浜的水面宽度按中心线示意。路幅及沙面楼高存在测绘标签与推算值混用的情形，以要素属性为准。

平面坐标为米。原点在每份 JSON 的 `origin`（WGS84 经度、纬度），X 向东、Z 向南；在中心点以 WGS84 椭球的经纬圈曲率换算。道路线裁到矩形，建筑保留质心落入矩形的完整轮廓。建筑的 `heightSource` 为 `tag` 时来自 OSM `height` 字段；`levels` 为层数乘 3 米；`illustrative` 是统一示意楼高。

## 两个独立的劲松楼体版本

数据在同一中心投影。每座楼的估算高度使用该数据源自己的轮廓。OSM 道路与其他数据源的屋顶存在位置和拆分差异，游戏的送餐点按当前楼体搭建。

- `beijing-cmab.json` 包含 CMAB v7 的 64 个屋顶轮廓和预测高度。Yecheng Zhang、Huimin Zhao、Ying Long。[原始数据](https://doi.org/10.6084/m9.figshare.27992417.v7)，[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。
- `beijing-globfp.json` 包含 3D-GloBFP 第 IX 卷第 2292 块的 168 个轮廓和预测高度，数据对应约 2020 年。Yangzi Che、Xuecao Li、Xiaoping Liu 等。[原始数据](https://doi.org/10.6084/m9.figshare.28904453.v4)，[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。

两项改动包括范围筛选、局部米制坐标投影、保留多边形和洞、厘米取位与渲染属性映射；完整采样说明和署名记录在各文件 `attribution`。

## 真实地标

`landmarks.json` 另列 8 处真实地标。每项保留 OSM 编号、对象链接、WGS84 经纬度和当前场景的米制 x/z，数据同属 © OpenStreetMap contributors，ODbL 1.0。建筑点取地图轮廓的面积中心；绿地点取样区内图形的中心，中心落在图形外时取图形内代表点。这些点供地图识别，游戏交餐入口另行安排。北京“劲松一区”的中心取自 [OSM 住宅用地轮廓](https://www.openstreetmap.org/way/980766801/history/2)，名称和社区背景可参见[北京市规自委的劲松北社区图文](https://ghzrzyw.beijing.gov.cn/zhengwuxinxi/zxzt/wsghs/2021dyj/d4j/202102/t20210210_2281725.html)。

广州三个建筑地标还与 Tsdsj/guangzhou-3d 的沙面样件按同一 OSM 编号作了交叉核对。C01 对应基督教沙面会堂（way 509641361），C07 对应万宝楼（way 352610312），B3 对应路德圣母堂（way 392765468）。会堂的南北立面依据和估高限度见[项目记录](https://github.com/Tsdsj/guangzhou-3d/blob/8e985efd338e85692b78c28c163c77e3daf08342/docs/P3-C01%E6%B2%99%E9%9D%A2%E4%BC%9A%E5%A0%82%E7%8B%AC%E7%AB%8B%E6%A0%B7%E4%BB%B6-2026-09-26.md)，万宝楼的信息见[沙面大街样件](https://github.com/Tsdsj/guangzhou-3d/blob/8e985efd338e85692b78c28c163c77e3daf08342/data/detail/shamian-dajie.json)。本清单使用 OSM 轮廓与地名；该项目的照片及模型未包含在地标清单内。

## 重建

使用安装了 `shapely` 和 `osmium` 的 Python，运行 `python real-maps/data/build.py beijing` 从 `prototypes/beijing-jinsong/data/` 重建北京三个版本。上海及广州可先从上表下载 XML，分别运行 `python real-maps/data/build.py shanghai shanghai.osm`、`python real-maps/data/build.py guangzhou guangzhou.osm`。公开 API 会反映后续编辑，游戏内随附的是表中日期的快照。该工具也支持相应日期的 Geofabrik 省市 PBF。
