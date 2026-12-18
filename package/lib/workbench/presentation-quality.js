/** Only material tasks need schema/layout instructions; reuse the same model turn. */
export function presentationQuality({task,selection}={}){
 if(!task||task.readOnly)return'';
 if(task.id==='revise'&&selection)return [
  '局部课件修改：只处理选区与本次要求；保留其他页面、原有visual结构、逐页讲稿与教师已确认的配色、数据和内容，不因为新增视觉能力重做整课。',
  '教师改标题或文字时保留图解类型与其他字段；修改图中标签、关系说明或矩阵元素使用source.field指向的visual字段，保留节点id、连接端点和矩阵行列位置。只有教师要求改表达方式、图解或布局时才调整对应visual；容量不足先精简或拆分相关页，详细解释保留在讲稿。'
 ].join('\n');
 return [
  '课件视觉编排：在同一次材料任务内，根据课程、学生难点和每页任务选择表达形式，不额外发起设计或润色模型调用。先确定每页核心结论，再选择概念关系、对照、过程、消息时序、逐步推导、代码讲解或简洁要点页。',
  '整课保持一致的字体层级、留白和颜色语义，页面结构随知识点变化；不要求每页都有图，不堆装饰，不用长段正文充当图解，不为凑类型加入无关内容。信息密集时拆页，内容先后与课时同步；保留已有优秀页面和教师选定风格。',
  '教师指定课件视觉风格时，在course.json的appearance.theme使用academic（学术简洁）、bright（明亮投屏）或dark（深色实验）。只控制配色与层级，不用同一布局替代所有图解；独立Demo保留主题结构。未要求改风格时保留已有appearance和browserCss，显式CSS优先，不为切换风格额外调用模型。',
  'slides[].visual是可选的结构化图解；保留title、kind、minutes、bullets、notes等原字段。visual.type可为concept、comparison、process、sequence、derivation、code、graph、matrix。普通图解适合2–4个短项，bullets优先只保留1–2条核心结论，详细口述、提问、误区与例子写进notes。先读schema的对应字段约束，不编造schema不支持的图片、动画、富文本或版式字段。',
  'graph用于网络拓扑、节点关系与依赖结构：visual.nodes=[{id,label}]，2–6个节点；visual.edges=[{from,to,label?,directed?}]，1–8条边，from/to引用节点id。directed默认true，仅连接关系时可false；不制造额外连线，不把拓扑当作消息时序，不使用孤立节点、重复边或自环。节点名与关系说明保持短句，关系过密拆页；小屏仍需保留全部节点与连接含义。',
  'matrix用于矩阵、状态排布和小型二维数据：visual.rows与columns分别为2–4个不重复的短标签，cells为按行保存的二维字符串数组，形状必须与标签一致；highlights可用[{row,column}]标出重点，索引从0开始且不得越界或重复。不使用items。不得转置或补填不存在的值；说明数学条件、行列含义、单位及数值来源。AES状态按列填字节但cells按显示行组织，不能混淆；静态矩阵与高亮不代表执行运算，需要互动时关联Demo。',
  'concept/comparison/process/derivation用visual.items:[{label,detail}]；comparison固定两项；process是有先后或因果的真实步骤；concept的连线只表示本次内容关系，不能用几张同型文字框代替需要拓扑或矩阵的复杂模型，复杂交互放入Demo。',
  'sequence每项还需from、to，2–4个参与者，收发双方不同，label与detail保持短句，顺序和方向与机制一致。derivation用label写可读的公式或计算步骤，detail写依据与条件；目前是可编辑公式文本，不支持把任意LaTeX字符串直接当公式渲染。',
  'code用visual.code与可选language，不混入items；最多12行、每行80字符，优先6–8行并标明语言或伪代码，完整程序放入Demo。代码是静态展示，不会在课件执行。图解文字有字号与版式容量检查，超过可读容量要精简或拆页，不能靠不断缩小字体解决。',
  '网页与PPTX从同一图解数据绘制，PPTX保留可编辑图形与文字；交互、3D旋转和动画属于浏览器Demo，不声称导出PPTX包含这些运行能力。课件提供关键状态、解释与对应Demo入口，讲稿使用实际控件名称，内容保持一致。',
  '学科适配：网络用分层、路径与时序；数据结构用节点、状态与操作；数学用条件、推导与几何解释；编程用代码与执行状态；物理说明模型、量纲和观测；安全专业课再按需要用威胁与防护对照。所有基础课独立讲授，不强套攻击案例。',
  '交付自检：核对图解的概念/方向/单位/数据、文字密度、术语、页面节奏、投屏可读性及与讲稿和Demo的一致性。静态导出不等于浏览器版式或教学正确性已验收；仅报告实际检查结果。需要格式实例时按需参考skills/cyber-teaching/references/course-design.md与examples/visual-course.json，不反复通读全部技能。'
 ].join('\n');
}
