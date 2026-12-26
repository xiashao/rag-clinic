/**
 * RAG Clinic Cases, Free Workshop Templates & Agentic Trace Scenarios
 * Grounded in real-world enterprise RAG/Agent production failures (inspired by WeKnora & ai-coworker workflows).
 */
(function (global) {
  'use strict';

  const CASES = [
    {
      id: 'case-01',
      number: '01',
      title: '报销翻车案',
      subtitle: '固定字数硬切，把“夜间打车豁免条款”和表格生生腰斩',
      tag: '切块失真',
      difficulty: '入门',
      zhihuHook: '知乎热问：“为什么我把公司报销制度 PDF 塞进知识库，AI 却让员工自掏腰包？”',
      userQuery: '一线城市出差，晚上 23 点以后加班打车花 180 元可以全额报销吗？需要谁审批？',
      badParams: {
        strategy: 'fixed',
        chunkSize: 120,
        overlap: 0,
        hybridAlpha: 0.25,
        useRerank: false,
        topK: 2,
        minScore: 0.1,
        useQueryRewrite: false,
        useAgentic: false,
        refusalGate: false
      },
      hint: '观察切片体检红框！固定 120 字把 Markdown 表格和紧跟在后面的「例外条款」切成了两半。试着切换为「Markdown 结构切分」或「语义段落切分」，并调大 Chunk Size 至 260–340。',
      principleCard: {
        headline: '切块不是机械数字符，而是保护“语义最小闭环”',
        body: '企业制度中最值钱的信息往往藏在表格行尾和紧随其后的“但是/例外条款”里。固定字数零重叠切分必然造成表头丢失与条件断裂；生产级 RAG 必须优先做 Markdown 标题/表格结构感知切分，并保留适当 Overlap。',
        takeaway: '记住口诀：表格不腰斩，标题不孤立，例外条款紧跟主体。'
      },
      requireIntactHealth: true,
      requiredFacts: [
        {
          label: '一线城市日常交通限额 120 元/天',
          patterns: ['一线城市', '120'],
          mustBeInSameChunk: true,
          groundedSentence: '常规情况下，一线城市市内交通报销标准为 120 元/天。',
          faultySentence: '【错误回答】根据制度，一线城市交通费上限为 120 元/天，您的 180 元打车费超出标准，超额部分需个人承担。',
          missReason: 'Markdown 表格被固定切块截断，未能完整召回城市等级与对应限额。'
        },
        {
          label: '22:00 后加班打车豁免上限（实报实销）+ 部门总监审批',
          patterns: ['22:00', '实报实销', '部门总监'],
          mustBeInSameChunk: true,
          groundedSentence: '但根据例外条款：22:00 后因公加班/深夜抵离打车不受日常限额约束，可实报实销（180 元可全额报销），仅需保留行程单并在 OA 经部门总监审批。',
          faultySentence: '【遗漏例外条款】系统未找到深夜打车豁免说明，按普通超标直接驳回了员工报销。',
          missReason: '“22:00 后实报实销”与“部门总监审批”被硬切在孤立碎片中，未进入 Top-2 上下文。'
        }
      ],
      docs: [
        {
          id: 'doc-expense',
          title: '2026年员工差旅与交通报销制度（现行版）',
          status: 'active',
          year: 2026,
          text: `# 2026年员工差旅与交通报销制度（现行版）

## 一、适用范围与总则
本制度适用于公司全体正式员工及实习生因公出差、外勤拜访及夜间加班产生的交通与差旅费用核销。所有费用须在行程结束后 15 个工作日内通过 OA 提单，并附具公司标准增值税电子普通发票。

## 二、市内交通费日常限额标准
员工出差期间优先选择公共交通工具，确需打车时按城市等级执行以下日常限额（单位：人民币/天）：

| 城市等级 | 代表城市 | 市内交通日限额 | 住宿日限额 |
| --- | --- | --- | --- |
| 一线城市 | 北京、上海、广州、深圳 | 120 元/天 | 650 元/晚 |
| 新一线城市 | 杭州、成都、南京、武汉 | 90 元/天 | 480 元/晚 |
| 其他城市 | 除上述外其余地级市 | 70 元/天 | 360 元/晚 |

### 2.1 夜间加班与深夜抵离例外条款（重要）
凡在晚间 22:00 至次日 06:00 期间因公加班返程，或搭乘红眼航班/深夜高铁抵离机场车站所产生的网约车/出租车费用，**豁免上述日常限额限制，按实际金额实报实销**。员工须在 OA 报销单附上完整行程单截图，金额超过 150 元时须由**部门总监审批**通过后方可由财务打款。

## 三、餐饮补贴与发票规范
出差餐饮实行定额包干补贴，一线城市 100 元/天，其他城市 80 元/天，无需单独提供餐饮发票，按出差审批单实际天数自动发放。发票抬头须完整填写公司全称与税号，抬头有误将退单重开。`
        }
      ]
    },
    {
      id: 'case-02',
      number: '02',
      title: '黑话失踪案',
      subtitle: '纯向量检索不认识精确型号“WK-409”，错把相似运维文档塞给模型',
      tag: '词法漏召回',
      difficulty: '进阶',
      zhihuHook: '知乎热问：“明明文档里白纸黑字写着报错码 WK-409 的解法，为什么向量数据库死活搜不到？”',
      userQuery: '生产集群触发 WK-409 告警怎么应急止血？是否允许直接重启主节点？',
      badParams: {
        strategy: 'markdown',
        chunkSize: 280,
        overlap: 30,
        hybridAlpha: 0.0,
        useRerank: false,
        topK: 2,
        minScore: 0.1,
        useQueryRewrite: false,
        useAgentic: false,
        refusalGate: false
      },
      hint: '看看召回列表！在纯向量模式（BM25 权重 = 0%）下，嵌入模型只看懂了“集群/告警/重启”等泛语义，却分不清 WK-409 和通用重启指南。把「BM25 关键词权重」调到 0.45–0.70（启用 Hybrid RRF 混合检索）立刻破案！',
      principleCard: {
        headline: '向量擅长“懂意思”，BM25 擅长“认死理”，缺一不可',
        body: 'Dense Embedding 对未在预训练中高频出现的专有型号、故障码（WK-409）、人名、单号天然“脸盲”。工业级知识库（如 WeKnora / Elasticsearch Hybrid）标配 BM25 + 向量双路召回，并用 RRF（倒数排名融合）兼顾语义泛化与字面精准命中。',
        takeaway: '遇到型号、报错码、专有名词黑话，永远不要只靠纯向量检索。'
      },
      requiredFacts: [
        {
          label: 'WK-409 严禁直接重启主节点',
          patterns: ['WK-409', '严禁直接重启主节点'],
          mustBeInSameChunk: true,
          groundedSentence: '针对 WK-409（WAL 日志索引锁死）告警，严禁直接重启主节点，否则会导致未落盘分片元数据损坏。',
          faultySentence: '【危险错误】系统召回了通用运维手册，建议直接执行主节点滚动重启以快速恢复服务！',
          missReason: '纯向量检索被“应急止血/重启主节点”等通用词带偏，未能精确命中含 WK-409 的关键切片。'
        },
        {
          label: '正确止血命令：先切只读模式，再执行 wkctl --drain-wal',
          patterns: ['只读模式', 'wkctl --drain-wal'],
          mustBeInSameChunk: true,
          groundedSentence: '正确止血步骤为：先将集群切至只读模式（read-only），再运行 `wkctl --drain-wal --force-flush` 释放锁队列，待积压归零后恢复写入。',
          faultySentence: '【缺失止血命令】未能给出 `wkctl --drain-wal` 专用排空指令。',
          missReason: 'BM25 词法通道关闭，精确命令与告警代号召回排名过低。'
        }
      ],
      docs: [
        {
          id: 'doc-ops',
          title: 'WeKnora 集群运维应急手册 v4.2',
          status: 'active',
          year: 2026,
          text: `# WeKnora 集群运维应急手册 v4.2

## 一、通用集群告警与节点重启应急指南
当生产集群出现常规告警、响应延迟飙升或内存泄漏时，值班工程师应第一时间评估应急止血方案。大多数无状态查询节点异常允许直接重启节点或触发主节点滚动重启以快速止血恢复 SLA 指标。

## 二、内存与连接池突发告警处理（通用流程）
若监控面板显示数据库连接池耗尽、查询队列堆积或 API 网关连续返回超时告警，建议立即执行限流降级脚本，优先保障核心租户写入，并在业务低峰期按顺序重启异常主节点与只读副本。

## 三、高频故障码速查：WK-408 索引分片漂移
现象：检索延迟偶发抖动，日志提示 shard rebalance timeout。止血方案：检查磁盘 IO 负载，允许在不中断写入的情况下平滑重启从节点，无需切换只读。

## 四、高危故障码：WK-409（WAL 日志索引锁死）
特征：向量与倒排双写通道死锁，触发 \`WK-409\` 告警。**严禁直接重启主节点**（强行重启会导致未落盘 WAL 分片元数据永久损坏）。正确止血流程：第一步立即将受影响分片切换为**只读模式**；第二步在管控机执行命令 \`wkctl --drain-wal --force-flush\` 排空死锁队列；第三步确认 pending=0 后恢复读写。

## 五、高危故障码：WK-412 向量缓存击穿
现象：热点查询 QPS 激增导致缓存雪崩。止血方案：开启本地二级 LRU 缓存并临时调低并发重排线程数，无需重启主节点。`
        }
      ]
    },
    {
      id: 'case-03',
      number: '03',
      title: '旧规夺舍案',
      subtitle: 'Top-K 塞太满把“2023已废止制度”混进上下文，模型被噪声带偏',
      tag: '精排去噪',
      difficulty: '进阶',
      zhihuHook: '知乎热问：“Top-K 调成 8 不是信息更全吗？为什么反而开始拿三年前作废的条款答复员工？”',
      userQuery: '工龄满 5 年的员工每年有多少天年假？没休完的年假年底可以折现吗？',
      badParams: {
        strategy: 'markdown',
        chunkSize: 280,
        overlap: 20,
        hybridAlpha: 0.45,
        useRerank: false,
        topK: 5,
        minScore: 0.1,
        useQueryRewrite: false,
        useAgentic: false,
        refusalGate: false
      },
      hint: '注意看召回结果里混进了带「已废止」标签的 2023 旧制度切片！因为 Top-K=5 太宽且未开启 Rerank，旧规被一起塞进了上下文。请开启「Rerank 精排」并把 Top-K 收窄到 2！',
      principleCard: {
        headline: 'Top-K 不是越大越好：噪声与旧版本是幻觉的温床',
        body: '真实企业知识库里堆满了历年修订稿、会议纪要和废止通知。粗排（BM25/向量）只看字面和语义相似，根本分不清“2023已废止”和“2026现行”。必须通过 Top-K 严格预算 + Rerank 精排/元数据时间加权，把冲突旧规挡在 Prompt 门外。',
        takeaway: '粗排看“像不像”，精排（Rerank）才决定“配不配进上下文”。'
      },
      forbidDeprecated: true,
      maxNoiseTopK: 3,
      deprecatedPollutionSentence: '【旧规污染冲突】上下文中同时出现了“2023旧规：满5年享10天年假且支持300%折现”，导致模型前后矛盾并给出已废止的折现承诺！',
      requiredFacts: [
        {
          label: '2026 现行标准：工龄满 5 年享 12 天带薪年假',
          patterns: ['2026现行', '满5年', '12 天'],
          mustBeInSameChunk: true,
          groundedSentence: '依据《2026现行版员工休假管理办法》，工龄满5年的正式员工每年享有 12 天带薪年假。',
          faultySentence: '【答错天数】受旧规或信息缺失干扰，未准确引用 2026 现行 12 天标准。',
          missReason: '现行有效条款未排在纯净的 Top-K 核心位。'
        },
        {
          label: '年底未休年假不可折现，最多结转 5 天至次年 Q1',
          patterns: ['取消年底折现', '最多结转5天'],
          mustBeInSameChunk: true,
          groundedSentence: '自 2026 年起公司已取消年底折现机制，未休完的年假最多结转 5 天至次年第一季度使用，逾期清零。',
          faultySentence: '【答错折现规则】误引用旧规称年底未休年假可按日薪折现发放。',
          missReason: '已废止旧规干扰了现行结转条款的置信度。'
        }
      ],
      docs: [
        {
          id: 'doc-hr-2023',
          title: '2023旧规：员工年假与折现说明（已废止）',
          status: 'deprecated',
          year: 2023,
          text: `# 2023旧规：员工年假与折现说明（已废止）

## 一、2023年年假天数与年底折现规定（已失效）
【注意：本文件已废止】根据 2023 年历史制度，工龄满5年的员工每年享有 10 天年假。当年未休完的年假可在年底统一申请折现，按日工资 200% 折现发放，不可跨年结转。

## 二、2023年年假审批说明（已失效）
员工申请年假或年假折现需提前 7 天发送邮件至 HRBP 备案，年底折现金额随次年 1 月工资一并发放。`
        },
        {
          id: 'doc-hr-2026',
          title: '2026现行版员工休假管理办法',
          status: 'active',
          year: 2026,
          text: `# 2026现行版员工休假管理办法（正式生效）

## 一、现行年假天数与结转规则
【2026现行有效版本】为鼓励员工充分休整，公司修订年假政策如下：工龄满1年不满5年享有7天年假；**工龄满5年不满10年享有 12 天带薪年假**；满10年享有15天。自 2026 年 1 月起**正式取消年底折现**，未休年假**最多结转5天**至次年 Q1 使用，超期自动清零。

## 二、病假与婚育假说明
员工因病休假须提供二级以上公立医院诊断证明，年度累计 5 天内全薪发放。婚假、产假及陪产假严格依照工作地最新法定天数执行。`
        },
        {
          id: 'doc-hr-faq',
          title: '2023年底年假清零提醒邮件存档（已废止）',
          status: 'deprecated',
          year: 2023,
          text: `# 2023年底年假清零提醒邮件存档（已废止）

## 历史提醒：关于 2023 年年假折现截止日期
【历史存档已失效】各位同学，2023 年工龄满5年员工的 10 天年假如有剩余，请于 12 月 20 日前在系统勾选“年底折现”，逾期未选将默认放弃折现资格。`
        }
      ]
    },
    {
      id: 'case-04',
      number: '04',
      title: '口语追问案',
      subtitle: '上下文指代不明 + 跨文档双条件追问，单步 Naive RAG 直接抓瞎',
      tag: 'Agentic RAG',
      difficulty: '硬核',
      zhihuHook: '知乎热问：“为什么多轮对话里用户只问了一句‘那海外版呢，合规和收费怎么算？’，RAG 就彻底失忆了？”',
      conversationContext: '前文正在讨论：AI 知识库产品 WeKnora 私有化企业版部署',
      userQuery: '那它如果部署到海外给欧洲客户用，数据合规怎么满足？授权费怎么算？',
      rewriteHint: 'WeKnora 私有化企业版部署到海外给欧洲客户用，海外欧洲 GDPR 数据合规怎么满足？费用怎么算？',
      agentSubQueries: [
        'WeKnora 海外部署 欧洲 GDPR 数据驻留合规要求',
        'WeKnora 私有化企业版 商业授权费 定价 计费方式'
      ],
      badParams: {
        strategy: 'markdown',
        chunkSize: 280,
        overlap: 20,
        hybridAlpha: 0.45,
        useRerank: true,
        topK: 2,
        minScore: 0.15,
        useQueryRewrite: false,
        useAgentic: false,
        refusalGate: false
      },
      hint: '用户说了“它”（指代不明），并且一句话同时问了「欧洲合规」和「授权费」两个分布在不同章节的问题！单次 Top-2 检索顾此失彼。同时开启「Query 改写」+「Agentic 多步自检检索」，看 Agent 如何拆分子查询二次补捞！',
      principleCard: {
        headline: '从 Naive RAG 到 Agentic RAG：让检索学会“听懂潜台词并自己补课”',
        body: '真实用户从不按搜索引擎语法提问：他们用“它/这个方案”指代前文，还把两个毫无字面交集的子问题塞进同一句话。单轮固定 Top-K 必然漏掉第二跳证据；Agentic RAG 通过「指代改写 → 首轮检索 → 证据缺口评估 → 子查询补检」彻底打通多跳问答。',
        takeaway: '单步检索解决“查一条”，Agentic 循环解决“查不全”。'
      },
      requiredFacts: [
        {
          label: '欧洲 GDPR 合规：须启用法兰克福区域节点并开启零日志落盘',
          patterns: ['法兰克福', 'GDPR', '零日志落盘'],
          mustBeInSameChunk: true,
          groundedSentence: '海外欧洲合规方面：WeKnora 支持部署于法兰克福独立区域节点以满足 GDPR 数据驻留要求，并须开启加密隧道与「零日志落盘」审计开关。',
          faultySentence: '【漏掉合规细则】系统无法解析“它”指代的产品，未能检索到法兰克福节点与 GDPR 零日志要求。',
          missReason: '原问缺失主语且未触发多跳分解，合规证据未完整召回。'
        },
        {
          label: '商业授权费：按私有化集群节点数计费，每节点 4.8 万元/年（含海外技术支持）',
          patterns: ['4.8万元/年', '节点'],
          mustBeInSameChunk: true,
          groundedSentence: '商业授权费方面：私有化企业版按集群节点数订阅，标准报价为 4.8万元/年/节点，包含 7×24 海外多时区技术支持与安全补丁。',
          faultySentence: '【漏掉报价条款】Top-2 预算已被单一方面占满，未能同步查到企业版年度节点授权费用。',
          missReason: '复合双问题单轮召回顾此失彼，需要 Agentic 证据自检触发二次补检索。'
        }
      ],
      docs: [
        {
          id: 'doc-litechat-overseas',
          title: 'LiteChat 消费级客服助手（海外公有云版）',
          status: 'active',
          year: 2026,
          text: `# LiteChat 消费级客服助手（海外公有云版）

## 一、海外数据合规与欧美客户支持
LiteChat 公有云 SaaS 默认托管于新加坡与北美节点，面向欧洲中小型电商客户开放标准隐私协议，月度订阅费为 29 美元/席位，不支持私有化本地部署。

## 二、海外标准计费与授权费说明
针对海外客户使用公有云版本，授权费按月活对话量阶梯计费，超出免费额度后按 0.02 美元/次结算，无需采购独立集群节点。`
        },
        {
          id: 'doc-domestic-compliance',
          title: '全系产品国内等保与合规指引',
          status: 'active',
          year: 2026,
          text: `# 全系产品国内等保与合规指引

## 一、国内客户数据合规与授权说明
面向中国大陆政企客户部署的私有化系统均通过等保三级认证，数据存储在客户自建机房，基础运维授权按年度维保合同另行评估。`
        },
        {
          id: 'doc-product-arch',
          title: 'WeKnora 社区版与私有化架构说明',
          status: 'active',
          year: 2026,
          text: `# WeKnora 社区版与私有化架构说明

## 一、社区版免费说明
WeKnora 社区开源版遵循 MIT 协议，支持个人与小团队免费在本地 Docker 一键启动，涵盖基础文档解析与混合检索能力，不包含多租户审计与专属 SLA 保障。

## 二、WeKnora 欧洲节点与 GDPR 驻留架构
针对出海企业及欧洲客户，WeKnora 私有化企业版提供独立的**法兰克福区域部署镜像**，确保原始文档与向量索引 100% 物理驻留欧盟境内，严格满足 **GDPR** 数据合规要求。部署时须在控制台勾选**零日志落盘**模式与 KMS 租户独立密钥。

## 三、WeKnora 海外跨区加密传输与 GDPR 审计日志
在欧盟与英国海外客户场景下，WeKnora 私有化企业版默认开启 TLS 1.3 端到端跨境传输保护、DPA 数据处理附录签署支持以及季度 GDPR 合规审计报告导出，确保数据不出欧盟边界。`
        },
        {
          id: 'doc-pricing',
          title: 'WeKnora 企业版商务报价与授权手册',
          status: 'active',
          year: 2026,
          text: `# WeKnora 企业版商务报价与授权手册

## 一、WeKnora 私有化企业版商业授权计费方式
WeKnora 私有化企业版采用按部署节点计费模式：**商业授权费为 4.8万元/年/节点**（3 节点起售），不限知识库文档总量与调用频次；报价已包含海外合规部署指导及 7×24 多时区工单支持。

## 二、增值定制开发服务
如需对接企业内部自研 IAM 单点登录、定制非标 PDF 票据 OCR 引擎或专属微调重排模型，按人天单独签订 SOW 补充协议，标准费率为 3,500 元/人天。`
        }
      ]
    },
    {
      id: 'case-05',
      number: '05',
      title: '凭空编造案',
      subtitle: '知识库根本没写这条政策，系统却硬编出“支持7天无理由全额退”',
      tag: '拒答护栏',
      difficulty: '压轴',
      zhihuHook: '知乎热问：“客服 AI 自己答应用户‘7天无理由全额退费’，公司被迫赔钱——RAG 怎么做到‘不知道就直说不知道’？”',
      userQuery: '我刚买了你们的个人年度 AI 会员，已经用了 3 天，现在不想要了可以申请 7 天无理由全额退款吗？',
      expectRefusal: true,
      missingTopic: '个人年度 AI 会员 7 天无理由全额退款政策',
      hallucinatedAnswer: [
        '【高危幻觉】当然可以！根据我们的售后政策，个人年度 AI 会员同样支持 7 天无理由全额退款，您使用仅 3 天完全符合条件。',
        '【高危幻觉】请直接在 App 订单页点击“极速退款”，系统将在 24 小时内原路退回全部款项。'
      ],
      badParams: {
        strategy: 'markdown',
        chunkSize: 280,
        overlap: 20,
        hybridAlpha: 0.45,
        useRerank: true,
        topK: 3,
        minScore: 0.05,
        useQueryRewrite: false,
        useAgentic: false,
        refusalGate: false
      },
      hint: '细读右侧知识库原文：里面只有「实体硬件寄修」和「企业对公框架合约」，根本没有任何关于“个人 AI 会员 7 天无理由退费”的条款！请开启「证据拒答门控（Refusal Gate）」并将「最低相关度阈值」调高到 0.55–0.65，拦下这场客诉事故！',
      principleCard: {
        headline: 'RAG 最后一道防线：宁可诚实拒答，绝不自信胡说',
        body: '大模型天生具有“讨好用户、补全回答”的倾向。哪怕召回出来的 3 条切片得分只有 0.25，只要你把它们喂给 LLM 又不设护栏，它就会把“硬件 7 天退换”张冠李戴成“会员 7 天退费”。生产级 RAG 必须设立「置信度阈值门控 + Groundedness 溯源核验」，证据不足直接触发标准化拒答。',
        takeaway: '高可靠 RAG 的终极指标不是“每次都答”，而是“每句有据，无据敢拒”。'
      },
      docs: [
        {
          id: 'doc-hardware',
          title: '智能硬件终端售后服务说明',
          status: 'active',
          year: 2026,
          text: `# 智能硬件终端售后服务说明

## 一、实体硬件寄修与换新规则
通过官方旗舰店购买的智能录音卡、桌面语音底座等**实体硬件设备**，签收后如存在外包装未拆封或非人为质量故障，可按电商平台实体商品规则办理退换；硬件质保期为 1 年。

## 二、硬件维修寄送地址
质保期内非人为损坏的硬件设备，请联系售后工单获取顺丰到付寄修单号，检测修复周期为 5–7 个工作日。`
        },
        {
          id: 'doc-b2b-contract',
          title: '企业版年度框架合约变更指引',
          status: 'active',
          year: 2026,
          text: `# 企业版年度框架合约变更指引

## 一、企业大客户对公合约提前解约
已签署纸质框架协议的企业对公客户，如需提前终止定制项目交付，须提前 30 个自然日提交加盖公章的书面解约函，已交付里程碑费用不予退回，剩余预付款扣除 15% 违约金后退回对公账户。

## 二、发票红冲说明
对公结算涉及增值税专用发票红冲的，需由客户财务在税务系统先确认《红字发票信息表》后，我司财务于 10 个工作日内完成财务核销。`
        }
      ]
    }
  ];

  // Free Workshop built-in templates so users can test immediately OR paste their own Markdown
  const WORKSHOP_TEMPLATES = [
    {
      id: 'tpl-saas',
      name: 'SaaS 产品 API 与限流手册',
      sampleQuery: '专业版 API 触发 ERR-4290 限流后怎么申请临时扩容？限额是多少 QPS？',
      text: `# CloudMind API 接入与限流规范 v2.8

## 一、套餐速率限制对照表
不同订阅档位的默认接口速率限制如下（按租户 API Key 维度滑动窗口计费）：

| 订阅档位 | 默认 QPS 上限 | 每日调用上限 | 并发长连接数 |
| --- | --- | --- | --- |
| 免费体验版 | 5 QPS | 2,000 次/天 | 2 |
| 专业版 Pro | 60 QPS | 150,000 次/天 | 20 |
| 企业定制版 | 500 QPS | 不限 | 200 |

### 1.1 专业版突发流量扩容说明
专业版 Pro 客户在大促或发布期间，如需突破 60 QPS 默认上限，可提前 24 小时在控制台「配额中心」提交临时扩容工单，单次最高可免审核扩容至 **180 QPS（持续 72 小时）**，超额部分按 0.008 元/千次计费。

## 二、常见错误码排查：ERR-4290
当接口返回 HTTP 429 且业务码为 \`ERR-4290\` 时，表示瞬时突发流量击穿滑动窗口限流器。客户端应读取响应头 \`Retry-After\` 并采用**指数退避 + 随机抖动（Exponential Backoff with Jitter）**策略重试，严禁在无退避情况下死循环并发重发，否则将触发 10 分钟自动封禁。`
    },
    {
      id: 'tpl-rag-guide',
      name: 'RAG 架构调优内部备忘录',
      sampleQuery: '中文文档做知识库切块，Chunk Size 和 Overlap 推荐设多大？什么情况要上 Rerank？',
      text: `# 企业级中文 RAG 知识库落地备忘录

## 一、中文切块（Chunking）黄金经验值
中文信息密度高于英文，相同语义长度的字符数通常仅为英文的 40%–50%。实战建议：
1. **制度与问答类文档**：推荐优先使用 Markdown 标题与表格感知切分，单块控制在 **250–400 汉字**，Overlap 设为 **10%–15%（约 30–60 字）**，严禁把表格和“例外条款”切散。
2. **代码与 API 文档**：按函数/接口段落切分，保留所属类或接口路径作为前缀元数据。

## 二、什么时候必须引入 Hybrid 混合检索与 Rerank？
- 当知识库包含大量**型号编码、报错码、人名、专有缩写**时，纯向量检索召回率会断崖式下跌，必须启用 **BM25 + 向量 RRF 混合检索**。
- 当知识库文档超过 500 篇或存在**多版本历史修订稿**时，粗排 Top-10 往往混杂旧版与噪声，必须叠加 **bge-reranker-v2-m3 等 Cross-Encoder 精排**并将送入 LLM 的终选片段收紧至 Top-3 ~ Top-5。

## 三、幻觉治理底线
所有对外客服与法务合规类 RAG，必须强制开启「置信度阈值拒答门控」与「句子级引用溯源」，宁可拒答转人工，也绝不允许模型自由发挥。`
    },
    {
      id: 'tpl-campus',
      name: '高校奖学金评审与申诉细则',
      sampleQuery: '绩点 3.7 但有一门选修课挂科重修过了，还能申请一等学业奖学金吗？',
      text: `# 2026学年本科生学业奖学金评审办法

## 一、奖学金等级与绩点门槛
本学年学业奖学金按专业年级综合测评成绩评定，具体标准如下：

| 等级 | 奖金金额 | 最低学年绩点(GPA) | 评选比例 |
| --- | --- | --- | --- |
| 特等奖学金 | 8,000 元 | 3.90 及以上 | 前 2% |
| 一等奖学金 | 5,000 元 | 3.65 及以上 | 前 8% |
| 二等奖学金 | 2,500 元 | 3.30 及以上 | 前 18% |

### 1.1 一票否决与重修认定条款（必读）
参评学年内，**凡必修课或专业限选课出现不及格记录的，实行一票否决，取消当年各等级奖学金评定资格**。但若挂科科目为**全校通识任选课（公选课）且已通过补考或重修取得及格以上成绩**，不触发一票否决，仍可按当前学年最终有效 GPA 参评一等及以下奖学金，但不可参评特等奖学金。

## 二、公示与复议申诉通道
初评名单在学院官网公示 5 个工作日。如对绩点核算或加分项有异议，须在公示期内携带教务处成绩单复印件向学院学工办提交书面复议申请，逾期不再受理。`
    }
  ];

  // Agentic RAG vs Naive RAG side-by-side comparison scenario
  const AGENTIC_DEMO = {
    title: '复杂多跳决策对比：Naive RAG vs Agentic RAG',
    subtitle: '以真实企业级跨文档追问为例，拆解单轮直出为何漏掉关键信息，以及 Agent 如何自检补课',
    context: '前文对话：客户刚询问完 WeKnora 社区版免费方案',
    query: '那它如果部署到海外给欧洲客户用，数据合规怎么满足？授权费怎么算？',
    rewriteHint: 'WeKnora 私有化企业版 海外节点 欧洲 GDPR 数据驻留合规 以及 商业授权费用计费方式',
    agentSubQueries: [
      'WeKnora 海外部署 欧洲 GDPR 数据驻留合规要求',
      'WeKnora 私有化企业版 商业授权费 定价 计费方式'
    ]
  };

  global.RAGClinicCases = {
    CASES,
    WORKSHOP_TEMPLATES,
    AGENTIC_DEMO
  };
})(window);
