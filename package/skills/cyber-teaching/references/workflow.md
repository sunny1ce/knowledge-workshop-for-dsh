# 课程数据与导出

## 路径和命令

设本技能实际目录为 PACKAGE_ROOT/skills/cyber-teaching，向上两级为 PACKAGE_ROOT。下面命令中的 PACKAGE_ROOT、COURSE 和 OUTPUT 均替换为实际绝对路径。

```powershell
node "PACKAGE_ROOT/bin/workshop.mjs" validate "COURSE/course.json"
node "PACKAGE_ROOT/bin/workshop.mjs" check "COURSE/course.json"
node "PACKAGE_ROOT/bin/workshop.mjs" export "COURSE/course.json" --out "OUTPUT"
node "PACKAGE_ROOT/bin/workshop.mjs" prepare-3d "COURSE/vendor"
node "PACKAGE_ROOT/bin/workshop.mjs" serve "OUTPUT/REVISION"
node "PACKAGE_ROOT/bin/workshop.mjs" restore "OUTPUT/REVISION/course.json" --out "NEW_COURSE"
node "PACKAGE_ROOT/bin/workshop.mjs" verify "OUTPUT/REVISION" --plan "COURSE/verification.json" --report "COURSE/reports/latest.json"
```

命令可从教师课程工作目录执行。不要将课程写入插件安装目录。导出返回 JSON，directory 是新版本目录，entry 是教师可打开的入口，archive 是可拷贝的 course.zip。需要依赖时先检查 DSH 是否已安装本包依赖，并在包根目录运行 npm install --omit=dev。

prepare-3d 生成本地 Three.js 经典脚本与许可，再将其加入演示 resources。serve 为指定课程目录提供本地只读 HTTP 预览，适用于模型、贴图或模块加载，Ctrl+C 停止。具体三维与丰富表现方式见 rich-visuals.md。

restore 将内嵌 HTML 和 base64 资源恢复为独立文件，并让新的 course.json 用 htmlFile/file 引用它们，便于继续编辑。目标需要是新的目录。verify 按明确的浏览器操作与断言生成报告，详见 runtime-verification.md。生成任务使用 demo-generation.md，局部修订使用 demo-revision.md。

## 数据契约

Schema 在包根目录 schemas/course.schema.json。独立 HTML 课程样例为 examples/tcp-handshake.json，SHA-256 兼容样例为 examples/file-integrity.json。课程字段如下。

| 字段 | 用途 |
| --- | --- |
| schemaVersion | 固定为数字 1 |
| id | 小写字母、数字和连字符组成的稳定课程 ID |
| title / audience / prerequisites | 课程名称、面向学生及已有基础 |
| durationMinutes | 正整数总课时，等于所有 slides.minutes 的和 |
| objectives | 1–4 条学习目标，每条至多 90 字符 |
| slides | 1–60 个教学环节，按讲授顺序排列 |
| demos | 课堂演示数组，可为空 |

每页需有 id、title、kind、minutes、bullets、notes。kind 可为 intro/content/demo/quiz/summary。title 至多 50 字符；正文 bullets 为 1–4 条，每条至多 90 字符，长解释放入 notes。标题、学生描述、目标和正文各条内容保存为单行字符串，由导出器自动排版换行。notes 必填，随堂题的参考答案写在这里。kind 为 demo 时必须有 demoId，并指向 demos 中真实存在的 id。每个演示必须至少被一页引用。

所有演示需有 id、type、title、steps、expectedResult 和 explanation。steps 描述实际操作，expectedResult 写出操作后应观察到的结果，explanation 解释原理。

课件可用可选 visual 字段表达概念、对照、流程、时序、推导或代码，格式和选择依据见 [结构化课件设计](course-design.md)。原有课程不需要增加该字段；新增图解先确保短句与可读容量，讲稿承担详细解释，PPTX保留原生可编辑图形和文字。

### 独立 HTML 演示

