# 丰富的教学表现形式

先确定学生要解释的关系或变化，再选择空间、图形、动画与操作方式。教师指定 3D 时，应在交付中实现可操作的三维场景，并验证相机与几何确实在浏览器中渲染。

| 学生要观察的内容 | 可用形式 | 主要操作 |
| --- | --- | --- |
| 空间分区、连接与层次 | Three.js / WebGL 3D | 旋转、缩放、平移、拾取对象、显示或隐藏层 |
| 数据块装配、层叠和拆解 | CSS 3D、WebGL | 分层展开、逐步变换、复位 |
| 大量粒子、数据流、连续信号 | Canvas 2D 或 WebGL | 参数修改、暂停、拖动时间轴、轨迹检查 |
| 协议和算法步骤 | SVG、Canvas、DOM 或混合 | 单步、回放、状态检查、错误情景 |
| 数值关系与变化趋势 | 交互图表结合算式 | 调参数、查看数据点、比较结果 |
| 真实物体与结构 | glTF/GLB 模型结合说明 | 模型旋转、部件选择、剖视或爆炸图 |
| 操作示范与听觉材料 | 本地视频、音频结合时间线 | 播放暂停、定位、字幕、分段练习 |

这些形式可以组合，例如三维网络拓扑配合二维报文检查，三维状态块配合逐步算式。每次设计明确本次的视觉结构、颜色语义与主要操作，围绕教学对象组织内容。

## 准备离线三维引擎

用本技能真实路径向上两级得到 PACKAGE_ROOT。在教师课程目录中执行以下命令，将路径替换为真实绝对路径。

```powershell
node "PACKAGE_ROOT/bin/workshop.mjs" prepare-3d "COURSE/vendor"
```

返回的 script 为 teaching-3d.js，license 为 THREE-LICENSE.txt。它们随本包安装的 Three.js 版本生成，本包 npm-shrinkwrap.json 固定具体依赖。引擎为经典脚本，提供全局 Teaching3D，包含 THREE、OrbitControls、GLTFLoader，可直接由 file:// 加载。

在 HTML 中先加载引擎，再加载课程自己的逻辑。

```html
<script src="vendor/teaching-3d.js"></script>
<script src="app.js"></script>
```

在课程演示的 resources 中声明引擎、许可和逻辑文件。例如 HTML 使用 vendor/teaching-3d.js，则其 path 保持这一相对地址，file 指向课程目录中真实的 vendor 文件。source 的本地绝对路径也可用。

课程逻辑通过下面的接口创建场景。

```javascript
const { THREE, OrbitControls, GLTFLoader } = window.Teaching3D;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
const controls = new OrbitControls(camera, canvas);
```

参考 examples/network-3d.json 和 examples/demos/network-3d/，学习离线资源组织、场景与策略模型的连接、Canvas 降级以及对象拾取。新主题据其结构重新设计。

## 模型、贴图与本地预览

程序化几何和Canvas生成纹理适合直接离线打开。模型、纹理、模块和动态 fetch 可能需要 HTTP 源。可在导出后运行以下命令，使用返回的回环地址打开课程。

```powershell
node "PACKAGE_ROOT/bin/workshop.mjs" serve "EXPORT_DIRECTORY"
```

服务仅在 127.0.0.1 上读取课程目录，端口默认自动选择，Ctrl+C 停止。可用 --port 8080 指定端口。GLTFLoader 可加载本地 .gltf/.glb，模型引用的 .bin、贴图等也需放入 resources。压缩模型可能需要额外解码器，按模型实际要求准备并验证。独立二进制模型也可用 GLTFLoader.parse 与内嵌数据处理，减少加载条件。

静态 check 不解析 glTF 内部依赖，也不执行加载代码。必须在交付副本中测试模型与贴图实际加载，检查请求没有指向未交付的外部文件。

## 三维课堂交互

- 为观察提供合适的初始相机、复位视角和可读标签。拾取应命中真实对象，透明标签区域应避免挡住对象选择。
- 将过程、参数和结论放在可读面板中，让三维动画与真实计算模型一致。教师能逐步、回放、暂停和重新验证。
- 键盘或表单提供等价的设备/对象选择。窄屏能操作主要功能，颜色和动画之外也有文字状态。
- 控制像素比、几何复杂度和帧率，按设备调整。隐藏页面时暂停播放；遵循减少动态效果设置，正确释放几何、纹理、控制器和渲染上下文。
- 使用 WebGL 支持检测和 webglcontextlost 事件处理。出现兼容问题时提供文字或二维视图，继续展示同一组数据、步骤和结论，并在界面标明当前呈现方式。

## 验证

浏览器验收应确认 WebGL 实际绘制调用、相机拖动/缩放改变、拾取与参数变化的结果。再检查完整播放、暂停、复位、动态大小调整和上下文丢失。模型题目使用已知数据或可手工验算的场景，保证结论随规则或算法变化。

单独检查无 WebGL、减少动态效果和离线条件。截取桌面与窄屏画面，检查标签大小、遮挡及操作可达性。算法与交互验证结果随材料交付。
