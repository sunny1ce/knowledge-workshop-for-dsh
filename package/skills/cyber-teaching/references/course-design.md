# 结构化课件设计

每页保留原有 id、title、kind、minutes、bullets、notes。课件用少量要点传达核心结论，详细解释、推导条件、提问答案和演示操作放入讲稿。只有能帮助理解时添加 visual；无需每页有图，也不需要集齐所有图解类型。整课颜色、间距和术语一致，结构根据内容变化。

## 逐页讲授脚本

新课件或明确要求完善讲稿时，可增加teaching，保留notes作为备课补充。teaching.script为1–6000字符的中文口述正文，用自然段展开解释、例子、条件与观察；不能照抄投屏要点或仅写“介绍、引导、总结”等待办。结合页面minutes安排讲授与互动，不用字数冒充实际授课时长。

teaching.checks为1–3组{question,answer}，每个问题均配可判断的参考答案及依据；quiz页应包含。teaching.misconceptions为1–2组{mistake,correction}，只解释真实易错点。teaching.transition为自然过渡，末页可省略；没有内容的可选字段应省略，不填空数组。讲授文字是纯文本，Markdown标记不会自动渲染。

网页教师讲稿、Markdown与PPTX备注使用同一顺序；学生投屏不展示教师脚本和答案。Demo继续沿demoId读取真实steps/expectedResult/explanation，不编造按钮与现象。修改某处文字或布局时保留其他讲稿；只在教师要求或知识变动确实影响口述时同步相应内容，不额外调用模型润色。手写格式示例见examples/teaching-course.json。

## 图解类型与格式

```json
"visual": {
  "type": "comparison",
  "items": [
    {"label": "同一子网", "detail": "解析目标主机地址，直接交付"},
    {"label": "不同子网", "detail": "解析网关地址，由路由器转发"}
  ]
}
```

- concept：2–4个概念及关系，items每项为label和detail。
- comparison：固定两项，使用同一比较维度，避免两侧讨论不同问题。
- process：2–4个顺序步骤，连接线表达真实过程关系。
- sequence：2–4条消息，每项label、detail、from、to；参与者合计2–4个，from与to不同。短名称、短消息和短说明，长解释写进讲稿。
- derivation：1–4步推导；label写公式或中间状态，detail写依据。是可编辑公式文本，可使用正确Unicode符号，不支持直接渲染任意LaTeX；不得把原始LaTeX声称为排版公式。
- code：用code字符串和可选单行language，不使用items。最多12行，每行80字符，仍需满足实际可读容量，建议6–8行，完整实现放到Demo。静态显示，不执行代码。
- graph：用于拓扑、节点关系和依赖。nodes为2–6项{id,label}，edges为1–8项{from,to,label?,directed?}，from/to引用节点id；directed默认true，只表达连接时可false。不使用items、code或language；不允许悬空节点、自环或同一对节点的重复连接。节点名字、边说明保持短句，无法清晰放置时拆页。拓扑不等于消息时序或实际策略验证。参考 examples/graph-course.json。
- matrix：rows和columns为2–4个不重复的行/列标签，cells按显示行保存二维字符串数组，尺寸严格对应；可选highlights为{row,column}数组，从0计数，不能越界或重复。每个元素最多16字符，行列名最多12字符，仍受版式容量限制。不混用items/nodes/edges/code。强调是静态重点标记，不自动计算、转置或补齐数据。AES按列填入字节但数组按显示行存储，需手算或已知案例验证；参考 examples/matrix-course.json。

通用label最多40字符、detail最多100字符，但不代表每种布局都能容纳上限。导出器还检查最小14pt下的实际预估容量；不够就精简或拆页。bullets原规则仍为1–4条，图解页建议1–2条短结论。不要把讲稿全文复制到图框或要点中。

整课使用统一视觉规范。标题承载结论，关系图、流程和对照承担解释，不以装饰和随机颜色替代内容。网络/算法/数学/编程等课程按本学科的机制设计，基础课不强制附会安全用途。三维和交互保留在独立Demo，PPTX提供可编辑关键状态图，不宣称具有网页运行能力。

浏览器与PPTX共用图解数据，讲稿同步包含图解信息。可编辑文字保留源字段绑定，教师改字不应触发整个页面或整课重设计。局部修改只重做相关内容，保留页面ID、Demo关联与历史版本。容量检查和版式检查不代表公式、算法、教学效果已经通过核验。

完整实例：插件根目录 examples/visual-course.json。宿主会执行静态检查和导出，不重复自行导出、启动服务或执行整套浏览器验收。已有未改内容的证据可以复用。

## 模块化实验与动态网页课件

动态课件的大纲逐页列模块、槽位、操作和观察结果。说明跨页状态和复位边界。网页承载交互，PPTX 用静态图与相对链接。保留已有 templateRef。局部改字仅修改目标字段。
