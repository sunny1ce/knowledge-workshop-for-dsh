// Curated teaching index, not a claim that external documents were retrieved.
import {matchCurriculum} from './curriculum.js';
export const domains = [
  {id:'mathematics',title:'数学基础',keywords:['数学分析','线性代数','矩阵','特征值','概率','贝叶斯','离散数学','复变函数','组合数学','导数','积分'],prerequisites:['函数、向量与基础逻辑'],focus:'按相应数学课程独立讲授，推导写明条件，区分定义、定理、证明与例子；数值和几何演示不能代替证明。',sources:['2024级学院培养方案：数学与自然科学基础、数学选修模块']},
  {id:'physics',title:'大学物理与实验',keywords:['大学物理','牛顿','电磁','简谐','物理实验','动量','光学'],prerequisites:['微积分与向量'],focus:'明确物理模型、单位、初始与边界条件；实验说明观测量、误差和适用范围；模拟不冒充真实测量。',sources:['2024级学院培养方案：大学物理D、物理实验']},
  {id:'programming',title:'程序设计与编译',keywords:['Python','Java','C++','编程','程序设计','编译','词法','语法','指针','多态'],prerequisites:['变量、控制流与基本数据类型'],focus:'按语言版本解释语法、类型与运行行为；以可运行小例子说明，区分编译期、运行期与未定义行为，不强加安全情境。',sources:['2024级学院培养方案：计算导论与程序设计、编程基础课程模块']},
  {id:'algorithms',title:'数据结构与算法',keywords:['数据结构','算法','二叉树','链表','排序','遍历','动态规划','复杂度'],prerequisites:['程序设计、离散数学'],focus:'讲明数据结构不变量、操作和算法步骤；复杂度说明输入规模、最好/平均/最坏情况；用边界输入验证。',sources:['2024级学院培养方案：数据结构、数据结构与算法、算法设计与分析、计算理论']},
  {id:'computer-systems',title:'计算机组成与操作系统',keywords:['计算机组成','系统结构','数字逻辑','CPU','流水线','寄存器','操作系统','页表','虚拟内存'],prerequisites:['二进制、数字逻辑与程序设计'],focus:'区分硬件机制、操作系统策略和抽象模型；讲清状态变化、时序、寻址、调度及同步假设。',sources:['2024级学院培养方案：数字逻辑与数字系统、计算机组成与系统结构、操作系统及内核']},
  {id:'computer-networks',title:'计算机网络',keywords:['计算机网络','网络层','链路层','路由','子网','以太网','ARP','拥塞','网络拓扑'],prerequisites:['二进制、分层与协议概念'],focus:'独立讲授分层、封装、寻址、路由和可靠传输；区分同层逻辑通信与数据实际经过的路径，不强行转换成网络攻防任务。',sources:['2024级学院培养方案：计算机网络','IETF RFC Editor：https://www.rfc-editor.org/']},
  {id:'databases',title:'数据库技术与应用',keywords:['数据库','事务','范式','SQL','ACID','MVCC','查询优化'],prerequisites:['数据结构、集合与关系'],focus:'区分关系模型、查询语义、事务隔离和具体实现；以小数据集演示，明确并发时序与结果。',sources:['2024级学院培养方案：数据库技术与应用']},
  {id:'ai',title:'人工智能与机器学习',keywords:['人工智能','机器学习','深度学习','神经网络','反向传播','Transformer','大语言模型'],prerequisites:['线性代数、概率统计、微积分与程序设计'],focus:'解释模型结构、目标函数、训练与推理；区分损失与评价指标，注明数据、假设、随机性和泛化限制；基础算法可独立教学。',sources:['2024级学院培养方案：人工智能引论A、AI交叉与前沿课程模块']},
  {id:'communication',title:'信息论与通信基础',keywords:['信息论','信道','香农','信息通信','移动通信网络','调制','复杂网络','社交网络分析'],prerequisites:['概率、线性代数与信号概念'],focus:'明确熵、容量、编码与通信模型的条件、单位和推导；无线通信区分信道、调制、网络与安全层次。',sources:['2024级学院培养方案：信息通信概论A、信息论与编码、信息论、移动通信网络']},
  {id:'engineering',title:'软件工程与工程管理',keywords:['软件工程','工程经济','项目管理','设计思维','需求工程','软件测试'],prerequisites:['程序设计与项目情境'],focus:'区分需求、设计、实现、测试和交付；用可追溯实例说明工程取舍、成本与计划，评价依据明确。',sources:['2024级学院培养方案：软件工程技术基础、工程经济与项目管理及AI+ICT素质课']},
  { id: 'foundations', title: '计算与网络基础', keywords: ['TCP', 'IP', '网络协议', '操作系统', '三次握手', '协议封装'], prerequisites: ['二进制与数据表示'], focus: '区分协议规范、实现行为与教学简化；状态、时序、长度由明确假设推导。', sources: ['IETF RFC Editor：https://www.rfc-editor.org/'] },
  { id: 'cryptography', title: '密码学', keywords: ['AES', 'RSA', 'SHA', '密码学', '加密', '哈希', '签名', '密钥'], prerequisites: ['离散数学、模运算与数据表示'], focus: '区分加密、哈希、MAC与数字签名；区分教学参数与生产安全参数；算法用已知向量验算，不能把扩散效果当成安全性证明。', sources: ['NIST FIPS 197：https://csrc.nist.gov/pubs/fips/197/final', 'NIST FIPS 180-4：https://csrc.nist.gov/pubs/fips/180-4/upd1/final'] },
  { id: 'network', title: '网络与通信安全', keywords: ['防火墙', 'TLS', 'VPN', 'DMZ', '网络安全', '网络分区', '零信任'], prerequisites: ['TCP/IP、路由与访问控制'], focus: '以资产、信任边界、攻击面和防护机制组织讲解；拓扑连通性不能替代安全策略验证。', sources: ['NIST SP 800-207：https://csrc.nist.gov/pubs/sp/800/207/final', 'IETF RFC Editor：https://www.rfc-editor.org/'] },
  { id: 'system', title: '系统与主机安全', keywords: ['系统安全', '内存', '缓冲区', 'Linux', '进程', '提权', '主机'], prerequisites: ['操作系统与计算机组成'], focus: '区分用户态、内核态与权限边界；实验明确操作系统、架构和隔离环境。', sources: ['MITRE CWE：https://cwe.mitre.org/'] },
  { id: 'application', title: '应用与软件安全', keywords: ['SQL', 'XSS', 'CSRF', 'Web', '软件安全', '注入', '漏洞', '代码审计'], prerequisites: ['HTTP、程序设计与数据库'], focus: '从不可信输入到敏感操作追踪数据流；给出防护与验证对照，漏洞结论注明版本和证据。', sources: ['OWASP WSTG：https://owasp.org/www-project-web-security-testing-guide/', 'MITRE CWE：https://cwe.mitre.org/'] },
  { id: 'data', title: '数据安全与隐私', keywords: ['数据安全', '隐私', '脱敏', '个人信息', '差分隐私'], prerequisites: ['数据库与数据生命周期'], focus: '区分脱敏、匿名化和访问控制；使用合成数据，不能凭视觉遮挡声称隐私安全。', sources: ['NIST Privacy Framework：https://www.nist.gov/privacy-framework'] },
  { id: 'identity', title: '身份与访问控制', keywords: ['RBAC', 'ABAC', '权限', '认证', '授权', '访问控制', '最小权限'], prerequisites: ['主体、客体与安全策略'], focus: '区分身份认证与授权；同时验证允许与拒绝路径、角色冲突和最小权限。', sources: ['NIST Digital Identity Guidelines：https://pages.nist.gov/800-63-4/'] },
  { id: 'operations', title: '安全运营与检测', keywords: ['日志', '检测', 'SIEM', 'SOC', '告警', 'ATT&CK'], prerequisites: ['网络、系统与日志基础'], focus: '说明可观察信号、检测条件、误报漏报及数据覆盖；不把单一告警直接等同于入侵结论。', sources: ['MITRE ATT&CK：https://attack.mitre.org/'] },
  { id: 'response', title: '应急响应与取证', keywords: ['应急', '取证', '溯源', '事件响应', '证据'], prerequisites: ['日志分析与系统基础'], focus: '区分事实、推断和待确认项；说明证据来源、时间线及完整性，隔离措施考虑业务影响。', sources: ['NIST Incident Response：https://csrc.nist.gov/projects/incident-response'] },
  { id: 'governance', title: '治理、风险与合规', keywords: ['合规', '风险', '治理', '等保', '法规', '法律'], prerequisites: ['资产、威胁、脆弱性与控制措施'], focus: '区分技术建议与合规结论；法规、标准的适用地区、版本和生效时间需要核实。', sources: ['国家法律法规数据库：https://flk.npc.gov.cn/', 'NIST CSF：https://www.nist.gov/cyberframework'] }
].map(domain => ({ ...domain, kind: '教学索引与来源线索', reviewedAt: '2026-12-04' }));

export function selectKnowledge(text) {
  const query = text.toLowerCase();
  const matched=matchCurriculum(text);
  const basic=matched.directions.filter(id=>['mathematics','physics','programming','algorithms','computer-systems','computer-networks','databases','ai','communication','engineering'].includes(id));
  const pureFoundation=basic.length&&!/(?:安全|漏洞|注入|攻击|防护|密码|隐私|\b(?:AES|RSA|TLS|XSS|CSRF|SQLi|security|cryptography|injection)\b)/i.test(text);
  return domains.filter(domain=>!pureFoundation||basic.includes(domain.id)).map(domain => ({ domain, score: domain.keywords.filter(word => query.includes(word.toLowerCase())).length+(matched.directions.includes(domain.id)?2:0) }))
    .filter(item => item.score).sort((a, b) => b.score - a.score).slice(0, 2).map(item => item.domain);
}
