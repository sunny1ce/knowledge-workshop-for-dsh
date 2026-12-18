# 可重复的浏览器操作验证

对已导出的课程目录执行验证计划。计划是独立 JSON 文件，格式见包根目录 schemas/verification.schema.json。可参照 examples/verification/tcp.json。

```powershell
node "PACKAGE_ROOT/bin/workshop.mjs" verify "EXPORT_DIRECTORY" --plan "COURSE/verification.json" --report "COURSE/reports/latest.json"
```

工具用本地回环 HTTP 预览启动交付副本，使用本机 Edge、Chrome 或 Playwright Chromium。每个用例使用新的浏览器上下文。运行完自动关闭浏览器和预览。没有可用浏览器时先安装 Edge/Chrome，或执行 npx playwright install chromium。API凭据由DSH模型设置管理，浏览器验收无需模型调用。

## 用例形状

```json
{
  "version": 1,
  "offline": true,
  "timeoutMs": 5000,
  "viewport": { "width": 1366, "height": 900 },
  "tests": [{
    "name": "正常握手最终建立连接",
    "demoId": "tcp-handshake",
    "steps": [
      { "action": "click", "target": { "role": "button", "name": "下一步" } },
      { "action": "expectText", "target": { "selector": "#server-state" }, "equals": "SYN-RECEIVED" },
      { "action": "fill", "target": { "selector": "#progress" }, "value": "3" },
      { "action": "expectText", "target": { "selector": "#server-state" }, "equals": "ESTABLISHED" }
    ]
  }]
}
```

tests 的入口用 demoId 对应 manifest 中的演示，也可使用 entry 指向课程目录内的 HTML，例如 presentation.html。两者二选一。每个用例必须包含断言。offline 默认为 true，会阻止本地预览之外的 HTTP请求与WebSocket连接并将其计为失败。需要联网的教学功能可明确设置为 false，并核对报告中的外部请求。

browser 可选 msedge、chrome 或 chromium，缺省时尝试本机可用浏览器。timeoutMs 为单个操作/断言及页面导航的等待上限，范围100–30000毫秒。viewport 可用于窄屏检查。

## 操作和断言

target 用 CSS selector 或 role 与 name。角色名称采用浏览器的无障碍角色，例如 button、textbox、combobox、heading，name 精确匹配控件的可访问名称。定位器应唯一，expectCount 用于明确检查多个元素。

| action | 其他字段 | 行为 |
| --- | --- | --- |
| click | target | 点击 |
| fill | target、value | 填写文本或范围控件 |
| select | target、value | 选择下拉框选项值 |
| check | target、equals（布尔） | 设置复选框 |
| press | target、key | 在目标上按键，如 ArrowRight |
| expectText | target、equals 或 contains | 检查去首尾空白的文本 |
| expectValue | target、equals | 检查输入值 |
| expectVisible | target、equals（布尔） | 检查可见性 |
| expectEnabled | target、equals（布尔） | 检查启用状态 |
| expectChecked | target、equals（布尔） | 检查选中状态 |
| expectCount | target、equals（整数） | 检查匹配数量 |
| expectAttribute | target、attribute、equals 或 contains | 检查属性 |
| expectStyle | target、property、equals 或 contains | 检查计算样式，如 transform 包含 matrix3d |
| expectUrl | equals 或 contains | 检查当前路径、查询和片段，不含临时主机地址 |
| expectCanvas | target、kind（2d/webgl2） | 检查对应上下文可用且画布有尺寸 |

断言会在超时范围内重试。某一步失败后停止当前用例，继续其他独立用例。报告记录步骤结果、实际值、页面异常、失败响应、失败请求和被阻止的联网。结束前还会等待100毫秒收集即时异步错误。晚于断言及该等待窗口的行为须由额外断言覆盖。

Canvas上下文可用只能说明环境能力。几何是否绘制、结果是否正确仍应从页面输出、状态或独立算法测试获取证据。验证计划执行显式断言，人工检查还应覆盖视觉遮挡、操作节奏和课堂可读性。

报告 ok=false 时CLI退出码为1。格式或启动错误也返回非零。报告路径不可覆盖 manifest 列出的课程文件、课程ZIP或验证计划。可将报告写到源工程的 reports 目录后随材料提供。

## 模块化实验与动态网页课件

模块验收使用 entry 为 presentation.html#slide-2 等真实页码。沙箱内控件的 target 可写 {"moduleId":"binary","selector":"input"}，原生测验与宿主提示使用页面选择器。每个实验覆盖正常、反例、参数变化、复位及跨页延续。根据 knownAnswers 独立验算，页面显示和自报成功不足以证明算法正确。
