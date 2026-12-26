/**
 * RAG Clinic Interactive Application Controller
 * Connects the real client-side RAG engine to 3 modes:
 * 1) Case Clinic (5 interactive enterprise RAG failure investigations)
 * 2) Free Workshop (paste/upload own Markdown + real-time A/B diff + code export)
 * 3) Agentic Trace Lab (step-by-step animated Naive RAG vs Agentic RAG comparison)
 */
(function (global) {
  'use strict';

  const Engine = global.RAGClinicEngine;
  const Data = global.RAGClinicCases;

  // Reference solutions for the "一键参考解" button (so judges & curious readers can verify quickly)
  const REFERENCE_FIXES = {
    'case-01': {
      strategy: 'markdown', chunkSize: 320, overlap: 40, hybridAlpha: 0.45,
      useRerank: true, topK: 3, minScore: 0.15, useQueryRewrite: false, useAgentic: false, refusalGate: false
    },
    'case-02': {
      strategy: 'markdown', chunkSize: 280, overlap: 30, hybridAlpha: 0.60,
      useRerank: true, topK: 2, minScore: 0.15, useQueryRewrite: false, useAgentic: false, refusalGate: false
    },
    'case-03': {
      strategy: 'markdown', chunkSize: 280, overlap: 20, hybridAlpha: 0.45,
      useRerank: true, topK: 2, minScore: 0.20, useQueryRewrite: false, useAgentic: false, refusalGate: false
    },
    'case-04': {
      strategy: 'markdown', chunkSize: 280, overlap: 20, hybridAlpha: 0.45,
      useRerank: true, topK: 2, minScore: 0.15, useQueryRewrite: true, useAgentic: true, refusalGate: false
    },
    'case-05': {
      strategy: 'markdown', chunkSize: 280, overlap: 20, hybridAlpha: 0.45,
      useRerank: true, topK: 3, minScore: 0.55, useQueryRewrite: false, useAgentic: false, refusalGate: true
    }
  };

  const state = {
    activeTab: 'clinic',
    activeCaseIndex: 0,
    activeSubTab: 'ranking',
    solvedCases: new Set(),
    clinicParams: {},
    wsParams: {
      strategy: 'markdown',
      chunkSize: 280,
      overlap: 40,
      hybridAlpha: 0.5,
      useRerank: true,
      topK: 3,
      minScore: 0.25,
      useQueryRewrite: false,
      useAgentic: false,
      refusalGate: true
    },
    exportFormat: 'langchain',
    exportSource: 'clinic',
    byok: {
      baseUrl: 'https://openrouter.ai/api/v1',
      model: 'deepseek/deepseek-chat',
      apiKey: ''
    },
    agenticTimer: null,
    agenticVisibleSteps: 0,
    lastClinicResult: null,
    lastWsResult: null,
    wsDebounceTimer: null,
    wsChunkCache: { key: '', chunks: null },
    lastFocusedBeforeModal: null
  };

  const MAX_WORKSHOP_CHARS = 30000;

  const $ = (id) => document.getElementById(id);

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function highlightTerms(text, terms) {
    let safe = escapeHtml(text);
    if (!terms || !terms.length) return safe;
    const sorted = [...terms]
      .filter(t => t && t.length >= 2)
      .sort((a, b) => b.length - a.length)
      .slice(0, 10);
    for (const term of sorted) {
      const escaped = escapeHtml(term).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      try {
        safe = safe.replace(new RegExp(`(${escaped})`, 'gi'), '<mark>$1</mark>');
      } catch (_) {}
    }
    return safe;
  }

  function getRankTitle(solvedCount) {
    if (solvedCount >= 5) return '首席 RAG 架构师（全破通关）';
    if (solvedCount >= 4) return '资深 RAG 破案专家';
    if (solvedCount >= 2) return '进阶检索调优师';
    if (solvedCount >= 1) return '初级故障诊断员';
    return '见习排查员';
  }

  // ==================== INIT ====================
  function init() {
    loadSavedProgress();
    bindNavigation();
    bindClinicControls();
    bindWorkshopControls();
    bindAgenticControls();
    bindModals();

    renderCasePills();
    selectCase(0);
    initWorkshop();
    renderAgenticLab(true);
  }

  function loadSavedProgress() {
    try {
      const saved = JSON.parse(localStorage.getItem('rag_clinic_solved_v1') || '[]');
      if (Array.isArray(saved)) {
        saved.forEach(id => state.solvedCases.add(id));
      }
    } catch (_) {}
  }

  function saveProgress() {
    try {
      localStorage.setItem('rag_clinic_solved_v1', JSON.stringify(Array.from(state.solvedCases)));
    } catch (_) {}
  }

  // ==================== NAVIGATION ====================
  function bindNavigation() {
    document.querySelectorAll('.nav-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab;
        state.activeTab = tab;
        document.querySelectorAll('.nav-tab').forEach(b => {
          b.classList.toggle('active', b === btn);
          b.setAttribute('aria-selected', b === btn ? 'true' : 'false');
        });
        document.querySelectorAll('.tab-panel').forEach(panel => {
          panel.hidden = panel.id !== `tab-${tab}`;
        });
        if (tab === 'workshop') runWorkshop();
        if (tab === 'agentic') renderAgenticLab(false);
      });
    });

    document.querySelectorAll('.subtab').forEach(btn => {
      btn.addEventListener('click', () => {
        setInspectorSubTab(btn.dataset.subtab);
      });
    });
  }

  function setInspectorSubTab(subtab) {
    state.activeSubTab = subtab;
    document.querySelectorAll('.subtab').forEach(b => {
      const isActive = b.dataset.subtab === subtab;
      b.classList.toggle('active', isActive);
      b.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });
    document.querySelectorAll('.subtab-body').forEach(el => {
      el.classList.toggle('active', el.id === `sub-${subtab}`);
    });
  }

  // ==================== TAB 1: CASE CLINIC ====================
  function renderCasePills() {
    const wrap = $('casePills');
    wrap.innerHTML = Data.CASES.map((c, i) => {
      const solved = state.solvedCases.has(c.id);
      const active = i === state.activeCaseIndex;
      return `
        <button class="case-pill ${active ? 'active' : ''} ${solved ? 'solved' : ''}" data-idx="${i}">
          <div class="case-pill-top">
            <span>案卷 ${c.number}</span>
            <span>${solved ? '✅ 已破案' : '🔍 待诊断'}</span>
          </div>
          <div class="case-pill-title">${escapeHtml(c.title)}</div>
          <div class="case-pill-tag">${escapeHtml(c.tag)} · ${escapeHtml(c.difficulty)}</div>
        </button>
      `;
    }).join('');

    wrap.querySelectorAll('.case-pill').forEach(btn => {
      btn.addEventListener('click', () => selectCase(Number(btn.dataset.idx)));
    });

    const count = state.solvedCases.size;
    $('solvedCounter').textContent = `${count}/${Data.CASES.length}`;
    $('rankBadge').textContent = `段位：${getRankTitle(count)}`;
  }

  function selectCase(idx) {
    state.activeCaseIndex = idx;
    const c = Data.CASES[idx];
    state.clinicParams = { ...c.badParams };

    $('caseTag').textContent = c.tag;
    $('caseDiff').textContent = c.difficulty;
    $('caseHook').textContent = c.zhihuHook;
    $('caseQuery').textContent = c.userQuery;
    if (c.conversationContext) {
      $('caseContext').textContent = c.conversationContext;
      $('caseContext').hidden = false;
    } else {
      $('caseContext').hidden = true;
    }
    $('hintText').textContent = c.hint;
    $('hintDrawer').hidden = true;
    $('caseByokOutput').hidden = true;

    syncClinicControlsUI();
    renderCasePills();
    runClinicEvaluation();
  }

  function syncClinicControlsUI() {
    const p = state.clinicParams;
    document.querySelectorAll('#clinicStrategyGroup .seg-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.val === p.strategy);
    });
    $('ctrlChunkSize').value = p.chunkSize;
    $('valChunkSize').textContent = `${p.chunkSize} 字`;
    $('ctrlOverlap').value = p.overlap;
    $('valOverlap').textContent = `${p.overlap} 字`;

    const alphaPct = Math.round(p.hybridAlpha * 100);
    $('ctrlHybrid').value = alphaPct;
    $('valHybrid').textContent = `${alphaPct}% BM25 / ${100 - alphaPct}% 向量`;

    $('ctrlTopK').value = p.topK;
    $('valTopK').textContent = `Top-${p.topK}`;

    $('ctrlRerank').checked = !!p.useRerank;
    $('ctrlRewrite').checked = !!p.useQueryRewrite;
    $('ctrlAgentic').checked = !!p.useAgentic;
    $('ctrlRefusal').checked = !!p.refusalGate;

    const minPct = Math.round(p.minScore * 100);
    $('ctrlMinScore').value = minPct;
    $('valMinScore').textContent = p.minScore.toFixed(2);
  }

  function bindClinicControls() {
    document.querySelectorAll('#clinicStrategyGroup .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.clinicParams.strategy = btn.dataset.val;
        syncClinicControlsUI();
        runClinicEvaluation();
      });
    });

    $('ctrlChunkSize').addEventListener('input', (e) => {
      state.clinicParams.chunkSize = Number(e.target.value);
      syncClinicControlsUI();
      runClinicEvaluation();
    });

    $('ctrlOverlap').addEventListener('input', (e) => {
      state.clinicParams.overlap = Number(e.target.value);
      syncClinicControlsUI();
      runClinicEvaluation();
    });

    $('ctrlHybrid').addEventListener('input', (e) => {
      state.clinicParams.hybridAlpha = Number(e.target.value) / 100;
      syncClinicControlsUI();
      runClinicEvaluation();
    });

    $('ctrlTopK').addEventListener('input', (e) => {
      state.clinicParams.topK = Number(e.target.value);
      syncClinicControlsUI();
      runClinicEvaluation();
    });

    $('ctrlRerank').addEventListener('change', (e) => {
      state.clinicParams.useRerank = e.target.checked;
      runClinicEvaluation();
    });

    $('ctrlRewrite').addEventListener('change', (e) => {
      state.clinicParams.useQueryRewrite = e.target.checked;
      runClinicEvaluation();
    });

    $('ctrlAgentic').addEventListener('change', (e) => {
      state.clinicParams.useAgentic = e.target.checked;
      runClinicEvaluation();
    });

    $('ctrlRefusal').addEventListener('change', (e) => {
      state.clinicParams.refusalGate = e.target.checked;
      runClinicEvaluation();
    });

    $('ctrlMinScore').addEventListener('input', (e) => {
      state.clinicParams.minScore = Number(e.target.value) / 100;
      syncClinicControlsUI();
      runClinicEvaluation();
    });

    $('btnResetCase').addEventListener('click', () => {
      const c = Data.CASES[state.activeCaseIndex];
      state.clinicParams = { ...c.badParams };
      syncClinicControlsUI();
      runClinicEvaluation();
    });

    $('btnToggleHint').addEventListener('click', () => {
      $('hintDrawer').hidden = !$('hintDrawer').hidden;
    });

    $('btnApplyFix').addEventListener('click', () => {
      const c = Data.CASES[state.activeCaseIndex];
      const fix = REFERENCE_FIXES[c.id];
      if (fix) {
        state.clinicParams = { ...fix };
        syncClinicControlsUI();
        runClinicEvaluation();
      }
    });

    $('btnNextCase').addEventListener('click', () => {
      const next = (state.activeCaseIndex + 1) % Data.CASES.length;
      selectCase(next);
    });

    $('btnRunByokCase').addEventListener('click', () => {
      const c = Data.CASES[state.activeCaseIndex];
      if (state.lastClinicResult) {
        runByokGeneration(c.userQuery, state.lastClinicResult.selected, $('caseByokOutput'));
      }
    });
  }

  function runClinicEvaluation() {
    const c = Data.CASES[state.activeCaseIndex];
    const opts = {
      ...state.clinicParams,
      conversationContext: c.conversationContext || '',
      rewriteHint: c.rewriteHint || '',
      agentSubQueries: c.agentSubQueries || []
    };

    const result = Engine.runPipeline(c.docs, c.userQuery, opts);
    const evalRes = Engine.evaluateCase(c, result, opts);
    state.lastClinicResult = result;

    if (evalRes.passed && !state.solvedCases.has(c.id)) {
      state.solvedCases.add(c.id);
      saveProgress();
      renderCasePills();
    }

    // Update KPI strip
    const pill = $('caseStatusPill');
    pill.textContent = evalRes.passed ? '✅ 已破案结案' : '❌ 故障复现中';
    pill.className = `status-pill ${evalRes.passed ? 'status-pass' : 'status-fail'}`;

    const setKpi = (id, text, cls) => {
      const el = $(id);
      el.textContent = text;
      el.className = `kpi-val ${cls}`;
    };

    if (evalRes.isRefusalCase) {
      $('kpiRecallLabel').textContent = '拒答护栏';
      setKpi('kpiRecall', evalRes.recallDisplay, evalRes.passed ? 'good' : 'bad');
    } else {
      $('kpiRecallLabel').textContent = '关键召回';
      setKpi('kpiRecall', `${evalRes.recall}%`, evalRes.recall >= 100 ? 'good' : evalRes.recall >= 50 ? 'warn' : 'bad');
    }
    setKpi('kpiFaith', `${evalRes.faithfulness}%`, evalRes.faithfulness >= 85 ? 'good' : evalRes.faithfulness >= 50 ? 'warn' : 'bad');
    setKpi('kpiHealth', `${result.health.score}/100`, result.health.score >= 85 ? 'good' : result.health.score >= 60 ? 'warn' : 'bad');
    setKpi('kpiHalluc', evalRes.hallucination ? '存在风险' : '零幻觉', evalRes.hallucination ? 'bad' : 'good');

    $('effectiveQueryBadge').textContent = result.effectiveQuery !== c.userQuery
      ? `已改写检索词 · 本地真算 ${result.localComputeMs}ms`
      : `${result.selected.length} 条切片入上下文 · 本地真算 ${result.localComputeMs}ms`;

    // Render Answer Sentences with clickable citations
    $('caseAnswerStream').innerHTML = evalRes.sentences.map(s => {
      const cls = s.status === 'grounded' ? 'ans-grounded' : s.status === 'warn' ? 'ans-warn' : 'ans-hallucination';
      const citeBtn = s.cite
        ? `<button type="button" class="cite-chip" data-cite="${escapeHtml(s.cite)}">引用 #${escapeHtml(s.cite)}</button>`
        : '';
      const reasonHtml = s.reason
        ? `<div class="ans-reason"><strong>故障归因：</strong>${escapeHtml(s.reason)}</div>`
        : '';
      return `<div class="ans-sentence ${cls}">${escapeHtml(s.text)}${citeBtn}${reasonHtml}</div>`;
    }).join('');

    $('caseAnswerStream').querySelectorAll('.cite-chip').forEach(btn => {
      btn.addEventListener('click', () => jumpToChunk(btn.dataset.cite));
    });

    // Diagnostics
    $('caseDiagList').innerHTML = evalRes.diagnostics.map(d =>
      `<div class="diag-item ${evalRes.passed ? 'diag-ok' : 'diag-err'}">${evalRes.passed ? '✅ ' : '🔧 '}${escapeHtml(d)}</div>`
    ).join('');

    // Principle Card
    if (evalRes.passed) {
      $('principleCard').hidden = false;
      $('principleHeadline').textContent = c.principleCard.headline;
      $('principleBody').textContent = c.principleCard.body;
      $('principleTakeaway').textContent = `💡 ${c.principleCard.takeaway}`;
      $('btnNextCase').textContent = state.activeCaseIndex < Data.CASES.length - 1
        ? `进入下一悬案（0${state.activeCaseIndex + 2}） →`
        : '回到案卷 01 复盘 →';
    } else {
      $('principleCard').hidden = true;
    }

    // Inspector Subtabs
    renderRankingRadar($('sub-ranking'), result);
    renderChunkAudit($('sub-chunks'), result.chunks);
    renderRawDocs($('sub-docs'), c.docs);
    renderTraceTimeline($('sub-trace'), result.trace, result.totalLatencyMs, result.totalTokens, result.localComputeMs);
  }

  function jumpToChunk(chunkId) {
    setInspectorSubTab('ranking');
    const card = document.querySelector(`#sub-ranking [data-chunk-id="${chunkId}"]`);
    if (card) {
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      card.classList.add('flash-highlight');
      setTimeout(() => card.classList.remove('flash-highlight'), 1400);
    }
  }

  function renderRankingRadar(container, result) {
    if (!result.allScored.length) {
      container.innerHTML = '<p class="muted-text">暂无切片结果。</p>';
      return;
    }
    container.innerHTML = `<div class="rank-list">${result.allScored.map(item => {
      const c = item.chunk;
      const isDeprecated = c.docStatus === 'deprecated';
      let shiftBadge = '';
      if (item.rankShift > 0) {
        shiftBadge = `<span class="rank-shift shift-up">Rerank ▲+${item.rankShift}</span>`;
      } else if (item.rankShift < 0) {
        shiftBadge = `<span class="rank-shift shift-down">Rerank ▼${item.rankShift}</span>`;
      }
      const statusBadge = item.selected
        ? '<span class="badge badge-success">已入选 Top-K</span>'
        : (!item.passedThreshold
          ? '<span class="badge badge-warn">低于阈值过滤</span>'
          : '<span class="badge badge-muted">未进入 Top-K</span>');
      const roundBadge = item.fromRound === 2
        ? '<span class="badge badge-zhihu">Agent 二次补捞</span>'
        : '';
      const depBadge = isDeprecated
        ? '<span class="badge badge-danger">已废止旧规</span>'
        : '';

      const bm25Pct = Math.round(item.bm25Score * 100);
      const semPct = Math.round(item.semScore * 100);
      const finalPct = Math.round(item.finalScore * 100);

      const notes = [
        ...(item.rerankNotes || []).map(n => `<span class="badge badge-outline">${escapeHtml(n)}</span>`),
        ...(c.health.issues || []).map(is => `<span class="issue-tag issue-${is.level}">${escapeHtml(is.label)}</span>`)
      ].join('');

      return `
        <div class="rank-card ${item.selected ? 'selected' : ''} ${isDeprecated ? 'deprecated-card' : ''}" data-chunk-id="${escapeHtml(c.id)}">
          <div class="rank-card-head">
            <div class="rank-left">
              <span class="rank-num">#${item.rankAfter}</span>
              <strong>${escapeHtml(c.id)}</strong>
              <span class="muted-small">${escapeHtml(c.docTitle)}</span>
              ${shiftBadge}
              ${roundBadge}
              ${depBadge}
            </div>
            <div>${statusBadge}</div>
          </div>
          <div class="score-bars">
            <div class="sbar-item">
              <div class="sbar-top"><span>BM25 词法</span><strong>${bm25Pct}%</strong></div>
              <div class="sbar-track"><div class="sbar-fill fill-bm25" style="width:${bm25Pct}%"></div></div>
            </div>
            <div class="sbar-item">
              <div class="sbar-top"><span title="浏览器端轻量概念簇+双字特征余弦模拟，免下载模型">语义向量(轻量模拟)</span><strong>${semPct}%</strong></div>
              <div class="sbar-track"><div class="sbar-fill fill-sem" style="width:${semPct}%"></div></div>
            </div>
            <div class="sbar-item">
              <div class="sbar-top"><span>综合终分</span><strong>${finalPct}%</strong></div>
              <div class="sbar-track"><div class="sbar-fill fill-final" style="width:${finalPct}%"></div></div>
            </div>
          </div>
          <div class="chunk-excerpt">${highlightTerms(c.text, item.matchedTerms)}</div>
          ${notes ? `<div class="meta-notes">${notes}</div>` : ''}
        </div>
      `;
    }).join('')}</div>`;
  }

  function renderChunkAudit(container, chunks) {
    container.innerHTML = `<div class="chunk-audit-grid">${chunks.map(c => {
      const h = c.health;
      const badgeCls = h.level === 'good' ? 'badge-success' : h.level === 'warn' ? 'badge-warn' : 'badge-danger';
      const badgeTxt = h.level === 'good' ? '结构健康' : h.level === 'warn' ? '轻度预警' : '结构破损';

      let bodyHtml = escapeHtml(c.text);
      if (c.overlapChars > 0 && c.overlapChars < c.text.length) {
        const head = escapeHtml(c.text.slice(0, c.overlapChars));
        const rest = escapeHtml(c.text.slice(c.overlapChars));
        bodyHtml = `<span class="overlap-mark" title="与上一块的 Overlap 重叠区">${head}</span>${rest}`;
      }

      const issuesHtml = h.issues.map(is =>
        `<span class="issue-tag issue-${is.level}">${escapeHtml(is.label)}</span>`
      ).join('');

      return `
        <div class="chunk-box health-${h.level}">
          <div class="chunk-box-head">
            <strong>${escapeHtml(c.id)} · ${c.chars}字 / ${c.tokens}tok</strong>
            <span class="badge ${badgeCls}">${badgeTxt}</span>
          </div>
          <div class="chunk-box-text">${bodyHtml}</div>
          ${issuesHtml ? `<div class="meta-notes">${issuesHtml}</div>` : ''}
        </div>
      `;
    }).join('')}</div>`;
  }

  function renderRawDocs(container, docs) {
    container.innerHTML = docs.map(d => `
      <div class="doc-card">
        <div class="doc-card-head">
          <strong>${escapeHtml(d.title)}</strong>
          <span class="badge ${d.status === 'deprecated' ? 'badge-danger' : 'badge-success'}">
            ${d.status === 'deprecated' ? '已废止旧版' : '现行有效'} · ${d.year || 2026}
          </span>
        </div>
        <pre>${escapeHtml(d.text)}</pre>
      </div>
    `).join('');
  }

  function renderTraceTimeline(container, trace, totalMs, totalTokens, localComputeMs) {
    container.innerHTML = `
      <div class="trace-timeline">
        ${trace.map(step => `
          <div class="trace-step step-${step.status}">
            <div class="trace-idx">${step.step}</div>
            <div>
              <div class="trace-title">[${escapeHtml(step.stage)}] ${escapeHtml(step.title)}</div>
              <div class="trace-detail">${escapeHtml(step.detail)}</div>
            </div>
            <div class="trace-cost">~${step.latencyMs}ms*<br/>~${step.tokens} tok</div>
          </div>
        `).join('')}
      </div>
      <div class="diag-item" style="margin-top:10px;">
        <strong>链路统计：</strong>浏览器本地真算实测 <code>${localComputeMs || 0.5} ms</code> ｜ *线上含 LLM/Rerank 典型延迟估算 <code>~${totalMs} ms</code> · Token 估算 <code>~${totalTokens} tok</code>（模拟参考值）
      </div>
    `;
  }

  // ==================== TAB 2: FREE WORKSHOP ====================
  function initWorkshop() {
    const tplWrap = $('workshopTemplates');
    tplWrap.innerHTML = Data.WORKSHOP_TEMPLATES.map((t, i) =>
      `<button type="button" class="btn btn-xs btn-ghost" data-tpl="${i}">${escapeHtml(t.name)}</button>`
    ).join('');

    tplWrap.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', () => {
        const tpl = Data.WORKSHOP_TEMPLATES[Number(btn.dataset.tpl)];
        $('wsDocInput').value = tpl.text;
        $('wsQueryInput').value = tpl.sampleQuery;
        runWorkshop();
      });
    });

    // Load first template by default
    const first = Data.WORKSHOP_TEMPLATES[0];
    $('wsDocInput').value = first.text;
    $('wsQueryInput').value = first.sampleQuery;
    runWorkshop();
  }

  function bindWorkshopControls() {
    const rerunImmediate = () => runWorkshop();
    const rerunDebounced = () => {
      if (state.wsDebounceTimer) clearTimeout(state.wsDebounceTimer);
      state.wsDebounceTimer = setTimeout(() => runWorkshop(), 220);
    };
    $('wsDocInput').addEventListener('input', rerunDebounced);
    $('wsQueryInput').addEventListener('input', rerunDebounced);

    $('workshopFileInput').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        $('wsDocInput').value = String(reader.result || '').slice(0, MAX_WORKSHOP_CHARS);
        rerunImmediate();
      };
      reader.readAsText(file, 'utf-8');
      e.target.value = '';
    });

    document.querySelectorAll('#wsStrategyGroup .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.wsParams.strategy = btn.dataset.val;
        document.querySelectorAll('#wsStrategyGroup .seg-btn').forEach(b =>
          b.classList.toggle('active', b === btn)
        );
        rerunImmediate();
      });
    });

    $('wsCtrlSize').addEventListener('input', (e) => {
      state.wsParams.chunkSize = Number(e.target.value);
      $('wsValSize').textContent = `${state.wsParams.chunkSize} 字`;
      rerunImmediate();
    });

    $('wsCtrlOverlap').addEventListener('input', (e) => {
      state.wsParams.overlap = Number(e.target.value);
      $('wsValOverlap').textContent = `${state.wsParams.overlap} 字`;
      rerunImmediate();
    });

    $('wsCtrlHybrid').addEventListener('input', (e) => {
      state.wsParams.hybridAlpha = Number(e.target.value) / 100;
      $('wsValHybrid').textContent = `${e.target.value}%`;
      rerunImmediate();
    });

    const updateTopKLabel = () => {
      state.wsParams.topK = Number($('wsCtrlTopK').value);
      state.wsParams.minScore = Number($('wsCtrlMinScore').value) / 100;
      $('wsValTopK').textContent = `K=${state.wsParams.topK} · ≥${state.wsParams.minScore.toFixed(2)}`;
      rerunImmediate();
    };
    $('wsCtrlTopK').addEventListener('input', updateTopKLabel);
    $('wsCtrlMinScore').addEventListener('input', updateTopKLabel);

    $('wsCtrlRerank').addEventListener('change', (e) => {
      state.wsParams.useRerank = e.target.checked;
      rerunImmediate();
    });
    $('wsCtrlAgentic').addEventListener('change', (e) => {
      state.wsParams.useAgentic = e.target.checked;
      rerunImmediate();
    });
    $('wsCtrlRefusal').addEventListener('change', (e) => {
      state.wsParams.refusalGate = e.target.checked;
      rerunImmediate();
    });

    $('wsExportQuickBtn').addEventListener('click', () => {
      openExportModal('workshop');
    });

    $('btnRunByokWorkshop').addEventListener('click', () => {
      if (state.lastWsResult) {
        runByokGeneration($('wsQueryInput').value.trim(), state.lastWsResult.selected, $('wsByokOutput'));
      }
    });
  }

  function runWorkshop() {
    let rawText = $('wsDocInput').value.trim();
    let truncatedNote = '';
    if (rawText.length > MAX_WORKSHOP_CHARS) {
      rawText = rawText.slice(0, MAX_WORKSHOP_CHARS);
      $('wsDocInput').value = rawText;
      truncatedNote = '（已截断至 30,000 字上限）';
    }
    const query = $('wsQueryInput').value.trim() || '核心规则是什么？';
    $('wsDocStats').textContent = `${rawText.length} 字 · ~${Engine.estimateTokens(rawText)} tok${truncatedNote}`;

    if (!rawText) {
      $('wsAbGrid').innerHTML = '<p class="muted-text">请在左侧粘贴文档内容或点击上方样例。</p>';
      $('wsAnswerPreview').innerHTML = '';
      $('wsChunkGrid').innerHTML = '';
      return;
    }

    const docs = [{ id: 'user-doc', title: '我的知识库文档', status: 'active', year: 2026, text: rawText }];

    // Cache chunking output so typing query never re-chunks the whole document
    const cacheKey = `${rawText.length}|${rawText.slice(0, 64)}|${rawText.slice(-64)}|${state.wsParams.strategy}|${state.wsParams.chunkSize}|${state.wsParams.overlap}`;
    let cachedChunks = null;
    if (state.wsChunkCache.key === cacheKey && state.wsChunkCache.chunks) {
      cachedChunks = state.wsChunkCache.chunks;
    } else {
      cachedChunks = Engine.chunkCorpus(docs, state.wsParams);
      state.wsChunkCache = { key: cacheKey, chunks: cachedChunks };
    }

    // Baseline: Naive Fixed-140, 0 overlap, pure vector, no rerank
    const baselineOpts = {
      strategy: 'fixed', chunkSize: 140, overlap: 0, hybridAlpha: 0,
      useRerank: false, topK: state.wsParams.topK, minScore: 0.05,
      useQueryRewrite: false, useAgentic: false, refusalGate: false
    };
    const baseRes = Engine.runPipeline(docs, query, baselineOpts);
    const tunedRes = Engine.runPipeline(docs, query, { ...state.wsParams, _cachedChunks: cachedChunks });
    state.lastWsResult = tunedRes;

    const renderAbCol = (title, res, isTuned) => `
      <div class="ab-col ${isTuned ? 'ab-tuned' : ''}">
        <div class="ab-col-title">
          <span>${title}</span>
          <span class="badge ${isTuned ? 'badge-zhihu' : 'badge-muted'}">${isTuned ? Engine.strategyLabel(state.wsParams.strategy) : '固定140字·纯向量'}</span>
        </div>
        <div class="ab-kpi-row">
          <div class="ab-mini-kpi"><span>切片健康</span><strong>${res.health.score}/100</strong></div>
          <div class="ab-mini-kpi"><span>Top-1 得分</span><strong>${(res.topScore * 100).toFixed(0)}%</strong></div>
          <div class="ab-mini-kpi"><span>召回/本地算分</span><strong>${res.selected.length}条/${res.localComputeMs}ms</strong></div>
        </div>
        ${res.selected.length ? res.selected.slice(0, 3).map(item => `
          <div class="ab-hit">
            <div style="display:flex;justify-content:space-between;margin-bottom:4px;">
              <strong>#${item.rankAfter} ${escapeHtml(item.chunk.id)}</strong>
              <span class="badge ${item.finalScore >= 0.45 ? 'badge-success' : 'badge-warn'}">${(item.finalScore * 100).toFixed(0)}%</span>
            </div>
            <div class="muted-small" style="white-space:pre-wrap;">${highlightTerms(item.chunk.text.slice(0, 140) + (item.chunk.text.length > 140 ? '…' : ''), item.matchedTerms)}</div>
          </div>
        `).join('') : '<div class="ab-hit muted-small">触发拒答或无切片通过阈值</div>'}
      </div>
    `;

    $('wsAbGrid').innerHTML =
      renderAbCol('对照组 A：朴素默认 RAG', baseRes, false) +
      renderAbCol('实验组 B：你的调优配置', tunedRes, true);

    // Extractive Grounded Synthesis
    const synth = Engine.synthesizeWorkshopAnswer(tunedRes, query);
    $('wsAnswerPreview').innerHTML = synth.sentences.map(s => {
      const cls = s.status === 'grounded' ? 'ans-grounded' : s.status === 'warn' ? 'ans-warn' : 'ans-hallucination';
      const cite = s.cite ? `<span class="cite-chip">依据 #${escapeHtml(s.cite)}</span>` : '';
      return `<div class="ans-sentence ${cls}">${escapeHtml(s.text)}${cite}</div>`;
    }).join('');

    // Chunk Health Visualizer
    $('wsHealthPills').innerHTML = `
      <span class="badge badge-outline">共 ${tunedRes.chunks.length} 块</span>
      <span class="badge badge-success">健康 ${tunedRes.health.good}</span>
      <span class="badge badge-warn">预警 ${tunedRes.health.warn}</span>
      <span class="badge badge-danger">破损 ${tunedRes.health.error}</span>
    `;
    renderChunkAudit($('wsChunkGrid'), tunedRes.chunks);
  }

  // ==================== TAB 3: AGENTIC TRACE LAB ====================
  function bindAgenticControls() {
    $('btnPlayAgentic').addEventListener('click', () => playAgenticAnimation());
    $('btnShowAllAgentic').addEventListener('click', () => {
      clearAgenticTimer();
      renderAgenticLab(true);
    });
    $('btnResetAgentic').addEventListener('click', () => {
      clearAgenticTimer();
      state.agenticVisibleSteps = 0;
      renderAgenticLab(false);
    });
  }

  function clearAgenticTimer() {
    if (state.agenticTimer) {
      clearInterval(state.agenticTimer);
      state.agenticTimer = null;
    }
  }

  function getAgenticRuns() {
    const case04 = Data.CASES[3];
    const naiveRes = Engine.runPipeline(case04.docs, case04.userQuery, {
      strategy: 'markdown', chunkSize: 280, overlap: 20, hybridAlpha: 0.45,
      useRerank: true, topK: 2, minScore: 0.15, useQueryRewrite: false, useAgentic: false, refusalGate: false
    });
    const agenticRes = Engine.runPipeline(case04.docs, case04.userQuery, {
      strategy: 'markdown', chunkSize: 280, overlap: 20, hybridAlpha: 0.45,
      useRerank: true, topK: 2, minScore: 0.15, useQueryRewrite: true, useAgentic: true, refusalGate: false,
      conversationContext: case04.conversationContext,
      rewriteHint: case04.rewriteHint,
      agentSubQueries: case04.agentSubQueries
    });
    return {
      case04,
      naiveRes,
      agenticRes,
      naiveEval: Engine.evaluateCase(case04, naiveRes, { useRerank: true, minScore: 0.15 }),
      agenticEval: Engine.evaluateCase(case04, agenticRes, { useRerank: true, minScore: 0.15 })
    };
  }

  function playAgenticAnimation() {
    clearAgenticTimer();
    const { naiveRes, agenticRes } = getAgenticRuns();
    const maxSteps = Math.max(naiveRes.trace.length, agenticRes.trace.length);
    state.agenticVisibleSteps = 1;
    renderAgenticLab(false);

    state.agenticTimer = setInterval(() => {
      state.agenticVisibleSteps++;
      renderAgenticLab(false);
      if (state.agenticVisibleSteps >= maxSteps) {
        clearAgenticTimer();
      }
    }, 650);
  }

  function renderAgenticLab(showAll) {
    const { naiveRes, agenticRes, naiveEval, agenticEval } = getAgenticRuns();
    const maxSteps = Math.max(naiveRes.trace.length, agenticRes.trace.length);
    const limit = showAll ? maxSteps : (state.agenticVisibleSteps || maxSteps);

    const renderCol = (res, ev, metricsEl, traceEl, factEl, verdictEl, isAgentic) => {
      const steps = res.trace.slice(0, limit);
      const done = limit >= res.trace.length;

      verdictEl.textContent = done
        ? (ev.passed ? '✅ 双条件完整命中' : `❌ 漏召回（仅 ${ev.recall}%）`)
        : '推演中...';
      verdictEl.className = `badge ${done ? (ev.passed ? 'badge-success' : 'badge-danger') : 'badge-outline'}`;

      metricsEl.innerHTML = `
        <div class="kpi-item"><span class="kpi-label">关键证据召回</span><strong class="kpi-val ${ev.recall === 100 ? 'good' : 'bad'}">${ev.recall}%</strong></div>
        <div class="kpi-item"><span class="kpi-label">预估线上延迟*</span><strong class="kpi-val">~${res.totalLatencyMs} ms</strong></div>
        <div class="kpi-item"><span class="kpi-label">估算 Token*</span><strong class="kpi-val">~${res.totalTokens} tok</strong></div>
      `;

      traceEl.innerHTML = steps.map(step => `
        <div class="trace-step step-${step.status}">
          <div class="trace-idx">${step.step}</div>
          <div>
            <div class="trace-title">[${escapeHtml(step.stage)}] ${escapeHtml(step.title)}</div>
            <div class="trace-detail">${escapeHtml(step.detail)}</div>
          </div>
          <div class="trace-cost">~${step.latencyMs}ms*<br/>~${step.tokens} tok</div>
        </div>
      `).join('');

      if (done) {
        const hitLabels = new Set((ev.hitFacts || []).map(h => h.fact.label));
        const allFacts = Data.CASES[3].requiredFacts;
        factEl.innerHTML = allFacts.map(f => {
          const ok = hitLabels.has(f.label);
          return `<div class="diag-item ${ok ? 'diag-ok' : 'diag-err'}">${ok ? '✅ 已命中' : '❌ 漏召回'}：${escapeHtml(f.label)}</div>`;
        }).join('');
      } else {
        factEl.innerHTML = `<div class="diag-item">${isAgentic ? 'Agent 正在执行自检循环...' : '单轮检索执行中...'}</div>`;
      }
    };

    renderCol(naiveRes, naiveEval, $('naiveMetrics'), $('naiveTraceList'), $('naiveFactCheck'), $('naiveVerdict'), false);
    renderCol(agenticRes, agenticEval, $('agenticMetrics'), $('agenticTraceList'), $('agenticFactCheck'), $('agenticVerdict'), true);
  }

  // ==================== MODALS: EXPORT / BYOK / SHARE ====================
  function openModalEl(modalId) {
    state.lastFocusedBeforeModal = document.activeElement;
    const modal = $(modalId);
    modal.hidden = false;
    const closeBtn = modal.querySelector('.modal-close');
    if (closeBtn) closeBtn.focus();
  }

  function closeModalEl(modalEl) {
    modalEl.hidden = true;
    if (state.lastFocusedBeforeModal && typeof state.lastFocusedBeforeModal.focus === 'function') {
      state.lastFocusedBeforeModal.focus();
      state.lastFocusedBeforeModal = null;
    }
  }

  function bindModals() {
    document.querySelectorAll('[data-close]').forEach(btn => {
      btn.addEventListener('click', () => {
        closeModalEl($(btn.dataset.close));
      });
    });

    document.querySelectorAll('.modal-backdrop').forEach(backdrop => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeModalEl(backdrop);
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.querySelectorAll('.modal-backdrop:not([hidden])').forEach(m => closeModalEl(m));
      }
    });

    // Export modal
    $('openExportBtn').addEventListener('click', () => {
      openExportModal(state.activeTab === 'workshop' ? 'workshop' : 'clinic');
    });

    document.querySelectorAll('#exportFormatTabs .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.exportFormat = btn.dataset.fmt;
        document.querySelectorAll('#exportFormatTabs .seg-btn').forEach(b =>
          b.classList.toggle('active', b === btn)
        );
        renderExportCode();
      });
    });

    $('btnCopyExport').addEventListener('click', () => {
      copyToClipboard($('exportCodeContent').textContent, $('exportCopyToast'));
    });

    // BYOK modal
    $('openByokBtn').addEventListener('click', () => {
      $('byokBaseUrl').value = state.byok.baseUrl;
      $('byokModel').value = state.byok.model;
      $('byokApiKey').value = state.byok.apiKey;
      openModalEl('byokModal');
    });

    $('btnSaveByok').addEventListener('click', () => {
      state.byok.baseUrl = $('byokBaseUrl').value.trim().replace(/\/+$/, '');
      state.byok.model = $('byokModel').value.trim() || 'deepseek/deepseek-chat';
      state.byok.apiKey = $('byokApiKey').value.trim();
      updateByokUI();
      closeModalEl($('byokModal'));
    });

    $('btnClearByok').addEventListener('click', () => {
      state.byok.apiKey = '';
      $('byokApiKey').value = '';
      updateByokUI();
      closeModalEl($('byokModal'));
    });

    // Share modal
    $('openShareBtn').addEventListener('click', () => {
      renderShareModal();
      openModalEl('shareModal');
    });

    $('btnCopyShare').addEventListener('click', () => {
      copyToClipboard($('shareMarkdown').textContent, $('shareCopyToast'));
    });
  }

  function openExportModal(source) {
    state.exportSource = source;
    $('exportSourceLabel').textContent = source === 'workshop' ? '自由工坊当前配置' : `悬案 0${state.activeCaseIndex + 1} 当前配置`;
    $('exportCopyToast').textContent = '';
    renderExportCode();
    openModalEl('exportModal');
  }

  function renderExportCode() {
    const params = state.exportSource === 'workshop' ? state.wsParams : state.clinicParams;
    $('exportCodeContent').textContent = Engine.generateExportCode(params, state.exportFormat);
  }

  function renderShareModal() {
    const solved = state.solvedCases.size;
    const rank = getRankTitle(solved);
    const solvedList = Data.CASES.map(c =>
      `- [${state.solvedCases.has(c.id) ? 'x' : ' '}] 案卷 ${c.number}《${c.title}》（${c.tag}）`
    ).join('\n');

    $('shareBadgePreview').textContent = `🏆 当前段位：${rank}（已破译 ${solved}/${Data.CASES.length} 宗企业 RAG 翻车悬案）`;
    $('shareMarkdown').textContent =
`我在知乎 AI Works「RAG 破案实验室」完成了 ${solved}/${Data.CASES.length} 宗知识库幻觉悬案诊断，解锁段位【${rank}】！

破案记录：
${solvedList}

3 条亲手调参验证出的 RAG 防翻车铁律：
1. 切块别硬切字数——Markdown 标题/表格感知切分才能保住“例外条款”；
2. 遇到型号/报错码黑话——纯向量必漏召回，必须上 BM25 + 向量 RRF 混合检索；
3. Top-K 不是越大越好——Rerank 精排挡掉已废止旧规，置信度拒答门控守住零幻觉底线。

#答案另有玩法 #AIWorks #RAG调优`;
    $('shareCopyToast').textContent = '';
  }

  function updateByokUI() {
    const active = !!state.byok.apiKey;
    $('byokDot').classList.toggle('connected', active);
    $('btnRunByokCase').hidden = !active;
    $('btnRunByokWorkshop').hidden = !active;
  }

  async function runByokGeneration(query, selectedItems, outputEl) {
    if (!state.byok.apiKey) return;
    outputEl.hidden = false;
    outputEl.textContent = `正在调用 ${state.byok.model} 对当前 ${selectedItems.length} 条召回切片执行真实生成...`;

    const contextText = selectedItems.length
      ? selectedItems.map(s => `[${s.chunk.id} | 相关度 ${(s.finalScore * 100).toFixed(0)}%]\n${s.chunk.text}`).join('\n\n---\n\n')
      : '（无召回片段）';

    try {
      const resp = await fetch(`${state.byok.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${state.byok.apiKey}`
        },
        body: JSON.stringify({
          model: state.byok.model,
          temperature: 0.1,
          messages: [
            {
              role: 'system',
              content: '你是严谨的企业知识库问答助手。只能严格依据提供的片段作答并在句尾标注引用编号（如 [C1]）；如果片段中缺乏充分依据，请直接明确拒答，严禁编造。'
            },
            {
              role: 'user',
              content: `【检索到的知识库片段】\n${contextText}\n\n【用户提问】\n${query}`
            }
          ]
        })
      });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const json = await resp.json();
      const content = json.choices && json.choices[0] && json.choices[0].message
        ? json.choices[0].message.content
        : '模型返回为空';
      outputEl.textContent = `🤖 真实模型（${state.byok.model}）基于当前召回切片的回答：\n\n${content}`;
    } catch (err) {
      outputEl.textContent = `⚠️ BYOK 请求失败（${err.message}）。请检查 Base URL、Key 或浏览器 CORS 限制；本地真实算法模式不受影响。`;
    }
  }

  function copyToClipboard(text, toastEl) {
    const done = () => {
      if (toastEl) {
        toastEl.textContent = '✅ 已复制到剪贴板';
        setTimeout(() => { toastEl.textContent = ''; }, 2400);
      }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
    } else {
      fallbackCopy(text, done);
    }
  }

  function fallbackCopy(text, cb) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); cb(); } catch (_) {}
    document.body.removeChild(ta);
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
