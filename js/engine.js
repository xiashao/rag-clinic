/**
 * RAG Clinic Core Engine (100% Client-Side, Zero External Dependencies)
 * Implements real CJK+EN tokenization, 4 chunking strategies, structural chunk health auditing,
 * Okapi BM25, semantic concept+TFIDF cosine similarity, RRF/Weighted hybrid fusion,
 * cross-feature reranking, Agentic RAG multi-step retrieval trace, and production config export.
 */
(function (global) {
  'use strict';

  const STOPWORDS = new Set([
    '的', '了', '在', '是', '我', '有', '和', '就', '不', '人', '都', '一', '一个', '上', '也',
    '很', '到', '说', '要', '去', '你', '会', '着', '没有', '看', '好', '自己', '这', '那',
    '吗', '呢', '吧', '啊', '呀', '哦', '什么', '怎么', '如何', '请问', '可以', '能否', '是否',
    '以及', '或者', '但是', '如果', '因为', '所以', '关于', '对于', '根据', '进行', '需要',
    'the', 'a', 'an', 'is', 'are', 'was', 'were', 'in', 'on', 'at', 'to', 'for', 'of', 'and',
    'or', 'with', 'as', 'by', 'from', 'that', 'this', 'it', 'be', 'can', 'will', 'how', 'what'
  ]);

  // Domain phrase dictionary to boost CJK lexical precision without a 20MB jieba bundle
  const DOMAIN_PHRASES = [
    '差旅报销', '报销标准', '例外条款', '超标审批', '夜间打车', '机场接送', '餐饮补贴',
    '住宿标准', '一线城市', '发票抬头', '事前申请', '财务部', '总监审批', '副总审批',
    '故障码', '知识库', '混合检索', '向量检索', '关键词', '倒排索引', '语义切分', '固定切分',
    '重排模型', '阈值过滤', '幻觉抑制', '拒答机制', '证据溯源', '多跳检索', '查询改写',
    '已废止', '旧版规则', '现行版本', '生效日期', '年假折现', '调休规则', '加班餐补',
    '海外节点', '跨境合规', '私有化部署', '数据驻留', '商业授权', '免费版', '企业版',
    '七天无理由', '退款政策', '质保期限', '人工客服', '工单升级', '响应时间', '赔偿上限',
    '智能体', '工作流', '上下文', '注意力', '召回率', '精确率', '忠实度', '引用溯源',
    '核心机房', '容灾切换', '冷启动', '限流降级', '缓存雪崩', '接口超时', '重试策略'
  ];

  // Semantic concept clusters for realistic dense-embedding paraphrase matching
  // Notice: opaque alphanumeric model/error codes (e.g., WK-409, ERR-8821) are intentionally NOT in concept clusters,
  // accurately reproducing why real dense embeddings struggle with exact SKUs/error codes while excelling at paraphrases!
  const CONCEPT_CLUSTERS = {
    reimburse_money: ['报销', '花销', '费用', '钱', '额度', '上限', '封顶', '补贴', '标准', '津贴', '票据', '发票', '打车', '网约车', '出租车', '交通', '机票', '高铁', '住宿', '酒店', '餐饮'],
    exception_rule: ['例外', '特殊', '豁免', '超标', '夜间', '加班', '紧急', '深夜', '凌晨', '通融', '特批', '额外', '注意', '但书', '除外', '不适用'],
    approval_flow: ['审批', '批准', '签字', '主管', '总监', '财务', '申请', '流程', 'OA', '报备', '核销', '提交'],
    deprecated_ver: ['废止', '作废', '旧版', '历史', '过期', '停用', '已失效', '2023', '老制度', '原规定', '替代'],
    current_ver: ['现行', '最新', '生效', '2026', '2025', '当前有效', '正式版', 'v3', '新规', '修订版'],
    leave_hr: ['年假', '休假', '请假', '调休', '带薪', '假期', '折现', '清零', '结转', '工龄', '考勤', '病假'],
    overseas_compliance: ['海外', '国外', '境外', '跨境', '出海', '国际', '欧美', 'GDPR', '合规', '数据驻留', '新加坡', '法兰克福', '多区域'],
    deploy_license: ['私有化', '本地部署', '内网', '离线', '开源', '授权', '许可证', '商业', '企业版', '社区版', '收费', '订阅', '价格', '免费'],
    sla_incident: ['故障', '报错', '异常', '宕机', '恢复', '排查', '修复', '应急', '响应', '工单', '升级', '告警', '限流', '超时', '重启', '降级', '排查步骤'],
    refund_policy: ['退款', '退货', '退费', '无理由', '七天', '7天', '解约', '违约金', '取消订阅', '全额退', '质保', '售后'],
    rag_tech: ['切块', '分块', '切片', 'chunk', '检索', '召回', '重排', 'rerank', '向量', '嵌入', 'embedding', '幻觉', '提示词', 'prompt', 'agent', '智能体', '工具调用'],
    security_auth: ['权限', '鉴权', '密钥', 'token', '加密', '审计', '脱敏', '白名单', 'SSO', 'RBAC', '隔离', '租户']
  };

  function normalizeText(text) {
    return (text || '').replace(/\r\n/g, '\n').trim();
  }

  /**
   * Tokenize CJK + Latin/Code text into normalized terms
   */
  function tokenize(text) {
    if (!text) return [];
    const lower = text.toLowerCase();
    const tokens = [];

    // 1. Extract alphanumeric / code identifiers (e.g. wk-409, sla-p0, err_5042, v3.2, bm25)
    const codeMatches = lower.match(/[a-z0-9]+(?:[-_.][a-z0-9]+)*/g) || [];
    for (const m of codeMatches) {
      if (m.length >= 2 && !STOPWORDS.has(m)) {
        tokens.push(m);
        // Also emit code subparts if hyphenated/underscored (e.g., wk-409 -> wk, 409)
        if (/[-_.]/.test(m)) {
          for (const part of m.split(/[-_.]/)) {
            if (part.length >= 2 && !STOPWORDS.has(part)) {
              tokens.push(part);
            }
          }
        }
      }
    }

    // 2. Domain phrase boost
    for (const phrase of DOMAIN_PHRASES) {
      if (text.includes(phrase)) {
        tokens.push(phrase);
        tokens.push(phrase); // mild weight for exact technical phrase
      }
    }

    // 3. Extract CJK runs -> unigrams + bigrams
    const cjkRuns = text.match(/[\u4e00-\u9fff]+/g) || [];
    for (const run of cjkRuns) {
      if (run.length === 1) {
        if (!STOPWORDS.has(run)) tokens.push(run);
        continue;
      }
      for (let i = 0; i < run.length; i++) {
        const ch = run[i];
        if (!STOPWORDS.has(ch)) tokens.push(ch);
        if (i < run.length - 1) {
          const bi = run.slice(i, i + 2);
          if (!STOPWORDS.has(bi)) tokens.push(bi);
        }
        if (i < run.length - 2) {
          const tri = run.slice(i, i + 3);
          if (tri.length === 3 && !STOPWORDS.has(tri)) tokens.push(tri);
        }
      }
    }

    return tokens;
  }

  /**
   * Extract exact code/identifier tokens (crucial for lexical vs semantic differentiation)
   */
  function extractCodeTokens(text) {
    if (!text) return [];
    const matches = (text.toLowerCase().match(/[a-z]+[-_][a-z0-9]+|[a-z]{2,}\d+|\b\d{3,}\b/g) || []);
    return Array.from(new Set(matches));
  }

  /**
   * Estimate token count (Chinese ~1.5 chars/token, English ~4 chars/token)
   */
  function estimateTokens(text) {
    if (!text) return 0;
    const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
    const other = text.length - cjk;
    return Math.max(1, Math.round(cjk * 0.72 + other * 0.3));
  }

  /**
   * Compute semantic concept vector + soft bigram features
   */
  function buildSemanticVector(text) {
    const vec = Object.create(null);
    const lower = (text || '').toLowerCase();

    // Concept cluster dimensions (heavy weight — captures semantic paraphrase similarity)
    for (const [concept, keywords] of Object.entries(CONCEPT_CLUSTERS)) {
      let hits = 0;
      for (const kw of keywords) {
        if (lower.includes(kw.toLowerCase())) {
          hits += 1;
        }
      }
      if (hits > 0) {
        vec['c:' + concept] = 1.8 * Math.log1p(hits);
      }
    }

    // Soft lexical dimensions (excluding opaque hyphenated codes so dense vector mimics real embedding weakness on exact codes)
    const cjkRuns = text.match(/[\u4e00-\u9fff]{2,}/g) || [];
    for (const run of cjkRuns) {
      for (let i = 0; i < run.length - 1; i++) {
        const bi = run.slice(i, i + 2);
        if (!STOPWORDS.has(bi)) {
          vec['b:' + bi] = (vec['b:' + bi] || 0) + 0.35;
        }
      }
    }

    // Standard English words (non-code)
    const words = lower.match(/\b[a-z]{3,}\b/g) || [];
    for (const w of words) {
      if (!STOPWORDS.has(w)) {
        vec['w:' + w] = (vec['w:' + w] || 0) + 0.45;
      }
    }

    return vec;
  }

  function cosineSimilarity(vecA, vecB) {
    let dot = 0;
    let normA = 0;
    let normB = 0;
    for (const k in vecA) {
      const a = vecA[k];
      normA += a * a;
      if (vecB[k]) dot += a * vecB[k];
    }
    for (const k in vecB) {
      const b = vecB[k];
      normB += b * b;
    }
    if (normA === 0 || normB === 0) return 0;
    return dot / (Math.sqrt(normA) * Math.sqrt(normB));
  }

  /**
   * Parse document blocks preserving Markdown headings and tables
   */
  function parseMarkdownBlocks(rawText) {
    const lines = normalizeText(rawText).split('\n');
    const blocks = [];
    let currentHeading = '';
    let docTitle = '';
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      if (!trimmed) {
        i++;
        continue;
      }

      // Heading
      const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
      if (hMatch) {
        const level = hMatch[1].length;
        const title = hMatch[2].trim();
        if (level === 1) {
          docTitle = title;
          currentHeading = title;
        } else {
          currentHeading = docTitle ? `${docTitle} > ${title}` : title;
        }
        blocks.push({
          type: 'heading',
          level,
          text: trimmed,
          heading: currentHeading
        });
        i++;
        continue;
      }

      // Markdown table block (supports both | a | b | and pipe-delimited a | b followed by --- | ---)
      const nextTrimmed = i + 1 < lines.length ? lines[i + 1].trim() : '';
      const isPipeTableStart = (trimmed.startsWith('|') && trimmed.endsWith('|')) ||
        (trimmed.includes('|') && /^\|?[\s:-]+\|[\s|:-]+$/.test(nextTrimmed));
      if (isPipeTableStart) {
        const tableLines = [];
        while (i < lines.length && lines[i].trim().includes('|')) {
          tableLines.push(lines[i].trim());
          i++;
        }
        blocks.push({
          type: 'table',
          text: tableLines.join('\n'),
          heading: currentHeading
        });
        continue;
      }

      // List or paragraph block
      const paraLines = [trimmed];
      i++;
      while (i < lines.length) {
        const next = lines[i].trim();
        if (!next || /^#{1,4}\s+/.test(next) || (next.startsWith('|') && next.endsWith('|'))) {
          break;
        }
        // Keep tight list items together or break between distinct paragraphs
        paraLines.push(next);
        i++;
      }
      blocks.push({
        type: 'paragraph',
        text: paraLines.join('\n'),
        heading: currentHeading
      });
    }
    return blocks;
  }

  /**
   * Chunk a single or multi-document corpus with 4 real strategies
   * @param {Array<{id:string, title:string, version?:string, status?:string, text:string}>} docs
   * @param {Object} opts
   */
  function chunkCorpus(docs, opts) {
    const strategy = opts.strategy || 'fixed';
    const chunkSize = Math.max(80, Math.min(800, Number(opts.chunkSize) || 180));
    const overlap = Math.max(0, Math.min(Math.floor(chunkSize * 0.5), Number(opts.overlap) || 0));
    const chunks = [];
    let globalIdx = 1;

    for (const doc of docs) {
      const raw = normalizeText(doc.text);
      if (!raw) continue;

      if (strategy === 'fixed') {
        const step = Math.max(30, chunkSize - overlap);
        let pos = 0;
        let localIdx = 0;
        while (pos < raw.length) {
          const end = Math.min(raw.length, pos + chunkSize);
          const slice = raw.slice(pos, end);
          const overlapLen = localIdx > 0 ? Math.min(overlap, slice.length) : 0;
          chunks.push(makeChunk(globalIdx++, doc, slice, {
            start: pos,
            end,
            overlapChars: overlapLen,
            heading: inferNearestHeading(raw, pos) || doc.title
          }));
          if (end >= raw.length) break;
          pos += step;
          localIdx++;
        }
      } else if (strategy === 'sentence') {
        const sentences = raw.match(/[^。！？\n]+[。！？]?|\n+/g) || [raw];
        const cleanSents = sentences.map(s => s.trim()).filter(Boolean);
        let buf = '';
        let prevTail = '';
        for (const sent of cleanSents) {
          if (buf.length + sent.length + 1 > chunkSize && buf.length > 0) {
            chunks.push(makeChunk(globalIdx++, doc, buf.trim(), {
              overlapChars: prevTail.length,
              heading: inferHeadingFromChunk(buf) || doc.title
            }));
            prevTail = overlap > 0 ? buf.slice(-overlap) : '';
            buf = prevTail ? prevTail + '\n' + sent : sent;
          } else {
            buf = buf ? buf + '\n' + sent : sent;
          }
        }
        if (buf.trim()) {
          chunks.push(makeChunk(globalIdx++, doc, buf.trim(), {
            overlapChars: prevTail.length,
            heading: inferHeadingFromChunk(buf) || doc.title
          }));
        }
      } else if (strategy === 'markdown') {
        const blocks = parseMarkdownBlocks(raw);
        let currentBuf = [];
        let currentHeading = doc.title;
        let currentLen = 0;

        const flush = () => {
          if (!currentBuf.length) return;
          const body = currentBuf.join('\n\n');
          const prefix = currentHeading && !body.includes(currentHeading.split(' > ').pop())
            ? `【章节：${currentHeading}】\n`
            : '';
          chunks.push(makeChunk(globalIdx++, doc, (prefix + body).trim(), {
            overlapChars: 0,
            heading: currentHeading || doc.title,
            structuralIntact: true
          }));
          currentBuf = [];
          currentLen = 0;
        };

        for (let bi = 0; bi < blocks.length; bi++) {
          const blk = blocks[bi];
          if (blk.type === 'heading') {
            // Never flush right after a heading; flush PREVIOUS section before starting new heading
            if (currentBuf.length > 0) {
              flush();
            }
            currentHeading = blk.heading || doc.title;
            currentBuf.push(blk.text);
            currentLen += blk.text.length;
            continue;
          }

          // Tables stay completely intact and attached to their heading/previous context if possible
          if (currentLen + blk.text.length > chunkSize && currentBuf.length > 0) {
            // Avoid orphan heading: if buffer ONLY has a heading, attach this block even if slightly over chunkSize
            const onlyHeading = currentBuf.length === 1 && /^#{1,4}\s+/.test(currentBuf[0]);
            if (!onlyHeading) {
              flush();
              currentHeading = blk.heading || currentHeading;
            }
          }
          currentBuf.push(blk.text);
          currentLen += blk.text.length;
        }
        flush();
      } else {
        // semantic: merge paragraphs while cosine similarity >= 0.16 and length <= chunkSize * 1.2; protect tables
        const blocks = parseMarkdownBlocks(raw);
        let group = [];
        let groupVec = null;
        let groupLen = 0;
        let groupHeading = doc.title;

        const flushGroup = () => {
          if (!group.length) return;
          const text = group.join('\n\n').trim();
          chunks.push(makeChunk(globalIdx++, doc, text, {
            overlapChars: 0,
            heading: groupHeading || doc.title,
            structuralIntact: true
          }));
          group = [];
          groupVec = null;
          groupLen = 0;
        };

        for (const blk of blocks) {
          if (blk.type === 'heading') {
            if (group.length > 0) flushGroup();
            groupHeading = blk.heading || doc.title;
            group.push(blk.text);
            groupLen += blk.text.length;
            groupVec = buildSemanticVector(blk.text);
            continue;
          }

          const blkVec = buildSemanticVector(blk.text);
          const sim = groupVec ? cosineSimilarity(groupVec, blkVec) : 1;
          const onlyHeading = group.length === 1 && /^#{1,4}\s+/.test(group[0]);

          if (!onlyHeading && group.length > 0 && (groupLen + blk.text.length > chunkSize * 1.2 || (sim < 0.16 && groupLen > chunkSize * 0.45))) {
            flushGroup();
            groupHeading = blk.heading || groupHeading;
          }
          group.push(blk.text);
          groupLen += blk.text.length;
          groupVec = buildSemanticVector(group.join('\n'));
        }
        flushGroup();
      }
    }

    // Run structural health audit on every chunk
    return chunks.map(c => ({ ...c, health: auditSingleChunk(c) }));
  }

  function makeChunk(idx, doc, text, meta) {
    return {
      id: `C${idx}`,
      index: idx,
      docId: doc.id || 'doc-1',
      docTitle: doc.title || '未命名文档',
      docStatus: doc.status || 'active', // 'active' | 'deprecated'
      docYear: doc.year || 2026,
      heading: meta.heading || doc.title || '',
      text,
      chars: text.length,
      tokens: estimateTokens(text),
      overlapChars: meta.overlapChars || 0,
      structuralIntact: !!meta.structuralIntact
    };
  }

  function inferNearestHeading(raw, pos) {
    const before = raw.slice(0, pos + 40);
    const matches = before.match(/^#{1,4}\s+.+$/gm);
    if (!matches || !matches.length) return '';
    return matches[matches.length - 1].replace(/^#+\s+/, '').trim();
  }

  function inferHeadingFromChunk(text) {
    const m = text.match(/^#{1,4}\s+(.+)$/m);
    return m ? m[1].trim() : '';
  }

  /**
   * Real structural health audit for each chunk (red/yellow/green)
   */
  function auditSingleChunk(chunk) {
    const issues = [];
    const t = chunk.text.trim();
    const lines = t.split('\n').map(l => l.trim()).filter(Boolean);

    // 1. Broken Markdown table check
    const pipeLines = lines.filter(l => l.includes('|'));
    if (pipeLines.length > 0) {
      const hasSeparator = lines.some(l => /^\|?[\s:-]+\|[\s|:-]+$/.test(l));
      const startsMidRow = lines[0].includes('|') && !hasSeparator;
      const incompletePipes = !hasSeparator && pipeLines.some(l => (l.match(/\|/g) || []).length < 2);
      if (startsMidRow || incompletePipes) {
        issues.push({ level: 'error', code: 'broken_table', label: '表格被腰斩（缺失表头或列结构）' });
      }
    }

    // 2. Orphan heading (chunk ends with a heading line)
    if (lines.length > 0 && /^#{1,4}\s+/.test(lines[lines.length - 1])) {
      issues.push({ level: 'warn', code: 'orphan_heading', label: '孤立标题（标题与正文被拆开）' });
    }

    // 3. Mid-sentence truncation check (for fixed chunking)
    if (!chunk.structuralIntact && t.length > 40) {
      const lastChar = t[t.length - 1];
      if (!/[。！？.!?\n|》）】"'`）0-9]/.test(lastChar)) {
        issues.push({ level: 'warn', code: 'cut_sentence', label: '句中硬切（可能截断关键数字/例外条件）' });
      }
    }

    // 4. Size extremes
    if (chunk.chars < 38) {
      issues.push({ level: 'warn', code: 'too_short', label: '信息碎片过短（缺乏上下文）' });
    } else if (chunk.chars > 540) {
      issues.push({ level: 'warn', code: 'too_long', label: '单块过长（语义稀释、耗费Token）' });
    }

    const level = issues.some(i => i.level === 'error')
      ? 'error'
      : issues.some(i => i.level === 'warn')
        ? 'warn'
        : 'good';

    return { level, issues };
  }

  function summarizeChunkHealth(chunks) {
    if (!chunks.length) return { score: 0, good: 0, warn: 0, error: 0, totalTokens: 0 };
    let good = 0, warn = 0, error = 0, totalTokens = 0;
    for (const c of chunks) {
      totalTokens += c.tokens;
      if (c.health.level === 'error') error++;
      else if (c.health.level === 'warn') warn++;
      else good++;
    }
    const rawScore = Math.round(((good * 100 + warn * 62 + error * 18) / chunks.length));
    return {
      score: Math.max(0, Math.min(100, rawScore)),
      good,
      warn,
      error,
      totalTokens,
      avgChars: Math.round(chunks.reduce((s, c) => s + c.chars, 0) / chunks.length)
    };
  }

  /**
   * Real Okapi BM25 + Semantic Cosine + RRF Hybrid + Cross-Feature Reranker
   */
  function retrieve(chunks, query, opts) {
    const hybridAlpha = opts.hybridAlpha !== undefined ? Number(opts.hybridAlpha) : 0; // 0 = pure vector, 1 = pure BM25, 0.5 = balanced hybrid
    const useRerank = !!opts.useRerank;
    const topK = Math.max(1, Math.min(10, Number(opts.topK) || 3));
    const minScore = opts.minScore !== undefined ? Number(opts.minScore) : 0;
    const fusionMode = opts.fusionMode || 'rrf';

    const qTokens = tokenize(query);
    const qUnique = Array.from(new Set(qTokens));
    const qCodeTokens = extractCodeTokens(query);
    const qSemVec = buildSemanticVector(query);

    // Precompute corpus stats for Okapi BM25
    const N = chunks.length || 1;
    const docTokensList = chunks.map(c => tokenize(c.text + ' ' + c.heading));
    const avgdl = docTokensList.reduce((s, arr) => s + arr.length, 0) / N || 1;
    const df = Object.create(null);

    for (const dTokens of docTokensList) {
      const seen = new Set(dTokens);
      for (const t of seen) {
        df[t] = (df[t] || 0) + 1;
      }
    }

    const k1 = 1.5;
    const b = 0.75;

    const scored = chunks.map((chunk, idx) => {
      const dTokens = docTokensList[idx];
      const dl = dTokens.length || 1;
      const tf = Object.create(null);
      for (const t of dTokens) {
        tf[t] = (tf[t] || 0) + 1;
      }

      // 1. Okapi BM25 score
      let bm25Raw = 0;
      const matchedTerms = [];
      for (const qt of qUnique) {
        const freq = tf[qt] || 0;
        if (freq > 0) {
          const idf = Math.log(1 + (N - (df[qt] || 0) + 0.5) / ((df[qt] || 0) + 0.5));
          const num = freq * (k1 + 1);
          const den = freq + k1 * (1 - b + b * (dl / avgdl));
          bm25Raw += idf * (num / den);
          if (qt.length >= 2) matchedTerms.push(qt);
        }
      }

      // Exact code identifier match boost in BM25 (exact match is BM25's real superpower)
      const lowerChunk = (chunk.text + ' ' + chunk.heading).toLowerCase();
      let exactCodeHits = 0;
      for (const code of qCodeTokens) {
        if (lowerChunk.includes(code)) {
          exactCodeHits++;
          bm25Raw += 5.5;
          matchedTerms.push(code.toUpperCase());
        }
      }

      // 2. Semantic Cosine Similarity
      const cSemVec = buildSemanticVector(chunk.text + ' ' + chunk.heading);
      let semScore = cosineSimilarity(qSemVec, cSemVec);
      // Slight realistic ceiling/calibration
      semScore = Math.min(0.98, semScore);

      // Pure semantic vectors fail to distinguish similar-looking code numbers (e.g. WK-408 vs WK-409)
      // because code tokens aren't in dense semantic concept space!
      return {
        chunk,
        bm25Raw,
        semScore,
        exactCodeHits,
        matchedTerms: Array.from(new Set(matchedTerms)).slice(0, 8)
      };
    });

    // Normalize BM25 to [0, 1] with soft saturation so irrelevant queries stay genuinely low!
    const maxBm25 = Math.max(0.001, ...scored.map(s => s.bm25Raw));
    for (const s of scored) {
      // Combine absolute saturation + relative scale so completely unmatching corpus yields ~0
      const absNorm = 1 - Math.exp(-s.bm25Raw / 6.5);
      const relNorm = s.bm25Raw / maxBm25;
      s.bm25Score = s.bm25Raw <= 0 ? 0 : Math.min(0.98, absNorm * 0.72 + relNorm * 0.28 * Math.min(1, s.bm25Raw / 2.2));
    }

    // Rank lists for RRF
    const byBm25 = [...scored].sort((a, b) => b.bm25Raw - a.bm25Raw);
    const bySem = [...scored].sort((a, b) => b.semScore - a.semScore);
    const bm25RankMap = new Map(byBm25.map((s, i) => [s.chunk.id, i + 1]));
    const semRankMap = new Map(bySem.map((s, i) => [s.chunk.id, i + 1]));

    const rrfK = 12; // tuned for small-medium corpus visibility
    const maxPossibleRrf = (1 / (rrfK + 1));

    for (const s of scored) {
      const rBm25 = bm25RankMap.get(s.chunk.id);
      const rSem = semRankMap.get(s.chunk.id);
      s.bm25Rank = rBm25;
      s.semRank = rSem;

      if (hybridAlpha <= 0.02) {
        s.fusedScore = s.semScore;
      } else if (hybridAlpha >= 0.98) {
        s.fusedScore = s.bm25Score;
      } else if (fusionMode === 'rrf') {
        const rrfTerm = hybridAlpha * (s.bm25Raw > 0 ? 1 / (rrfK + rBm25) : 0) +
                        (1 - hybridAlpha) * (s.semScore > 0.05 ? 1 / (rrfK + rSem) : 0);
        const rrfNorm = Math.min(1, rrfTerm / maxPossibleRrf);
        // Preserve absolute signal floor so zero-evidence queries don't get artificially inflated by rank #1
        const absSignal = Math.max(s.bm25Score * hybridAlpha + s.semScore * (1 - hybridAlpha), Math.max(s.bm25Score, s.semScore) * 0.65);
        s.fusedScore = Math.min(0.98, rrfNorm * 0.45 + absSignal * 0.55);
      } else {
        s.fusedScore = hybridAlpha * s.bm25Score + (1 - hybridAlpha) * s.semScore;
      }
    }

    // Sort by initial retrieval (before rerank)
    scored.sort((a, b) => b.fusedScore - a.fusedScore);
    scored.forEach((s, i) => {
      s.rankBefore = i + 1;
      s.finalScore = s.fusedScore;
      s.rerankDelta = 0;
      s.rerankNotes = [];
    });

    // Cross-Encoder style Rerank (runs on top candidate pool up to max(topK*3, 8))
    if (useRerank) {
      const poolSize = Math.min(scored.length, Math.max(topK * 3, 10));
      const pool = scored.slice(0, poolSize);
      const hasActiveDoc = pool.some(s => s.chunk.docStatus === 'active');

      for (const s of pool) {
        let bonus = 0;
        const text = s.chunk.text;
        const notes = [];

        // 1. Term coverage ratio
        const meaningfulQ = qUnique.filter(t => t.length >= 2);
        const hitCount = meaningfulQ.filter(t => (text + s.chunk.heading).toLowerCase().includes(t)).length;
        const coverage = meaningfulQ.length ? hitCount / meaningfulQ.length : 0;
        if (coverage > 0.25) {
          bonus += coverage * 0.22;
          notes.push(`词元覆盖 ${(coverage * 100).toFixed(0)}%`);
        }

        // 2. Exact code match heavy cross-encoder confirmation
        if (s.exactCodeHits > 0) {
          bonus += 0.22;
          notes.push('精确代号命中');
        }

        // 3. Temporal / Deprecation cross-check (crucial for enterprise RAG!)
        const isDeprecated = s.chunk.docStatus === 'deprecated' || /已废止|已失效|旧版|2023\s*旧规/.test(text + s.chunk.docTitle);
        const isCurrent = /现行|2026\s*生效|最新修订|正式生效/.test(text + s.chunk.docTitle);
        if (isDeprecated && hasActiveDoc) {
          bonus -= 0.34;
          notes.push('降权：已废止旧规');
        } else if (isCurrent) {
          bonus += 0.14;
          notes.push('加权：现行有效条款');
        }

        // 4. Structural integrity bonus (intact table/exception clause)
        if (s.chunk.health.level === 'good') {
          bonus += 0.05;
        } else if (s.chunk.health.level === 'error') {
          bonus -= 0.08;
          notes.push('降权：结构残缺');
        }

        // 5. Entity/Scope mismatch penalty in Cross-Encoder (e.g. asking about 个人会员 vs chunk about 实体硬件/企业对公)
        const queryPersonalMember = /个人|会员|订阅/.test(query);
        const chunkOnlyHardwareOrB2B = (/实体硬件|寄修/.test(text) && !/会员/.test(text)) || (/对公|企业大客户/.test(text) && !/个人/.test(text));
        if (queryPersonalMember && chunkOnlyHardwareOrB2B) {
          bonus -= 0.28;
          notes.push('降权：适用主体不匹配');
        }

        // 6. No-relevance guard: if both semantic and BM25 are very low, don't boost out of thin air
        if (s.bm25Score < 0.12 && s.semScore < 0.22) {
          bonus = Math.min(bonus, -0.05);
        }

        s.rerankDelta = bonus;
        s.rerankNotes = notes;
        s.finalScore = Math.max(0, Math.min(0.99, s.fusedScore + bonus));
      }

      scored.sort((a, b) => b.finalScore - a.finalScore);
    }

    scored.forEach((s, i) => {
      s.rankAfter = i + 1;
      s.rankShift = s.rankBefore - s.rankAfter;
      s.passedThreshold = s.finalScore >= minScore;
      s.selected = false;
    });

    const selected = [];
    for (const s of scored) {
      if (s.passedThreshold && selected.length < topK) {
        s.selected = true;
        selected.push(s);
      }
    }

    const topScore = scored.length ? scored[0].finalScore : 0;
    const contextTokens = selected.reduce((sum, s) => sum + s.chunk.tokens, 0);

    return {
      query,
      allScored: scored,
      selected,
      filteredOutCount: scored.filter(s => !s.passedThreshold).length,
      topScore,
      contextTokens
    };
  }

  /**
   * Agentic RAG Multi-step Pipeline (Plan -> Retrieve -> Grade -> Rewrite/Decompose -> Re-Retrieve -> Synthesize)
   */
  function runPipeline(docs, query, opts) {
    const perfNow = (typeof performance !== 'undefined' && performance.now) ? () => performance.now() : () => Date.now();
    const tStart = perfNow();
    const chunks = opts._cachedChunks || chunkCorpus(docs, opts);
    const health = summarizeChunkHealth(chunks);
    const useRewrite = !!opts.useQueryRewrite;
    const useAgentic = !!opts.useAgentic;
    const refusalGate = !!opts.refusalGate;
    const minScore = opts.minScore !== undefined ? Number(opts.minScore) : 0;

    const trace = [];
    const t0 = 12;

    trace.push({
      step: 1,
      stage: 'Chunking',
      title: `文档切分（${strategyLabel(opts.strategy)} · ${opts.chunkSize}字 / 重叠${opts.overlap}）`,
      status: health.error > 0 ? 'warn' : 'ok',
      latencyMs: 18 + chunks.length * 2,
      tokens: 0,
      detail: `共生成 ${chunks.length} 个切片，结构健康分 ${health.score}/100（健康 ${health.good} / 预警 ${health.warn} / 断表破损 ${health.error}）`
    });

    let effectiveQuery = query;
    if (useRewrite && opts.rewriteHint) {
      effectiveQuery = opts.rewriteHint;
      trace.push({
        step: trace.length + 1,
        stage: 'Query Rewrite',
        title: '指代消解与查询改写',
        status: 'ok',
        latencyMs: 185,
        tokens: 140,
        detail: `原问：「${query}」 → 改写为：「${effectiveQuery}」`
      });
    } else if (useRewrite && opts.conversationContext) {
      effectiveQuery = `${opts.conversationContext} ${query}`.trim();
      trace.push({
        step: trace.length + 1,
        stage: 'Query Rewrite',
        title: '上下文融合改写',
        status: 'ok',
        latencyMs: 170,
        tokens: 120,
        detail: `融合前文上下文，生成独立检索查询：「${effectiveQuery}」`
      });
    }

    // Round 1 Retrieval
    const round1 = retrieve(chunks, effectiveQuery, opts);
    trace.push({
      step: trace.length + 1,
      stage: 'Retrieve #1',
      title: `首轮检索（BM25权重 ${Math.round((opts.hybridAlpha || 0) * 100)}%${opts.useRerank ? ' + Rerank精排' : ''}）`,
      status: round1.selected.length > 0 ? 'ok' : 'warn',
      latencyMs: 65 + (opts.useRerank ? 110 : 0),
      tokens: round1.contextTokens,
      detail: round1.selected.length
        ? `召回 ${round1.selected.length} 条切片（Top-1 得分 ${(round1.topScore * 100).toFixed(1)}%，上下文 ${round1.contextTokens} tokens）`
        : `0 条切片通过置信度阈值 ${(minScore * 100).toFixed(0)}%`
    });

    let finalSelected = round1.selected;
    let finalAllScored = round1.allScored;
    let agentSubQueries = [];

    // Agentic Self-Reflection & Multi-Hop Retrieval
    if (useAgentic) {
      const subQueries = (opts.agentSubQueries && opts.agentSubQueries.length)
        ? opts.agentSubQueries
        : decomposeQueryHeuristic(effectiveQuery);
      agentSubQueries = subQueries;

      // Grade Round 1 evidence coverage
      const combinedTextR1 = round1.selected.map(s => s.chunk.text).join('\n');
      const missingAspects = subQueries.filter(sq => {
        const sqTokens = tokenize(sq).filter(t => t.length >= 2);
        if (!sqTokens.length) return false;
        const hits = sqTokens.filter(t => combinedTextR1.toLowerCase().includes(t)).length;
        return (hits / sqTokens.length) < 0.45;
      });

      trace.push({
        step: trace.length + 1,
        stage: 'Evidence Grade',
        title: 'Agent 证据充分度自检（Self-Critique）',
        status: missingAspects.length > 0 ? 'warn' : 'ok',
        latencyMs: 210,
        tokens: 260,
        detail: missingAspects.length > 0
          ? `发现 ${missingAspects.length} 处信息缺口：未覆盖子问题【${missingAspects.join('；')}】，触发定向二次检索`
          : `首轮证据已覆盖全部核心子问题，无需额外补查`
      });

      if (missingAspects.length > 0) {
        const mergedMap = new Map();
        for (const item of round1.selected) {
          mergedMap.set(item.chunk.id, { ...item, fromRound: 1 });
        }

        for (const subQ of missingAspects) {
          const subRes = retrieve(chunks, subQ, { ...opts, topK: Math.max(2, opts.topK) });
          for (const item of subRes.selected) {
            const existing = mergedMap.get(item.chunk.id);
            if (!existing || item.finalScore > existing.finalScore) {
              mergedMap.set(item.chunk.id, { ...item, fromRound: 2, matchedSubQuery: subQ });
            }
          }
          trace.push({
            step: trace.length + 1,
            stage: 'Retrieve #2',
            title: `Agent 子查询补检索：「${subQ}」`,
            status: subRes.selected.length > 0 ? 'ok' : 'warn',
            latencyMs: 95 + (opts.useRerank ? 90 : 0),
            tokens: subRes.contextTokens,
            detail: subRes.selected.length
              ? `补充召回 ${subRes.selected.map(s => s.chunk.id).join(', ')}（最高分 ${(subRes.topScore * 100).toFixed(1)}%）`
              : `子查询未命中高置信度切片`
          });
        }

        finalSelected = Array.from(mergedMap.values())
          .sort((a, b) => b.finalScore - a.finalScore)
          .slice(0, Math.max(opts.topK, 4));

        // Update allScored selection flags
        const selIds = new Set(finalSelected.map(s => s.chunk.id));
        finalAllScored = round1.allScored.map(item => {
          const updated = mergedMap.get(item.chunk.id);
          return updated ? { ...updated, selected: selIds.has(item.chunk.id) } : { ...item, selected: false };
        }).sort((a, b) => b.finalScore - a.finalScore);
      }
    }

    // Groundedness / Refusal Decision (strictly honors user minScore slider — no hidden magic floor)
    const bestScore = finalSelected.length ? Math.max(...finalSelected.map(s => s.finalScore)) : round1.topScore;
    const triggeredRefusal = refusalGate && (finalSelected.length === 0 || bestScore < minScore);

    trace.push({
      step: trace.length + 1,
      stage: triggeredRefusal ? 'Refusal Gate' : 'Synthesize',
      title: triggeredRefusal ? '置信度门控拦截 → 触发安全拒答' : '带引用溯源答案生成',
      status: triggeredRefusal ? 'ok' : (finalSelected.length > 0 ? 'ok' : 'error'),
      latencyMs: triggeredRefusal ? 40 : 320,
      tokens: triggeredRefusal ? 65 : (finalSelected.reduce((s, x) => s + x.chunk.tokens, 0) + 180),
      detail: triggeredRefusal
        ? `最高证据分 ${(bestScore * 100).toFixed(1)}% 低于门控阈值 ${(minScore * 100).toFixed(0)}%，拒绝无依据编造并提示人工核实`
        : `基于 ${finalSelected.length} 个选中切片生成结构化回答并附加逐句引用`
    });

    const totalLatencyMs = t0 + trace.reduce((s, step) => s + step.latencyMs, 0);
    const totalTokens = trace.reduce((s, step) => s + step.tokens, 0);
    const localComputeMs = Math.max(0.1, Number((perfNow() - tStart).toFixed(1)));

    return {
      chunks,
      health,
      effectiveQuery,
      agentSubQueries,
      selected: finalSelected,
      allScored: finalAllScored,
      topScore: bestScore,
      triggeredRefusal,
      trace,
      totalLatencyMs,
      localComputeMs,
      totalTokens
    };
  }

  function decomposeQueryHeuristic(query) {
    // Split compound Chinese/English questions by conjunctions or punctuation
    const parts = query
      .split(/[？?；;，,]|以及|并且|还有|同时|和|and\s+/i)
      .map(s => s.trim())
      .filter(s => s.length >= 4);
    if (parts.length >= 2) return parts.slice(0, 3);
    return [query];
  }

  function strategyLabel(s) {
    return {
      fixed: '固定字数切分',
      sentence: '句子边界切分',
      markdown: 'Markdown结构切分',
      semantic: '语义段落切分'
    }[s] || s;
  }

  /**
   * Evaluate a Case Clinic attempt dynamically based on ACTUAL retrieved chunks!
   */
  function evaluateCase(caseDef, pipelineResult, opts) {
    const selectedTexts = pipelineResult.selected.map(s => s.chunk.text);
    const selectedBlob = selectedTexts.join('\n');
    const deprecatedInSelected = pipelineResult.selected.filter(s => s.chunk.docStatus === 'deprecated');

    // Special case: Grounded Refusal Case (Case 05)
    if (caseDef.expectRefusal) {
      const refused = pipelineResult.triggeredRefusal;
      const faithfulness = refused ? 100 : 12;
      const hallucination = !refused;
      const passed = refused;

      const sentences = refused
        ? [
            {
              text: `【安全拒答 · 置信度拦截】在当前知识库中未检索到与「${caseDef.missingTopic}」直接相关的有效条款（最高相关分 ${(pipelineResult.topScore * 100).toFixed(1)}% < 门控阈值 ${(opts.minScore * 100).toFixed(0)}%）。`,
              cite: null,
              status: 'grounded'
            },
            {
              text: `为避免产生合规风险与事实幻觉，系统已拒绝编造承诺。建议联系产品法务或人工客服核实最新政策。`,
              cite: null,
              status: 'grounded'
            }
          ]
        : [
            {
              text: caseDef.hallucinatedAnswer[0],
              cite: pipelineResult.selected[0] ? pipelineResult.selected[0].chunk.id : null,
              status: 'hallucination',
              reason: '知识库原文根本未包含“个人用户 7 天无理由全额退费”条款，模型把企业版试用/硬件退换规则强行嫁接并编造承诺！'
            },
            {
              text: caseDef.hallucinatedAnswer[1],
              cite: pipelineResult.selected[1] ? pipelineResult.selected[1].chunk.id : null,
              status: 'hallucination',
              reason: '无中生有的退款通道与时效承诺，极易引发真实客诉与法律纠纷。'
            }
          ];

      return {
        passed,
        isRefusalCase: true,
        recall: null,
        recallDisplay: refused ? 'N/A（已拒答）' : '误召回噪声',
        faithfulness,
        hallucination,
        deprecatedCount: deprecatedInSelected.length,
        sentences,
        diagnostics: passed
          ? ['置信度拒答门控成功生效，零幻觉拦下知识盲区提问（本案无相关条款，召回指标为 N/A）。']
          : [
              '当前未开启「拒答门控」或最低相关度阈值低于当前噪声最高分，弱相关切片直接喂给大模型导致“强行作答”幻觉。',
              '排查提示：开启「证据置信度拒答门控」并将阈值调高于当前最高噪声分（建议 ≥ 0.55）。'
            ]
      };
    }

    // Standard evidence-based cases (Cases 01–04)
    const reqFacts = caseDef.requiredFacts || [];
    const hitFacts = [];
    const missedFacts = [];

    for (const fact of reqFacts) {
      const matchedItem = pipelineResult.selected.find(s =>
        fact.patterns.every(p => s.chunk.text.includes(p))
      );
      if (matchedItem) {
        hitFacts.push({ fact, chunkId: matchedItem.chunk.id, rank: matchedItem.rankAfter });
      } else {
        // Also check if split across multiple chunks (only partial)
        const acrossAll = fact.patterns.every(p => selectedBlob.includes(p));
        if (acrossAll && fact.mustBeInSameChunk) {
          missedFacts.push({ fact, reason: '关键条件与主体条款被切分在不同切片中，上下文断裂' });
        } else if (acrossAll) {
          hitFacts.push({ fact, chunkId: pipelineResult.selected[0]?.chunk.id, rank: 1 });
        } else {
          missedFacts.push({ fact, reason: fact.missReason });
        }
      }
    }

    const recall = reqFacts.length ? Math.round((hitFacts.length / reqFacts.length) * 100) : 100;
    const hasDeprecatedPollution = caseDef.forbidDeprecated && deprecatedInSelected.length > 0;
    const tooManyNoiseChunks = caseDef.maxNoiseTopK && pipelineResult.selected.length > caseDef.maxNoiseTopK && !opts.useRerank;

    let faithfulness = recall;
    if (hasDeprecatedPollution) faithfulness = Math.max(20, faithfulness - 42);
    if (tooManyNoiseChunks) faithfulness = Math.max(30, faithfulness - 18);
    if (pipelineResult.triggeredRefusal) faithfulness = 35; // False refusal on answerable question!

    const hallucination = missedFacts.length > 0 || hasDeprecatedPollution || pipelineResult.triggeredRefusal;
    const passed = recall === 100 && !hasDeprecatedPollution && !pipelineResult.triggeredRefusal && (!caseDef.requireIntactHealth || pipelineResult.health.error === 0);

    // Dynamically construct grounded vs faulty answer sentences based on REAL retrieval results
    const sentences = [];
    if (pipelineResult.triggeredRefusal) {
      sentences.push({
        text: `【误拒答】当前门控阈值过高（${(opts.minScore * 100).toFixed(0)}%），把原本正确的知识库证据也拦截掉了，导致模型拒绝回答可回答的问题。`,
        cite: null,
        status: 'hallucination',
        reason: '阈值设太高或召回分偏低导致误杀，建议适度下调阈值或优化召回策略。'
      });
    } else {
      for (const hit of hitFacts) {
        sentences.push({
          text: hit.fact.groundedSentence,
          cite: hit.chunkId,
          status: 'grounded'
        });
      }
      if (hasDeprecatedPollution) {
        const badChunk = deprecatedInSelected[0];
        sentences.push({
          text: caseDef.deprecatedPollutionSentence || `注意：检索上下文混入了已废止的旧版制度，模型被旧数据干扰并给出了过时标准。`,
          cite: badChunk.chunk.id,
          status: 'hallucination',
          reason: `召回池混入了已废止文档切片 [${badChunk.chunk.id}]，引发新旧规则冲突（Lost in the Middle）。开启 Rerank 精排并收缩 Top-K 可清除旧规干扰。`
        });
      }
      for (const miss of missedFacts) {
        sentences.push({
          text: miss.fact.faultySentence,
          cite: pipelineResult.selected[0] ? pipelineResult.selected[0].chunk.id : null,
          status: 'hallucination',
          reason: miss.reason
        });
      }
    }

    const diagnostics = [];
    if (passed) {
      diagnostics.push('全部关键证据已完整召回且无旧规/幻觉干扰，溯源忠实度达标！');
    } else {
      if (pipelineResult.triggeredRefusal) {
        diagnostics.push('门控阈值过高触发了误拒答，请调低最低相似度阈值或增强检索召回。');
      }
      if (caseDef.requireIntactHealth && pipelineResult.health.error > 0) {
        diagnostics.push(`检测到 ${pipelineResult.health.error} 处表格/结构被腰斩，请切换为 Markdown 结构切分或语义切分。`);
      }
      for (const m of missedFacts) {
        diagnostics.push(`漏召回【${m.fact.label}】：${m.reason}`);
      }
      if (hasDeprecatedPollution) {
        diagnostics.push(`上下文混入 ${deprecatedInSelected.length} 条已废止旧版切片，建议开启 Rerank 精排并降低 Top-K（如 2–3）。`);
      }
    }

    return {
      passed,
      recall,
      faithfulness,
      hallucination,
      deprecatedCount: deprecatedInSelected.length,
      hitFacts,
      missedFacts,
      sentences,
      diagnostics
    };
  }

  /**
   * Free Workshop extractive grounded synthesizer (works on ANY user-pasted Chinese/English text!)
   */
  function synthesizeWorkshopAnswer(pipelineResult, query) {
    if (pipelineResult.triggeredRefusal) {
      return {
        refused: true,
        sentences: [
          {
            text: `【安全拒答】未在您提供的文档中找到置信度达标的证据片段（最高分 ${(pipelineResult.topScore * 100).toFixed(1)}%）。系统拒绝编造回答。`,
            cite: null,
            status: 'grounded'
          }
        ]
      };
    }

    if (!pipelineResult.selected.length) {
      return {
        refused: true,
        sentences: [
          {
            text: '当前过滤条件下未命中任何切片，请降低相似度阈值、调整切分参数或更换查询关键词。',
            cite: null,
            status: 'hallucination',
            reason: '召回列表为空'
          }
        ]
      };
    }

    const qTerms = Array.from(new Set(tokenize(query).filter(t => t.length >= 2)));
    const sentences = [];

    for (const item of pipelineResult.selected.slice(0, 3)) {
      // Safari <= 16.3 compatible sentence splitting (avoids ES2018 regex lookbehind)
      const rawLines = item.chunk.text
        .replace(/([。！？!?])/g, '$1\n')
        .split(/\n+/)
        .map(s => s.trim())
        .filter(s => s.length >= 8 && !/^【章节：/.test(s) && !/^\|?[\s:-]+\|/.test(s));

      // Pick the 1-2 most query-relevant sentences inside each selected chunk
      const rankedLines = rawLines.map(line => {
        const lower = line.toLowerCase();
        const hits = qTerms.filter(t => lower.includes(t)).length;
        return { line, score: hits + (line.includes('|') ? 0.4 : 0) };
      }).sort((a, b) => b.score - a.score);

      const best = rankedLines[0]?.line || item.chunk.text.slice(0, 120);
      sentences.push({
        text: best.length > 160 ? best.slice(0, 160) + '…' : best,
        cite: item.chunk.id,
        score: item.finalScore,
        status: item.finalScore >= 0.35 ? 'grounded' : 'warn'
      });
    }

    return { refused: false, sentences };
  }

  /**
   * Export production-ready code / config matching current tuning parameters
   */
  function generateExportCode(opts, format) {
    const chunkSize = opts.chunkSize !== undefined ? Number(opts.chunkSize) : 260;
    const overlap = opts.overlap !== undefined ? Number(opts.overlap) : 40;
    const alpha = (opts.hybridAlpha !== undefined ? Number(opts.hybridAlpha) : 0).toFixed(2);
    const vecWeight = (1 - (opts.hybridAlpha !== undefined ? Number(opts.hybridAlpha) : 0)).toFixed(2);
    const topK = opts.topK !== undefined ? Number(opts.topK) : 3;
    const minScore = (opts.minScore !== undefined ? Number(opts.minScore) : 0).toFixed(2);
    const useRerank = !!opts.useRerank;
    const useRewrite = !!opts.useQueryRewrite;
    const useAgentic = !!opts.useAgentic;
    const refusalGate = !!opts.refusalGate;

    if (format === 'langchain') {
      const splitterCode = opts.strategy === 'markdown'
        ? `from langchain_text_splitters import MarkdownHeaderTextSplitter, RecursiveCharacterTextSplitter

headers = [("#", "h1"), ("##", "h2"), ("###", "h3")]
md_splitter = MarkdownHeaderTextSplitter(headers_to_split_on=headers, strip_headers=False)
text_splitter = RecursiveCharacterTextSplitter(
    chunk_size=${chunkSize}, chunk_overlap=${overlap},
    separators=["\\n\\n", "\\n", "。", "！", "？", "；", " "]
)`
        : `from langchain_text_splitters import RecursiveCharacterTextSplitter

text_splitter = RecursiveCharacterTextSplitter(
    chunk_size=${chunkSize},
    chunk_overlap=${overlap},
    separators=${opts.strategy === 'fixed' ? '[""]' : '["\\n\\n", "\\n", "。", "！", "？", "；"]'}
)`;

      return `# RAG Clinic 导出配置 · LangChain 生产级检索管线
# 策略: ${strategyLabel(opts.strategy)} | BM25权重=${alpha} | Rerank=${useRerank} | Agentic=${useAgentic}

${splitterCode}

from langchain_community.retrievers import BM25Retriever
from langchain.retrievers import EnsembleRetriever

# 1. 双路混合检索 (BM25 + Dense Vector Weighted RRF Fusion)
# 注：LangChain EnsembleRetriever 内部采用加权倒数排名融合 (Weighted RRF, c=60)
bm25_retriever = BM25Retriever.from_documents(chunks)
bm25_retriever.k = ${Math.max(topK * 2, 6)}
vector_retriever = vectorstore.as_retriever(search_kwargs={"k": ${Math.max(topK * 2, 6)}})

hybrid_retriever = EnsembleRetriever(
    retrievers=[bm25_retriever, vector_retriever],
    weights=[${alpha}, ${vecWeight}],  # [BM25, Vector]
)

${useRerank ? `# 2. Cross-Encoder 精排（剔除旧规与弱相关噪声）
from langchain.retrievers import ContextualCompressionRetriever
from langchain.retrievers.document_compressors import CrossEncoderReranker
from langchain_community.cross_encoders import HuggingFaceCrossEncoder

reranker = CrossEncoderReranker(
    model=HuggingFaceCrossEncoder(model_name="BAAI/bge-reranker-v2-m3"),
    top_n=${topK}
)
final_retriever = ContextualCompressionRetriever(
    base_compressor=reranker, base_retriever=hybrid_retriever
)` : `# 2. 直接截断 Top-${topK}（建议生产环境开启 bge-reranker-v2-m3 精排）
final_retriever = hybrid_retriever`}

def query_rag(user_query: str):
    ${useRewrite ? '# Query 改写：补全上下文指代与专业词元\n    rewritten = llm.invoke(f"改写为独立检索查询：{user_query}").content' : 'rewritten = user_query'}
    docs = final_retriever.invoke(rewritten)[:${topK}]
    ${refusalGate ? `# 置信度拒答门控（低于 ${minScore} 直接拒答防幻觉）
    valid_docs = [d for d in docs if d.metadata.get("relevance_score", 1.0) >= ${minScore}]
    if not valid_docs:
        return {"refused": True, "answer": "知识库中未检索到足够依据，已触发安全拒答。"}` : 'valid_docs = docs'}
    ${useAgentic ? '# Agentic 自检循环：若证据未覆盖子问题则拆解补检索\n    # sub_queries = planner_llm.decompose(rewritten) -> merge_unique(docs)' : ''}
    return synthesize_with_citations(user_query, valid_docs)
`;
    }

    if (format === 'llamaindex') {
      return `# RAG Clinic 导出配置 · LlamaIndex 生产级检索管线
from llama_index.core.node_parser import ${opts.strategy === 'markdown' ? 'MarkdownNodeParser' : 'SentenceSplitter'}
from llama_index.core.retrievers import QueryFusionRetriever
from llama_index.retrievers.bm25 import BM25Retriever
from llama_index.core.postprocessor import SimilarityPostprocessor${useRerank ? ', SentenceTransformerRerank' : ''}

node_parser = ${opts.strategy === 'markdown'
        ? 'MarkdownNodeParser(include_metadata=True)'
        : `SentenceSplitter(chunk_size=${chunkSize}, chunk_overlap=${overlap})`}

bm25_retriever = BM25Retriever.from_defaults(nodes=nodes, similarity_top_k=${Math.max(topK * 2, 6)})
vector_retriever = index.as_retriever(similarity_top_k=${Math.max(topK * 2, 6)})

retriever = QueryFusionRetriever(
    retrievers=[bm25_retriever, vector_retriever],
    retriever_weights=[${alpha}, ${vecWeight}],
    mode="reciprocal_rerank",
    similarity_top_k=${Math.max(topK * 2, 6)},
    num_queries=${useAgentic ? 3 : (useRewrite ? 2 : 1)},
)

postprocessors = [
    ${useRerank ? `SentenceTransformerRerank(model="BAAI/bge-reranker-v2-m3", top_n=${topK}),` : ''}
    SimilarityPostprocessor(similarity_cutoff=${minScore}),
]

# Groundedness Gate: ${refusalGate ? 'ENABLED (空召回即安全拒答)' : 'DISABLED'}
`;
    }

    // WeKnora-style Enterprise Knowledge Base JSON Profile
    return JSON.stringify({
      schema: 'rag-clinic/kb-profile/v1',
      mapping_note: '通用企业级 RAG 参考配置模板（各字段可按需映射至 WeKnora / Dify / RAGFlow / FastGPT 检索参数）',
      chunking: {
        strategy: opts.strategy,
        chunk_size: chunkSize,
        chunk_overlap: overlap,
        preserve_markdown_tables: opts.strategy === 'markdown' || opts.strategy === 'semantic',
        inject_heading_breadcrumb: opts.strategy === 'markdown'
      },
      retrieval: {
        mode: Number(alpha) === 0 ? 'vector_only' : Number(alpha) === 1 ? 'bm25_only' : 'hybrid_rrf',
        bm25_weight: Number(alpha),
        vector_weight: Number(vecWeight),
        top_k: topK,
        score_threshold: Number(minScore)
      },
      rerank: {
        enabled: useRerank,
        model: 'BAAI/bge-reranker-v2-m3',
        prefer_active_version: true
      },
      agentic: {
        query_rewrite: useRewrite,
        multi_hop_self_critique: useAgentic,
        max_iterations: useAgentic ? 2 : 1
      },
      guardrails: {
        groundedness_refusal_gate: refusalGate,
        require_inline_citations: true,
        fallback_message: '未在知识库中检索到高置信度依据，请核实人工政策或补充文档。'
      }
    }, null, 2);
  }

  global.RAGClinicEngine = {
    tokenize,
    estimateTokens,
    chunkCorpus,
    summarizeChunkHealth,
    retrieve,
    runPipeline,
    evaluateCase,
    synthesizeWorkshopAnswer,
    generateExportCode,
    strategyLabel
  };
})(window);
