# 工具与数据约定

使用 Node.js 18 或以上版本。命令从本技能目录运行，仅用内置模块。Three.js 从宿主传入。先测试正常与异常分支。

```sh
node scripts/test.mjs
node scripts/test.mjs --example > demo.json
node scripts/check.mjs demo.json
```

第三条命令应报告三项通过。把 demo.json 中 foot 的所有 Y 增加 0.04，再跑检查，seat 应报 floating。不要对原资产做故障注入。两个 CLI 的退出码 0 表示所传条件通过，1 表示检测到问题，2 表示输入或执行错误。主程序须额外审查检查清单是否完整。

## 切缝、展开与回贴

在项目里按实际路径引入 three-tools.mjs。对每圈等点数、按相同方向编号且未重复首点的戒环或握片侧壁，可按下例展开。三角形顺序与原几何不同就新建几何，禁止只把 UV 数组覆盖到未知索引上。

```js
import {unwrapStrip, packUV} from './scripts/three-tools.mjs'
const rings = [0, 2].map(y => [[-1,y,-1], [-1,y,1], [1,y,1], [1,y,-1]])
const side = unwrapStrip(rings)
const atlasUV = packUV(side.uv, {x:2,y:2,w:8,h:32}, 64)
const geo = new THREE.BufferGeometry()
geo.setAttribute('position', new THREE.Float32BufferAttribute(side.positions, 3))
geo.setAttribute('uv', new THREE.Float32BufferAttribute(atlasUV, 2))
geo.computeVertexNormals()
```

结果是 8 个侧面三角形。索引零处切开，U 沿截面序列、V 沿周长，size 给出两个方向的平均累计长度。检查法线朝外，必要时同步反转各截面的绕序。端盖另行三角化并独占矩形。弯曲严重就拆岛，不能用矩形硬拉。packUV 接收左上角像素坐标，内缩 0.1 格并转换到左下原点 UV。对顶行在前的数据用匹配的上传方向，四角贴不同色验证，勿在导入时再翻转坐标。

## 绘图和补缺

按图集高宽栅格化。逐三角形遍历其整数包围框，以格心重心坐标判断覆盖并插值三维位置。共享边采用一致的归属规则。对比岛号，跨材质冲突须拆分。极细面可能没有覆盖格心，放大该岛后重算。在电子表格中用每格的调色板键保存颜色，条件格式只负责预览。行列一一对应，禁合并、缩放或按截图取色。导回时核对尺寸、键集合、保护格和变化格数量。

最小演示数据如下。把这段保存为 atlas.json。第一条检查会报告两格缺色。带输出路径时就在四邻域内从已着色点向外补洞，输出文件必须是新文件。

```json
{"width":4,"height":1,"charts":[{"id":"wood","x":0,"y":0,"w":2,"h":1},{"id":"iron","x":2,"y":0,"w":2,"h":1}],"coverage":[1,1,1,1],"pixels":["a",null,null,"b"],"palette":{"a":"#8a482d","b":"#424e61"}}
```

```sh
node scripts/atlas.mjs atlas.json
node scripts/atlas.mjs atlas.json repaired.json
node scripts/atlas.mjs repaired.json
```

- 结果应为 a、a、b、b。仅当每个连通域为同材质时使用自动修补。复杂木纹、字形优先复用材质规则或手绘，人工检查修补边界。独立空岛没有种子会保留失败。脚本不替你扩边。若修复影响边缘，重新扩边后再验。
- 数组按顶行在前逐行存储。coverage 只标需要着色的格子，刻意透明单独保护。charts 用独占矩形，pad 表示四周留白宽度。mask 可选，为含扩边的从零开始岛序号，外部为 -1。在修复输出中重新生成衍生数据后再导入引擎，勿沿用旧缓存。
- 成品另传 uv，按三角形展开为扁平的 [u0,v0,u1,v1,u2,v2,...]，V 轴朝上。每面采样 66 点。核对 samples = 66 × 面数，missed、crossing、withoutCenters、unresolved 均为零。无 UV 的例子只测颜色。采样无法识别整面贴错岛、所有岛内互叠或全部细缝，必须对照岛号和棋盘格实图。

## 采集几何与视图

```js
import {snapshot, capture} from './scripts/three-tools.mjs'
// roof, sill, column and building are actual Three.js objects in the same scene.
const parts = snapshot(THREE, {tile:roof, beam:sill, foot:column}, building)
const data = JSON.stringify({parts, checks})
// Save data as assembly.json locally. Use world coordinates for the camera target.
const bounds = new THREE.Box3().setFromObject(building).getBoundingSphere(new THREE.Sphere())
const frames = capture(THREE, renderer, scene, bounds.center, bounds.radius)
```

```sh
node scripts/check.mjs assembly.json
```

复制 demo.json 中的 checks 结构，按实际构件重新测数值。parts 为名称到三角形列表的映射，每面三个 [x,y,z]。使用同一 Y 向上的局部坐标系。snapshot 遍历传入节点的所有网格，包括隐藏后代，遵循 drawRange。隔离代理体、LOD、碰撞体和合批范围，避免重复。实例、骨骼、变形或着色器位移要先导出当前姿态的真实三角形。capture 面向同步渲染到画布的渲染器，返回七组 pose 与 PNG data URL。检查空帧、裁切和遮挡。延迟或异步管线用 orbit 构造相机并等待渲染和回读完成。另存游戏原相机帧。

| kind | 必要数据与含义 | 失败后优先看 |
|---|---|---|
| exclude | part 与轴对齐禁入盒 min、max。六面各内缩 tolerance，裁剪后有正面积进入内部就报错 | first.index 与 first.witness，核实禁区是否包含设计搭接 |
| support | part 为脚，base 为支座，xz 为二维点列，embed 为允许嵌入。间隙等于脚底最低 Y 减支座最高 Y | 缺投影、间隙超过 tolerance，或小于 −embed − tolerance |
| topology | part、正焊接半径 tolerance、预期开边环数 loops，可选 sizes 为各环顶点数、components 默认为 1 | 非流形边、绕序、塌陷、分叉、边界环与连通块数 |

所有规则都要有唯一 id 和明确的 tolerance。焊接半径须低于最小真实间隔，防止误焊。unchecked 不会自动改变退出码，关键部件未覆盖时不得签收。倾斜连接先变到接触局部系，复杂空腔拆成多个禁区。采点无法证明整个接触面连续，边图也无法判断自交，曲面和运动件须增加剖面、相位和碰撞检查。
