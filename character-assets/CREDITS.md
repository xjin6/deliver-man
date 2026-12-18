# 青禾人物资源

《青禾·骑手日记》的人物使用 MakeHuman Community 的官方 CC0 人体网格、权重、形变及系统素材。角色衣装、标识、头盔与制服帽、烘焙纹理、游戏骨骼精简与动画在本项目中制作或适配。所有游戏内资源均在本地加载。

* 原始人体与权重来自 [MakeHuman](https://github.com/makehumancommunity/makehuman/tree/master/makehuman/data)，包括 hm08、default.mhskel、default_weights.mhw。
* 体型和面部形变来自 [MPFB](https://github.com/makehumancommunity/mpfb2/tree/master/src/mpfb/data/targets/macrodetails) 的 young male、old male、young female Asian targets。
* 服装、眼睛、眉毛、头发、鞋、皮肤来自 [MakeHuman System Assets CC0](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html)。使用 male_casualsuit03、male_casualsuit05、male_worksuit01、shoes02、low-poly eyes、brown eye、eyebrow001、short01、ponytail01、young_asian_male、middleage_asian_male、young_asian_female。
* 眼睑、眉部与口部表情衍生自 Mika Suominen 的 [Faceunits 01](https://static.makehumancommunity.org/assets/assetpacks/faceunits01.html)，原始授权为 CC0。
* 原始资源权利人包括 Data Collection AB、Joel Palmius 和 Jonas Hauquier。完整许可随附于 CC0.txt。衍生模型量化数据存储于项目根目录的 character-geometry.json。

本版近景人物新增的部件与处理如下。

* 两种脸型组合使用 [MPFB 固定版本的头部雕形](https://github.com/makehumancommunity/mpfb2/tree/d9648f3257a0b9712281d466245f30d656250154/src/mpfb/data/targets)。数据含下颌宽度与前突、两侧颧骨和脸颊体积、鼻梁/鼻尖、下唇体积。各职业和个体采用不同权重。MPFB 的[许可第 C 节](https://github.com/makehumancommunity/mpfb2/blob/d9648f3257a0b9712281d466245f30d656250154/LICENSE.md)将模型、材质与形变数据列为 CC0。
* 眼球采用官方系统素材 `eyes/high-poly`；眨眼的睫毛采用 `eyelashes01`；上下牙列采用 `teeth_shape01`。均来自 MakeHuman System Assets **CC0** 包，OBJ 和 MHCLO 自带授权头。按三种体型拟合后保留 UV、绑定头部或下颌，并将睫毛表面绑定到相同的眼睑形变。说话增加了 Faceunits 01 中的圆唇与抬眉。
* 新增皮肤微法线从已授权皮肤贴图的局部细节派生。骑手外层马甲、立体袋盖、缝线、反光带、两套配色、头盔内衬和透明镜片、门岗制服/腰带钥匙、店员腰巾由本项目制作。马甲与腰带从所穿衣料的表面和骨骼权重拟合。
* 人体细节和服装图集的离线制作脚本分别是 `character-tools/bake-anatomy.py` 和 `character-tools/bake-uniform.py`。走跑数据来源和许可单独记录于 `character-motion/NOTICE.md`。

## 近景人物与街区服饰

* `character-tools/bake-portraits.py` 从上述 CC0 皮肤和衣料生成四套 2048 × 2048 头像颜色与微法线贴图、三套可染色便服底纹和共用的马甲织物法线。胡茬、细纹、局部肤色与织物褶皱由项目在对应的 UV 区域生成。
* `character-surface.js` 保留原有蒙皮权重和面部表情，细分头颈曲面，另加下颌及鼻梁形变。头盔装饰、后反光镜片、护指手套、帽檐包边、保安镜框和对话表情节奏由项目制作。角色动作继续使用上方列出的 CMU 步行和跑步片段。