type 写为 html，另外提供 htmlFile 或 html 二选一。推荐先把完整的 HTML/CSS/JavaScript 写入课程目录中的独立文件，再在课程 JSON 引用它，便于编辑与浏览器验证。

```json
{
  "id": "tcp-handshake",
  "type": "html",
  "title": "TCP 三次握手",
  "htmlFile": "demos/tcp-handshake.html",
  "steps": ["逐步发送报文", "选择第三次 ACK 丢失，观察重传", "修改初始序号并复位"],
  "expectedResult": "正常完成握手；ACK 丢失后服务端重传 SYN/ACK，客户端再次回复 ACK。",
  "explanation": "SYN 占用一个序号，纯 ACK 占用零个序号，收到确认后更新相应端点状态。"
}
```

htmlFile 相对课程 JSON 所在目录解析，也可使用绝对路径。导出命令读取文件，将内容保存进交付的 course.json，因此交付课程可在原文件移走后再次生成。程序接口 exportCourse 直接接收课程对象时需提供内联 html，或先用 loadCourse 读取带 htmlFile 的课程。

页面必须包含真实的 html 开始和结束标签。导出器原样保存 HTML。自包含页面输出为 demos/<id>.html。内容与样式由本次设计决定。

### 带本地资源的演示

完整 HTML 还可引用独立文件。演示记录增加 resources，path 为 HTML 中使用的目标路径，file 相对课程 JSON 所在目录解析。CSS 内的 URL 按其样式文件路径解析，因此应保留相应目录关系。

```json
"resources": [
  { "path": "style.css", "file": "demos/style.css" },
  { "path": "js/app.js", "file": "demos/js/app.js" },
  { "path": "images/state.png", "file": "demos/images/state.png" }
]
```

带资源页面输出为 demos/<id>/index.html，所列文件保留相对目录。读取时，file 被转换为 base64 并写入课程源数据，迁移后可重导出。导出器复制显式列出的资源，远程依赖由 check 记录，按课堂联网条件处理。程序接口使用内联 HTML 和 base64 资源，或先调用 loadCourse。

check 返回 JSON，包含 ok、errors、warnings。缺静态资源、经典脚本语法或 CSS 语法错误会导致非零退出状态，export 也会在写文件前检查这些项目。远程依赖、模块和 srcset 等待运行核对项目写入 warnings。静态检查仅解析代码；浏览器加载、动态 fetch/import、算法正确性及交互仍需实际验证。

### 旧版 SHA-256 演示

type 为 sha256 时需要 originalText 和 modifiedText，两者在换行统一为 LF 后应不同。演示入口保持 demo.html#<id>。新类型 html 与 sha256 可出现在同一课程。

生成文件中的数据全部来自课程 JSON。修改前保存课程源文件，导出时使用原输出根目录即可创建新版本。JSON 不包含模型地址、密钥或教师的其他私有配置。

## 最小试用

直接对包根目录 examples/file-integrity.json 调用 export 可生成一套 45 分钟示例。教师确认后，可复制到课程目录调整目标、时长、演示位置和页内容，再导出。

## 交付检查

- 退出状态为 0，新目录包含 index.html、slides.pptx、presentation.html、teaching-notes.html、teaching-notes.md、course.json、checks.json、manifest.json 和 course.zip。manifest.json 的 demos 数组列出每项的真实 entry。
- 从入口打开课件与演示，保持所有文件放在同一目录；PPTX 的演示入口使用相对文件链接，可能需要在 PowerPoint 中允许打开本地链接。
- 浏览器放映可用左右键翻页、跳转选择器、全屏和从演示页打开 Demo。教师讲稿支持浏览器直接阅读和打印，打印对话框可保存为 PDF。
- ZIP 包含 manifest.files 列出的全部文件。解压后从 index.html 使用；ZIP 本身未嵌套在压缩包中。生成过程中失败会清理临时目录，已有版本保留。
- 讲者备注含讲解、答案与关联演示步骤。课堂试用时检查投屏字号、操作节奏以及学校的模板要求。
