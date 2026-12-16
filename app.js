(() => {
  'use strict';

  // ===== 定数・物理設定（単原子分子理想気体） =====
  const P_MIN = 1, P_MAX = 6;
  const V_MIN = 1, V_MAX = 6;
  const GAMMA = 5 / 3;
  const T_SCALE = 100;

  // 距離比例の移動速度（PVグラフ上の単位距離あたり）
  const SINGLE_MS_PER_UNIT = 460;
  const PLAY_SEC_PER_UNIT  = 0.85;

  // 論理座標サイズ
  const CYL_W = 320, CYL_H = 340;
  const PV_W  = 410, PV_H  = 335;
  const BAR_W = 240, BAR_H = 295;

  // Okabe-Ito CUD パレット（色覚多様性対応）
  const COLORS = {
    isochoric:  '#0072B2',
    isobaric:   '#D55E00',
    isothermal: '#008560',
    adiabatic:  '#8E4172',
    heat:       '#D55E00',
    cool:       '#0072B2',
    uPos:       '#E69F00',
    uNeg:       '#56B4E9',
    workPos:    '#008560',
    workNeg:    '#8E4172',
  };

  const PROCESS_META = {
    idle:       { label: '初期状態', color: '#59636e', tagClass: 'tag-idle' },
    isochoric:  { label: '定積変化', color: COLORS.isochoric,  tagClass: 'tag-isochoric' },
    isobaric:   { label: '定圧変化', color: COLORS.isobaric,   tagClass: 'tag-isobaric' },
    isothermal: { label: '等温変化', color: COLORS.isothermal, tagClass: 'tag-isothermal' },
    adiabatic:  { label: '断熱変化', color: COLORS.adiabatic,  tagClass: 'tag-adiabatic' },
  };

  // ===== DOM =====
  const cylWrap = document.getElementById('cylinderWrap');
  const cylCanvas = document.getElementById('cylinderCanvas');
  const cylCtx = cylCanvas.getContext('2d');

  const pvWrap = document.getElementById('pvWrap');
  const pvCanvas = document.getElementById('pvCanvas');
  const pvCtx = pvCanvas.getContext('2d');

  const barWrap = document.getElementById('barWrap');
  const barCanvas = document.getElementById('barCanvas');
  const barCtx = barCanvas.getContext('2d');

  const ui = {
    presetSelect: document.getElementById('presetSelect'),
    btnUndo: document.getElementById('btnUndo'),
    btnReset: document.getElementById('btnReset'),
    processTag: document.getElementById('processTag'),
    modeSchematic: document.getElementById('modeSchematic'),
    modeReal: document.getElementById('modeReal'),
    modeMarble: document.getElementById('modeMarble'),
    valP: document.getElementById('valP'),
    valV: document.getElementById('valV'),
    valT: document.getElementById('valT'),
    valT0: document.getElementById('valT0'),
    btnPlay: document.getElementById('btnPlay'),
    speedSlider: document.getElementById('speedSlider'),
    speedLabel: document.getElementById('speedLabel'),
    cycleBadge: document.getElementById('cycleBadge'),
    chkIsotherm: document.getElementById('chkIsotherm'),
    chkWorkArea: document.getElementById('chkWorkArea'),
    processNav: document.getElementById('processNav'),
    tabBar: document.getElementById('tabBar'),
    tabTable: document.getElementById('tabTable'),
    tableWrap: document.getElementById('tableWrap'),
    tableBody: document.getElementById('tableBody'),
    barScopeLabel: document.getElementById('barScopeLabel'),
    effFormulaBox: document.getElementById('effFormulaBox'),
    effFormulaBody: document.getElementById('effFormulaBody'),
    btnEffDetail: document.getElementById('btnEffDetail'),
    btnCloseEff: document.getElementById('btnCloseEff'),
    btnPUp: document.getElementById('btnPUp'),
    btnPDown: document.getElementById('btnPDown'),
    btnVUp: document.getElementById('btnVUp'),
    btnVDown: document.getElementById('btnVDown'),
    btnIsoExpand: document.getElementById('btnIsoExpand'),
    btnIsoCompress: document.getElementById('btnIsoCompress'),
    btnAdiaExpand: document.getElementById('btnAdiaExpand'),
    btnAdiaCompress: document.getElementById('btnAdiaCompress'),
    sumQin: document.getElementById('sumQin'),
    sumQout: document.getElementById('sumQout'),
    sumWnet: document.getElementById('sumWnet'),
    sumEff: document.getElementById('sumEff'),
  };

  // ===== Canvas レスポンシブ管理 =====
  const cylView = { cssW: CYL_W, cssH: CYL_H, dpr: 1, scale: 1, offX: 0, offY: 0 };
  const pvView  = { cssW: PV_W,  cssH: PV_H,  dpr: 1, scale: 1, offX: 0, offY: 0 };
  const barView = { cssW: BAR_W, cssH: BAR_H, dpr: 1, scale: 1, offX: 0, offY: 0 };

  function syncCanvasSize(wrap, canvas, view, logicalW, logicalH) {
    const cssW = Math.max(1, Math.floor(wrap.clientWidth));
    const cssH = Math.max(1, Math.floor(wrap.clientHeight));
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const bufW = Math.round(cssW * dpr);
    const bufH = Math.round(cssH * dpr);

    if (canvas.width !== bufW || canvas.height !== bufH) {
      canvas.width = bufW;
      canvas.height = bufH;
    }

    const scale = Math.min(cssW / logicalW, cssH / logicalH);
    view.cssW = cssW;
    view.cssH = cssH;
    view.dpr = dpr;
    view.scale = scale;
    view.offX = (cssW - logicalW * scale) / 2;
    view.offY = (cssH - logicalH * scale) / 2;
  }

  function syncAllCanvases() {
    syncCanvasSize(cylWrap, cylCanvas, cylView, CYL_W, CYL_H);
    syncCanvasSize(pvWrap, pvCanvas, pvView, PV_W, PV_H);
    if (rightViewMode === 'bar') {
      syncCanvasSize(barWrap, barCanvas, barView, BAR_W, BAR_H);
    }
  }

  const ro = new ResizeObserver(syncAllCanvases);
  ro.observe(cylWrap);
  ro.observe(pvWrap);
  ro.observe(barWrap);
  window.addEventListener('resize', syncAllCanvases);

  // ===== 状態 =====
  let current = { P: 1, V: 1 };
  let steps = [];
  let activePresetKey = ''; // '' | 'rect_basic' | 'otto' | 'diesel' | 'stirling' | 'carnot' ...
  let engineViewMode = 'schematic'; // 'schematic' | 'real' | 'marble'
  let rightViewMode = 'bar'; // 'bar' | 'table'
  let activeStepIndex = -1;
  let effHighlightMode = false; // ② 熱効率タップ時のハイライト＋計算式表示

  let anim = {
    active: false,
    stepIndex: -1,
    moveFrom: null,
    moveTo: null,
    originFrom: null,
    type: 'idle',
    fullStep: null,
    progress: 1,
    durationMs: 600,
    startTime: 0,
  };

  let engine = {
    playing: false,
    speed: 1.0,
    stepIndex: 0,
    progress: 0,
  };

  let displayState = { P: 1, V: 1, type: 'idle', Q: 0, dU: 0, W: 0 };
  let liveEnergy = { Q: 0, dU: 0, W: 0, label: '初期状態' };

  const NUM_PARTICLES = 26;
  const particles = [];
  for (let i = 0; i < NUM_PARTICLES; i++) {
    const angle = Math.random() * Math.PI * 2;
    particles.push({
      nx: 0.1 + Math.random() * 0.8,
      ny: 0.1 + Math.random() * 0.8,
      vx: Math.cos(angle),
      vy: Math.sin(angle),
    });
  }

  const PV_PLOT = {
    left: 44,
    right: 390,
    top: 24,
    bottom: 290,
    maxP: 6.5,
    maxV: 6.5,
  };

  // ===== 物理計算 =====
  function calcPhysicsBetween(from, to, type) {
    const dU = 1.5 * (to.P * to.V - from.P * from.V);
    let W = 0;
    let Q = 0;

    if (type === 'isochoric') {
      W = 0;
      Q = dU;
    } else if (type === 'isobaric') {
      W = from.P * (to.V - from.V);
      Q = dU + W;
    } else if (type === 'isothermal') {
      const PV = from.P * from.V;
      W = PV * Math.log(to.V / from.V);
      Q = W;
      return { Q, dU: 0, W };
    } else if (type === 'adiabatic') {
      Q = 0;
      W = -dU;
    }
    return { Q, dU, W };
  }

  function calcArcLength(from, to, type) {
    const tmp = { from, to, type };
    const samples = (type === 'isothermal' || type === 'adiabatic') ? 32 : 1;
    let len = 0;
    let prev = from;
    for (let i = 1; i <= samples; i++) {
      const pt = sampleProcess(tmp, i / samples);
      len += Math.hypot(pt.P - prev.P, pt.V - prev.V);
      prev = pt;
    }
    return Math.max(0.25, len);
  }

  function calcStepPhysics(from, to, type) {
    const phys = calcPhysicsBetween(from, to, type);
    const arcLen = calcArcLength(from, to, type);
    return { from: { ...from }, to: { ...to }, type, ...phys, arcLen };
  }

  function sampleProcess(step, t) {
    const { from, to, type } = step;
    if (type === 'isochoric') {
      return { P: from.P + (to.P - from.P) * t, V: from.V };
    }
    if (type === 'isobaric') {
      return { P: from.P, V: from.V + (to.V - from.V) * t };
    }
    if (type === 'isothermal') {
      const V = from.V + (to.V - from.V) * t;
      const P = (from.P * from.V) / V;
      return { P, V };
    }
    if (type === 'adiabatic') {
      const V = from.V + (to.V - from.V) * t;
      const C = from.P * Math.pow(from.V, GAMMA);
      const P = C / Math.pow(V, GAMMA);
      return { P, V };
    }
    return { P: to.P, V: to.V };
  }

  function isAlmostEqual(a, b, eps = 0.04) {
    return Math.abs(a - b) < eps;
  }

  function isIntegerLike(x) {
    return Math.abs(x - Math.round(x)) < 0.02;
  }

  function isClosedCycle() {
    if (steps.length < 3) return false;
    const start = steps[0].from;
    const end = steps[steps.length - 1].to;
    return isAlmostEqual(start.P, end.P) && isAlmostEqual(start.V, end.V);
  }

  function vertexLabel(idx) {
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    return letters[idx % letters.length];
  }

  function stepLabel(idx) {
    const fromL = vertexLabel(idx);
    const isClosing = isClosedCycle() && idx === steps.length - 1;
    const toL = isClosing ? vertexLabel(0) : vertexLabel(idx + 1);
    return `${fromL}→${toL}`;
  }

  function getStepDirection(from, to, type) {
    if (type === 'isochoric') return Math.sign(to.P - from.P);
    return Math.sign(to.V - from.V);
  }

  function canMergeWithPrev(prev, to, type) {
    if (!prev || prev.type !== type) return false;
    const prevDir = getStepDirection(prev.from, prev.to, type);
    const nextDir = getStepDirection(prev.to, to, type);
    return prevDir !== 0 && prevDir === nextDir;
  }

  // ===== ターゲット計算 =====
  function getIsochoricTarget(dir) {
    let nextP;
    if (!isIntegerLike(current.P)) {
      nextP = dir > 0 ? Math.ceil(current.P) : Math.floor(current.P);
    } else {
      nextP = Math.round(current.P) + dir;
    }
    if (nextP < P_MIN || nextP > P_MAX) return null;
    if (Math.abs(nextP - current.P) < 0.008) return null;
    return { P: nextP, V: current.V };
  }

  function getIsobaricTarget(dir) {
    let nextV;
    if (!isIntegerLike(current.V)) {
      nextV = dir > 0 ? Math.ceil(current.V) : Math.floor(current.V);
    } else {
      nextV = Math.round(current.V) + dir;
    }
    if (nextV < V_MIN || nextV > V_MAX) return null;
    if (Math.abs(nextV - current.V) < 0.008) return null;
    return { P: current.P, V: nextV };
  }

  function getIsoTarget(dir) {
    const PV = current.P * current.V;
    const candidates = [];
    for (let v = V_MIN; v <= V_MAX; v++) {
      if (dir > 0 && v <= current.V + 0.01) continue;
      if (dir < 0 && v >= current.V - 0.01) continue;
      const p = PV / v;
      if (p >= P_MIN - 0.01 && p <= P_MAX + 0.01) {
        const isInt = isIntegerLike(p);
        candidates.push({ P: isInt ? Math.round(p) : p, V: v, isInt });
      }
    }
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => Math.abs(a.V - current.V) - Math.abs(b.V - current.V));
    const intCand = candidates.find(c => c.isInt);
    return intCand || candidates[0];
  }

  function getAdiaTarget(dir) {
    const nextV = dir > 0 ? Math.floor(current.V + 1 + 1e-6) : Math.ceil(current.V - 1 - 1e-6);
    if (nextV < V_MIN || nextV > V_MAX) return null;
    const C = current.P * Math.pow(current.V, GAMMA);
    const nextP = C / Math.pow(nextV, GAMMA);
    if (nextP < 0.5 || nextP > P_MAX + 0.05) return null;
    return { P: nextP, V: nextV };
  }

  // ===== ステップ実行 =====
  function addStep(to, type, animate = true) {
    stopEngine();
    setEffHighlight(false);
    // 手動操作が入ったら任意サイクル扱い（スターリング専用ビー玉モードは実機図に戻す）
    if (activePresetKey) {
      activePresetKey = '';
      if (engineViewMode === 'marble') setEngineViewMode('real');
      syncEngineModeTabs();
    }
    const moveFrom = { ...current };
    const prev = steps[steps.length - 1];
    let step;
    let idx;

    if (canMergeWithPrev(prev, to, type)) {
      step = calcStepPhysics(prev.from, to, type);
      steps[steps.length - 1] = step;
      idx = steps.length - 1;
    } else {
      step = calcStepPhysics(current, to, type);
      steps.push(step);
      idx = steps.length - 1;
    }

    current = { ...to };
    activeStepIndex = idx;

    if (animate) {
      const segLen = calcArcLength(moveFrom, to, type);
      anim.active = true;
      anim.stepIndex = idx;
      anim.moveFrom = moveFrom;
      anim.moveTo = { ...to };
      anim.originFrom = { ...step.from };
      anim.type = type;
      anim.fullStep = step;
      anim.progress = 0;
      anim.durationMs = Math.min(2200, Math.max(320, segLen * SINGLE_MS_PER_UNIT));
      anim.startTime = performance.now();
    } else {
      anim.active = false;
      displayState = { P: to.P, V: to.V, type: step.type, Q: step.Q, dU: step.dU, W: step.W };
      liveEnergy = { Q: step.Q, dU: step.dU, W: step.W, label: stepLabel(idx) };
    }

    updateUI();
  }

  function playSingleStep(idx) {
    const step = steps[idx];
    if (!step) return;
    stopEngine();
    activeStepIndex = idx;

    anim.active = true;
    anim.stepIndex = idx;
    anim.moveFrom = { ...step.from };
    anim.moveTo = { ...step.to };
    anim.originFrom = { ...step.from };
    anim.type = step.type;
    anim.fullStep = step;
    anim.progress = 0;
    anim.durationMs = Math.max(350, ((step.realDurSec || (step.arcLen * PLAY_SEC_PER_UNIT)) * 1000) / engine.speed);
    anim.startTime = performance.now();

    renderProcessNav();
    renderSummaryTable();
  }

  function undoStep() {
    if (steps.length === 0) return;
    stopEngine();
    setEffHighlight(false);
    const removed = steps.pop();
    current = { ...removed.from };
    anim.active = false;
    activeStepIndex = steps.length - 1;

    const prev = steps[steps.length - 1] || null;
    if (prev) {
      displayState = { P: current.P, V: current.V, type: prev.type, Q: prev.Q, dU: prev.dU, W: prev.W };
      liveEnergy = { Q: prev.Q, dU: prev.dU, W: prev.W, label: stepLabel(steps.length - 1) };
    } else {
      displayState = { P: current.P, V: current.V, type: 'idle', Q: 0, dU: 0, W: 0 };
      liveEnergy = { Q: 0, dU: 0, W: 0, label: '初期状態' };
    }
    updateUI();
  }

  function resetAll(startP = 1, startV = 1) {
    stopEngine();
    setEffHighlight(false);
    steps = [];
    activePresetKey = '';
    if (engineViewMode === 'marble') engineViewMode = 'schematic';
    syncEngineModeTabs();
    current = { P: startP, V: startV };
    anim.active = false;
    activeStepIndex = -1;
    displayState = { P: startP, V: startV, type: 'idle', Q: 0, dU: 0, W: 0 };
    liveEnergy = { Q: 0, dU: 0, W: 0, label: '初期状態' };
    ui.presetSelect.value = '';
    updateUI();
  }

  // ===== ① プリセット（オットー・ディーゼル・スターリング・カルノー含む全7種） =====
  const PRESETS = {
    rect_basic: {
      start: { P: 1, V: 2 },
      moves: [
        { to: { P: 3, V: 2 }, type: 'isochoric' },
        { to: { P: 3, V: 5 }, type: 'isobaric' },
        { to: { P: 1, V: 5 }, type: 'isochoric' },
        { to: { P: 1, V: 2 }, type: 'isobaric' },
      ],
    },
    rect_large: {
      start: { P: 1, V: 1 },
      moves: [
        { to: { P: 5, V: 1 }, type: 'isochoric' },
        { to: { P: 5, V: 6 }, type: 'isobaric' },
        { to: { P: 1, V: 6 }, type: 'isochoric' },
        { to: { P: 1, V: 1 }, type: 'isobaric' },
      ],
    },
    iso_cycle: {
      start: { P: 2, V: 2 },
      moves: [
        { to: { P: 6, V: 2 }, type: 'isochoric' },
        { to: { P: 2, V: 6 }, type: 'isothermal' },
        { to: { P: 2, V: 2 }, type: 'isobaric' },
      ],
    },
    // オットーサイクル：断熱圧縮 → 定積加熱（点火爆発） → 断熱膨張 → 定積冷却（排気）
    otto: {
      start: { P: 1, V: 4 },
      moves: [
        { to: { P: 1 * Math.pow(4 / 2, GAMMA), V: 2 }, type: 'adiabatic', realDurSec: 1.4 },
        { to: { P: 6, V: 2 }, type: 'isochoric', realDurSec: 0.55 },
        { to: { P: 6 * Math.pow(2 / 4, GAMMA), V: 4 }, type: 'adiabatic', realDurSec: 1.4 },
        { to: { P: 1, V: 4 }, type: 'isochoric', realDurSec: 0.7 },
      ],
    },
    // ディーゼルサイクル：断熱圧縮 → 定圧加熱（燃料噴射） → 断熱膨張 → 定積冷却（排気）
    diesel: (() => {
      const pA = 1, vA = 5;
      const vB = 2, pB = pA * Math.pow(vA / vB, GAMMA);
      const vC = 3.2, pC = pB;
      const vD = vA, pD = pC * Math.pow(vC / vD, GAMMA);
      return {
        start: { P: pA, V: vA },
        moves: [
          { to: { P: pB, V: vB }, type: 'adiabatic', realDurSec: 1.4 },
          { to: { P: pC, V: vC }, type: 'isobaric',  realDurSec: 1.05 },
          { to: { P: pD, V: vD }, type: 'adiabatic', realDurSec: 1.25 },
          { to: { P: pA, V: vA }, type: 'isochoric', realDurSec: 0.7 },
        ],
      };
    })(),
    // スターリングサイクル：定積加熱 → 等温膨張(PV=12) → 定積冷却 → 等温圧縮(PV=6)
    stirling: {
      start: { P: 3, V: 2 },
      moves: [
        { to: { P: 6, V: 2 }, type: 'isochoric',  realDurSec: 1.1 },
        { to: { P: 2, V: 6 }, type: 'isothermal', realDurSec: 1.5 },
        { to: { P: 1, V: 6 }, type: 'isochoric',  realDurSec: 1.1 },
        { to: { P: 3, V: 2 }, type: 'isothermal', realDurSec: 1.5 },
      ],
    },
    // カルノーサイクル：等温膨張 → 断熱膨張 → 等温圧縮 → 断熱圧縮
    carnot: (() => {
      const vA = 2, pA = 6;
      const vB = 3, pB = 4;
      const vC = 5.4;
      const pC = pB * Math.pow(vB / vC, GAMMA);
      const Tc = pC * vC;
      const vD = Math.pow((pA * Math.pow(vA, GAMMA)) / Tc, 1 / (GAMMA - 1));
      const pD = Tc / vD;
      return {
        start: { P: pA, V: vA },
        moves: [
          { to: { P: pB, V: vB }, type: 'isothermal', realDurSec: 1.4 },
          { to: { P: pC, V: vC }, type: 'adiabatic',  realDurSec: 1.2 },
          { to: { P: pD, V: vD }, type: 'isothermal', realDurSec: 1.4 },
          { to: { P: pA, V: vA }, type: 'adiabatic',  realDurSec: 1.2 },
        ],
      };
    })(),
  };

  function loadPreset(key) {
    const preset = PRESETS[key];
    if (!preset) return;
    stopEngine();
    setEffHighlight(false);
    steps = [];
    activePresetKey = key;
    current = { ...preset.start };
    for (const m of preset.moves) {
      const step = calcStepPhysics(current, m.to, m.type);
      if (m.realDurSec) step.realDurSec = m.realDurSec;
      steps.push(step);
      current = { ...m.to };
    }
    // 実用エンジン系プリセットは自動で「実機図」に切替（いつでも模式図・ビー玉へ切替可）
    if (['otto', 'diesel', 'stirling', 'carnot'].includes(key)) {
      engineViewMode = 'real';
    } else if (engineViewMode === 'marble') {
      engineViewMode = 'schematic';
    }
    syncEngineModeTabs();
    anim.active = false;
    activeStepIndex = 0;
    const last = steps[steps.length - 1];
    displayState = { P: current.P, V: current.V, type: last.type, Q: last.Q, dU: last.dU, W: last.W };
    liveEnergy = { Q: last.Q, dU: last.dU, W: last.W, label: stepLabel(steps.length - 1) };
    updateUI();
    startEngine();
  }

  function setEngineViewMode(mode) {
    if (mode === 'marble' && activePresetKey !== 'stirling') return;
    engineViewMode = mode;
    syncEngineModeTabs();
  }

  function syncEngineModeTabs() {
    const isStirling = activePresetKey === 'stirling';
    ui.modeMarble.classList.toggle('hidden', !isStirling);
    ui.modeSchematic.classList.toggle('active', engineViewMode === 'schematic');
    ui.modeReal.classList.toggle('active', engineViewMode === 'real');
    ui.modeMarble.classList.toggle('active', engineViewMode === 'marble');
    ui.modeSchematic.setAttribute('aria-selected', String(engineViewMode === 'schematic'));
    ui.modeReal.setAttribute('aria-selected', String(engineViewMode === 'real'));
    ui.modeMarble.setAttribute('aria-selected', String(engineViewMode === 'marble'));
  }

  // ===== 再生コントロール =====
  function startEngine() {
    if (steps.length === 0) return;
    anim.active = false;
    engine.playing = true;
    engine.stepIndex = 0;
    engine.progress = 0;
    activeStepIndex = 0;
    ui.btnPlay.textContent = '⏸ 停止';
    ui.btnPlay.classList.add('playing');
    renderProcessNav();
    renderSummaryTable();
  }

  function stopEngine() {
    engine.playing = false;
    ui.btnPlay.textContent = isClosedCycle() ? '▶ 連続再生' : '▶ 再生';
    ui.btnPlay.classList.remove('playing');
  }

  // ===== 右側パネルの表示切替 =====
  function setRightView(mode) {
    rightViewMode = mode;
    const isBar = mode === 'bar';
    ui.tabBar.classList.toggle('active', isBar);
    ui.tabTable.classList.toggle('active', !isBar);
    ui.tabBar.setAttribute('aria-selected', String(isBar));
    ui.tabTable.setAttribute('aria-selected', String(!isBar));
    barWrap.classList.toggle('hidden', !isBar);
    ui.tableWrap.classList.toggle('hidden', isBar);
    if (isBar) {
      if (effHighlightMode) setEffHighlight(false);
      requestAnimationFrame(syncAllCanvases);
    } else {
      renderSummaryTable();
    }
  }

  // ② 熱効率タップ時のハイライト＆計算式表示
  function setEffHighlight(on) {
    effHighlightMode = on && isClosedCycle();
    ui.btnEffDetail.classList.toggle('active', effHighlightMode);
    ui.effFormulaBox.classList.toggle('hidden', !effHighlightMode);

    if (effHighlightMode) {
      if (rightViewMode !== 'table') {
        rightViewMode = 'table';
        ui.tabBar.classList.remove('active');
        ui.tabTable.classList.add('active');
        ui.tabBar.setAttribute('aria-selected', 'false');
        ui.tabTable.setAttribute('aria-selected', 'true');
        barWrap.classList.add('hidden');
        ui.tableWrap.classList.remove('hidden');
      }
      renderEffFormula();
    }
    renderSummaryTable();
  }

  function renderEffFormula() {
    const qInTerms = [];
    let qIn = 0;
    let wNet = 0;
    steps.forEach((s) => {
      if (s.Q > 0.005) {
        qIn += s.Q;
        qInTerms.push(formatNum(s.Q));
      }
      wNet += s.W;
    });

    if (qIn <= 0.01) {
      ui.effFormulaBody.textContent = '吸熱過程がないため熱効率を計算できません。';
      return;
    }

    const eff = (wNet / qIn) * 100;
    const denomExpr = qInTerms.length > 1 ? `(${qInTerms.join(' + ')})` : qInTerms[0];
    const extraStep = qInTerms.length > 1
      ? `= ${formatNum(wNet)} / ${formatNum(qIn)} `
      : '';

    ui.effFormulaBody.innerHTML = `
      <div class="eff-eq-line">
        <span><em>e</em> =</span>
        <span class="eff-pill-w">W<sub>net</sub></span>
        <span>/</span>
        <span class="eff-pill-q">Q<sub>in</sub></span>
        <span>=</span>
        <span class="eff-pill-w">${formatNum(wNet)}</span>
        <span>/</span>
        <span class="eff-pill-q">${denomExpr}</span>
        <span>${extraStep}=</span>
        <span class="eff-result">${eff.toFixed(1)}%</span>
      </div>
    `;
  }

  // ===== UI更新 =====
  function formatNum(n, digits = 1) {
    const v = Math.abs(n) < 0.005 ? 0 : n;
    return v.toFixed(digits);
  }

  function formatSigned(n) {
    const v = Math.abs(n) < 0.005 ? 0 : n;
    if (v > 0) return `+${v.toFixed(1)}`;
    return v.toFixed(1);
  }

  function valClass(n, isWork = false) {
    if (Math.abs(n) < 0.005) return 'val-zero';
    if (isWork) return n > 0 ? 'val-work-pos' : 'val-work-neg';
    return n > 0 ? 'val-pos' : 'val-neg';
  }

  function renderProcessNav() {
    ui.processNav.innerHTML = '';
    if (steps.length === 0) {
      const span = document.createElement('span');
      span.className = 'nav-empty';
      span.textContent = '過程を追加すると A→B のように表示されます';
      ui.processNav.appendChild(span);
      return;
    }

    steps.forEach((s, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `nav-step-btn ${idx === activeStepIndex ? 'active' : ''}`;
      const meta = PROCESS_META[s.type] || PROCESS_META.idle;
      btn.innerHTML = `<span class="dot" style="background:${meta.color}"></span>${stepLabel(idx)}`;
      btn.title = `${stepLabel(idx)}（${meta.label}）を再生`;
      btn.addEventListener('click', () => playSingleStep(idx));
      ui.processNav.appendChild(btn);
    });
  }

  function renderSummaryTable() {
    ui.tableBody.innerHTML = '';
    if (steps.length === 0) {
      ui.tableBody.innerHTML = '<tr><td colspan="4" class="table-empty">まだ過程がありません</td></tr>';
      return;
    }

    let sumQ = 0, sumU = 0, sumW = 0;
    steps.forEach((s, idx) => {
      sumQ += s.Q;
      sumU += s.dU;
      sumW += s.W;

      const meta = PROCESS_META[s.type] || PROCESS_META.idle;
      const tr = document.createElement('tr');
      tr.className = `step-row ${idx === activeStepIndex ? 'active' : ''}`;
      tr.title = `${stepLabel(idx)} を再生`;
      const hlQ = effHighlightMode && s.Q > 0.005 ? 'cell-hl-qin' : '';
      tr.innerHTML = `
        <td><span class="step-cell-label"><span class="step-cell-dot" style="background:${meta.color}"></span>${stepLabel(idx)}</span></td>
        <td class="${valClass(s.Q)} ${hlQ}">${formatSigned(s.Q)}</td>
        <td class="${valClass(s.dU)}">${formatSigned(s.dU)}</td>
        <td class="${valClass(s.W, true)}">${formatSigned(s.W)}</td>
      `;
      tr.addEventListener('click', () => playSingleStep(idx));
      ui.tableBody.appendChild(tr);
    });

    const totalU = isClosedCycle() ? 0 : sumU;
    const hlW = effHighlightMode ? 'cell-hl-wnet' : '';
    const totalTr = document.createElement('tr');
    totalTr.className = 'total-row';
    totalTr.innerHTML = `
      <td>${isClosedCycle() ? '1周合計' : '合計'}</td>
      <td class="${valClass(sumQ)}">${formatSigned(sumQ)}</td>
      <td class="${valClass(totalU)}">${formatSigned(totalU)}</td>
      <td class="${valClass(sumW, true)} ${hlW}">${formatSigned(sumW)}</td>
    `;
    ui.tableBody.appendChild(totalTr);
  }

  function updateUI() {
    const closed = isClosedCycle();
    ui.btnUndo.disabled = steps.length === 0;
    ui.btnPlay.disabled = steps.length === 0;

    if (!engine.playing) {
      ui.btnPlay.textContent = closed ? '▶ 連続再生' : '▶ 再生';
    }

    if (closed) {
      ui.cycleBadge.textContent = 'サイクル閉合';
      ui.cycleBadge.classList.add('closed');
    } else {
      ui.cycleBadge.textContent = '未閉合';
      ui.cycleBadge.classList.remove('closed');
    }

    const pUpT = getIsochoricTarget(+1);
    const pDnT = getIsochoricTarget(-1);
    const vUpT = getIsobaricTarget(+1);
    const vDnT = getIsobaricTarget(-1);

    ui.btnPUp.disabled = !pUpT;
    ui.btnPDown.disabled = !pDnT;
    ui.btnVUp.disabled = !vUpT;
    ui.btnVDown.disabled = !vDnT;

    ui.btnPUp.textContent   = (!isIntegerLike(current.P) && pUpT) ? `↑ P→${pUpT.P}` : '↑ P+1';
    ui.btnPDown.textContent = (!isIntegerLike(current.P) && pDnT) ? `↓ P→${pDnT.P}` : '↓ P−1';
    ui.btnVUp.textContent   = (!isIntegerLike(current.V) && vUpT) ? `→ V→${vUpT.V}` : '→ V+1';
    ui.btnVDown.textContent = (!isIntegerLike(current.V) && vDnT) ? `← V→${vDnT.V}` : '← V−1';

    ui.btnIsoExpand.disabled = !getIsoTarget(+1);
    ui.btnIsoCompress.disabled = !getIsoTarget(-1);
    ui.btnAdiaExpand.disabled = !getAdiaTarget(+1);
    ui.btnAdiaCompress.disabled = !getAdiaTarget(-1);

    let qIn = 0, qOut = 0, wNet = 0;
    for (const s of steps) {
      if (s.Q > 0) qIn += s.Q;
      else qOut += Math.abs(s.Q);
      wNet += s.W;
    }
    ui.sumQin.textContent = `${formatNum(qIn)} J`;
    ui.sumQout.textContent = `${formatNum(qOut)} J`;
    ui.sumWnet.textContent = `${wNet > 0.005 ? '+' : ''}${formatNum(wNet)} J`;

    if (closed && qIn > 0.01) {
      const eff = (wNet / qIn) * 100;
      ui.sumEff.textContent = `${eff.toFixed(1)}%`;
      ui.btnEffDetail.disabled = false;
    } else {
      ui.sumEff.textContent = '—';
      ui.btnEffDetail.disabled = true;
      if (effHighlightMode) setEffHighlight(false);
    }

    renderProcessNav();
    renderSummaryTable();
    updateLiveNumbers();
  }

  function updateLiveNumbers() {
    const P = displayState.P;
    const V = displayState.V;
    const PV = P * V;
    ui.valP.textContent = formatNum(P, 1);
    ui.valV.textContent = formatNum(V, 1);
    ui.valT.textContent = Math.round(PV * T_SCALE);
    ui.valT0.textContent = `${formatNum(PV, 1)}T₀`;

    const meta = PROCESS_META[displayState.type] || PROCESS_META.idle;
    ui.processTag.textContent = meta.label;
    ui.processTag.className = `process-tag ${meta.tagClass}`;
  }

  // ===== 描画：縦棒グラフ（Q, ΔU, W_out） =====
  function getBarData() {
    if (steps.length === 0) {
      return { Q: 0, dU: 0, W: 0, label: '初期状態', scaleMax: 10 };
    }

    let maxAbs = 10;
    for (const s of steps) {
      maxAbs = Math.max(maxAbs, Math.abs(s.Q), Math.abs(s.dU), Math.abs(s.W));
    }
    const scaleMax = maxAbs <= 10 ? 10 : Math.ceil(maxAbs / 10) * 10;

    return {
      Q: liveEnergy.Q,
      dU: liveEnergy.dU,
      W: liveEnergy.W,
      label: liveEnergy.label,
      scaleMax,
    };
  }

  function drawBarChart() {
    if (rightViewMode !== 'bar') {
      ui.barScopeLabel.textContent = isClosedCycle() ? '1周一覧' : '過程一覧';
      return;
    }

    const ctx = barCtx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, barCanvas.width, barCanvas.height);

    ctx.setTransform(
      barView.dpr * barView.scale, 0,
      0, barView.dpr * barView.scale,
      barView.dpr * barView.offX,
      barView.dpr * barView.offY
    );

    const data = getBarData();
    ui.barScopeLabel.textContent = data.label;

    const plotLeft = 36;
    const plotRight = BAR_W - 10;
    const plotTop = 24;
    const plotBottom = BAR_H - 34;
    const zeroY = (plotTop + plotBottom) / 2;
    const halfH = (plotBottom - plotTop) / 2;

    const ticks = [1, 0.5, 0, -0.5, -1];
    ctx.font = '700 10px sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    for (const f of ticks) {
      const y = zeroY - f * halfH;
      ctx.strokeStyle = f === 0 ? '#1f2328' : '#e5e9ef';
      ctx.lineWidth = f === 0 ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(plotLeft, y);
      ctx.lineTo(plotRight, y);
      ctx.stroke();

      const tickVal = Math.round(f * data.scaleMax);
      ctx.fillStyle = f === 0 ? '#1f2328' : '#59636e';
      const labelTxt = tickVal > 0 ? `+${tickVal}` : String(tickVal);
      ctx.fillText(labelTxt, plotLeft - 5, y);
    }

    ctx.fillStyle = '#59636e';
    ctx.font = '700 10px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('[J]', 6, plotTop - 11);

    const items = [
      { key: 'Q',    val: data.Q,  posColor: COLORS.heat,    negColor: COLORS.cool },
      { key: 'ΔU',   val: data.dU, posColor: COLORS.uPos,    negColor: COLORS.uNeg },
      { key: 'Wout', val: data.W,  posColor: COLORS.workPos, negColor: COLORS.workNeg },
    ];

    const slotW = (plotRight - plotLeft) / 3;
    const barW = Math.min(40, slotW * 0.56);

    ctx.fillStyle = '#8c959f';
    ctx.font = '700 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('=', plotLeft + slotW, plotBottom + 15);
    ctx.fillText('+', plotLeft + slotW * 2, plotBottom + 15);

    items.forEach((it, i) => {
      const cx = plotLeft + slotW * (i + 0.5);
      const val = Math.abs(it.val) < 0.005 ? 0 : it.val;
      const ratio = Math.max(-1, Math.min(1, val / data.scaleMax));
      const h = Math.abs(ratio) * halfH;
      const y = val >= 0 ? zeroY - h : zeroY;

      if (h > 0.5) {
        ctx.fillStyle = val > 0 ? it.posColor : it.negColor;
        ctx.fillRect(cx - barW / 2, y, barW, h);
      } else {
        ctx.fillStyle = '#8c959f';
        ctx.fillRect(cx - barW / 2, zeroY - 1.5, barW, 3);
      }

      ctx.fillStyle = val === 0 ? '#59636e' : (val > 0 ? it.posColor : it.negColor);
      ctx.font = '800 11px sans-serif';
      ctx.textAlign = 'center';
      const valStr = val > 0 ? `+${formatNum(val)}` : formatNum(val);
      if (val >= 0) {
        ctx.textBaseline = 'bottom';
        ctx.fillText(valStr, cx, Math.max(plotTop + 12, zeroY - h - 3));
      } else {
        ctx.textBaseline = 'top';
        ctx.fillText(valStr, cx, Math.min(plotBottom - 12, zeroY + h + 3));
      }

      ctx.fillStyle = '#1f2328';
      ctx.font = '800 12px sans-serif';
      ctx.textBaseline = 'top';
      ctx.fillText(it.key, cx, plotBottom + 8);
    });
  }

  // ===== 描画：PVグラフ =====
  function pvToLogical(P, V) {
    const x = PV_PLOT.left + (V / PV_PLOT.maxV) * (PV_PLOT.right - PV_PLOT.left);
    const y = PV_PLOT.bottom - (P / PV_PLOT.maxP) * (PV_PLOT.bottom - PV_PLOT.top);
    return { x, y };
  }

  function drawPVGraph() {
    const ctx = pvCtx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pvCanvas.width, pvCanvas.height);

    ctx.setTransform(
      pvView.dpr * pvView.scale, 0,
      0, pvView.dpr * pvView.scale,
      pvView.dpr * pvView.offX,
      pvView.dpr * pvView.offY
    );

    // 1. 等温線ガイド
    if (ui.chkIsotherm.checked) {
      const levels = [2, 4, 6, 9, 12, 18, 24];
      ctx.save();
      ctx.beginPath();
      ctx.rect(PV_PLOT.left, PV_PLOT.top, PV_PLOT.right - PV_PLOT.left, PV_PLOT.bottom - PV_PLOT.top);
      ctx.clip();

      ctx.strokeStyle = 'rgba(0, 133, 96, 0.22)';
      ctx.lineWidth = 1.1;
      ctx.setLineDash([4, 4]);
      for (const k of levels) {
        ctx.beginPath();
        let started = false;
        for (let v = 0.25; v <= PV_PLOT.maxV; v += 0.08) {
          const p = k / v;
          if (p > PV_PLOT.maxP + 0.5) continue;
          const pt = pvToLogical(p, v);
          if (!started) { ctx.moveTo(pt.x, pt.y); started = true; }
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2. 格子線（1〜6）
    ctx.strokeStyle = '#e5e9ef';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 6; i++) {
      const pPt = pvToLogical(i, 0);
      ctx.beginPath();
      ctx.moveTo(PV_PLOT.left, pPt.y);
      ctx.lineTo(PV_PLOT.right, pPt.y);
      ctx.stroke();

      const vPt = pvToLogical(0, i);
      ctx.beginPath();
      ctx.moveTo(vPt.x, PV_PLOT.top);
      ctx.lineTo(vPt.x, PV_PLOT.bottom);
      ctx.stroke();
    }

    // 3. 仕事の面積
    if (ui.chkWorkArea.checked && steps.length > 0) {
      if (isClosedCycle() && !anim.active && !engine.playing) {
        ctx.save();
        ctx.beginPath();
        steps.forEach((s, idx) => {
          const samples = (s.type === 'isothermal' || s.type === 'adiabatic') ? 24 : 2;
          for (let i = 0; i <= samples; i++) {
            const pt = sampleProcess(s, i / samples);
            const c = pvToLogical(pt.P, pt.V);
            if (idx === 0 && i === 0) ctx.moveTo(c.x, c.y);
            else ctx.lineTo(c.x, c.y);
          }
        });
        ctx.closePath();
        const wNet = steps.reduce((acc, s) => acc + s.W, 0);
        ctx.fillStyle = wNet >= 0 ? 'rgba(0, 158, 115, 0.18)' : 'rgba(142, 65, 114, 0.18)';
        ctx.fill();
        ctx.restore();
      } else if (anim.active && anim.fullStep && Math.abs(anim.fullStep.W) > 0.01) {
        const partialStep = {
          from: anim.originFrom,
          to: { P: displayState.P, V: displayState.V },
          type: anim.type,
          W: anim.fullStep.W,
        };
        drawStepWorkArea(ctx, partialStep, 1);
      } else if (engine.playing) {
        const s = steps[engine.stepIndex];
        if (s && Math.abs(s.W) > 0.01) drawStepWorkArea(ctx, s, engine.progress);
      } else {
        const targetStep = steps[activeStepIndex] || steps[steps.length - 1];
        if (targetStep && Math.abs(targetStep.W) > 0.01) {
          drawStepWorkArea(ctx, targetStep, 1);
        }
      }
    }

    // 4. 軸
    ctx.strokeStyle = '#1f2328';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(PV_PLOT.left, PV_PLOT.top - 6);
    ctx.lineTo(PV_PLOT.left, PV_PLOT.bottom);
    ctx.lineTo(PV_PLOT.right + 6, PV_PLOT.bottom);
    ctx.stroke();

    ctx.fillStyle = '#1f2328';
    ctx.beginPath();
    ctx.moveTo(PV_PLOT.left, PV_PLOT.top - 12);
    ctx.lineTo(PV_PLOT.left - 4.5, PV_PLOT.top - 2);
    ctx.lineTo(PV_PLOT.left + 4.5, PV_PLOT.top - 2);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(PV_PLOT.right + 12, PV_PLOT.bottom);
    ctx.lineTo(PV_PLOT.right + 2, PV_PLOT.bottom - 4.5);
    ctx.lineTo(PV_PLOT.right + 2, PV_PLOT.bottom + 4.5);
    ctx.fill();

    // 目盛り
    ctx.fillStyle = '#59636e';
    ctx.font = '700 12px sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let p = 1; p <= 6; p++) {
      const pt = pvToLogical(p, 0);
      ctx.fillText(String(p), PV_PLOT.left - 8, pt.y);
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let v = 1; v <= 6; v++) {
      const pt = pvToLogical(0, v);
      ctx.fillText(String(v), pt.x, PV_PLOT.bottom + 6);
    }
    ctx.fillText('0', PV_PLOT.left - 8, PV_PLOT.bottom + 6);

    // 軸タイトル
    ctx.fillStyle = '#1f2328';
    ctx.font = '800 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('P [Pa]', 4, PV_PLOT.top - 8);

    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillText('V [m³]', PV_PLOT.right + 12, PV_PLOT.bottom + 22);

    // 5. 格子点ドット
    for (let p = 1; p <= 6; p++) {
      for (let v = 1; v <= 6; v++) {
        const pt = pvToLogical(p, v);
        const reachable = canClickMoveTo(p, v);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, reachable ? 4.2 : 2.1, 0, Math.PI * 2);
        ctx.fillStyle = reachable ? 'rgba(0, 114, 178, 0.36)' : 'rgba(140, 149, 159, 0.32)';
        ctx.fill();
      }
    }

    // 6. 軌跡
    steps.forEach((s, idx) => {
      const isHighlighted = idx === activeStepIndex;
      drawProcessCurve(ctx, s, 1, isHighlighted);
    });

    // 7. 頂点ラベル（A, B, C, ...）
    if (steps.length > 0) {
      const vertices = [steps[0].from];
      steps.forEach((s, idx) => {
        if (!(isClosedCycle() && idx === steps.length - 1)) {
          vertices.push(s.to);
        }
      });

      vertices.forEach((pt, idx) => {
        const c = pvToLogical(pt.P, pt.V);
        ctx.beginPath();
        ctx.arc(c.x, c.y, 4.2, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#1f2328';
        ctx.stroke();

        ctx.fillStyle = '#1f2328';
        ctx.font = '800 12px sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText(vertexLabel(idx), c.x + 6, c.y - 4);
      });
    }

    // 8. 現在点
    const curPt = pvToLogical(displayState.P, displayState.V);
    ctx.beginPath();
    ctx.arc(curPt.x, curPt.y, 10, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(213, 94, 0, 0.22)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(curPt.x, curPt.y, 6, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.isobaric;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
  }

  function drawStepWorkArea(ctx, step, tEnd) {
    if (tEnd <= 0.01) return;
    const samples = (step.type === 'isothermal' || step.type === 'adiabatic') ? 24 : 2;
    ctx.save();
    ctx.beginPath();
    const startPt = pvToLogical(step.from.P, step.from.V);
    ctx.moveTo(startPt.x, PV_PLOT.bottom);
    for (let i = 0; i <= samples; i++) {
      const t = (i / samples) * tEnd;
      const pt = sampleProcess(step, t);
      const c = pvToLogical(pt.P, pt.V);
      ctx.lineTo(c.x, c.y);
    }
    const endSample = sampleProcess(step, tEnd);
    const endPt = pvToLogical(endSample.P, endSample.V);
    ctx.lineTo(endPt.x, PV_PLOT.bottom);
    ctx.closePath();

    ctx.fillStyle = step.W > 0 ? 'rgba(0, 158, 115, 0.22)' : 'rgba(142, 65, 114, 0.20)';
    ctx.fill();
    ctx.restore();
  }

  function drawProcessCurve(ctx, step, tMax, isHighlighted) {
    const meta = PROCESS_META[step.type] || PROCESS_META.idle;
    const samples = (step.type === 'isothermal' || step.type === 'adiabatic') ? 28 : 2;

    ctx.save();
    ctx.strokeStyle = meta.color;
    ctx.lineWidth = isHighlighted ? 4.2 : 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i <= samples; i++) {
      const t = (i / samples) * tMax;
      const pt = sampleProcess(step, t);
      const c = pvToLogical(pt.P, pt.V);
      if (i === 0) ctx.moveTo(c.x, c.y);
      else ctx.lineTo(c.x, c.y);
    }
    ctx.stroke();

    if (tMax > 0.35) {
      const p1 = sampleProcess(step, tMax * 0.48);
      const p2 = sampleProcess(step, tMax * 0.56);
      const c1 = pvToLogical(p1.P, p1.V);
      const c2 = pvToLogical(p2.P, p2.V);
      const ang = Math.atan2(c2.y - c1.y, c2.x - c1.x);
      const size = 7.5;

      ctx.fillStyle = meta.color;
      ctx.beginPath();
      ctx.moveTo(c2.x, c2.y);
      ctx.lineTo(c2.x - size * Math.cos(ang - 0.45), c2.y - size * Math.sin(ang - 0.45));
      ctx.lineTo(c2.x - size * Math.cos(ang + 0.45), c2.y - size * Math.sin(ang + 0.45));
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // ===== 描画：シリンダー＆上向きピストン =====
  function drawCylinder(dtSec, nowMs) {
    const ctx = cylCtx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cylCanvas.width, cylCanvas.height);

    ctx.setTransform(
      cylView.dpr * cylView.scale, 0,
      0, cylView.dpr * cylView.scale,
      cylView.dpr * cylView.offX,
      cylView.dpr * cylView.offY
    );

    const w = CYL_W;
    const P = displayState.P;
    const V = displayState.V;
    const PV = P * V;

    // 気体分子の運動更新（模式図・実機図で共有）
    const speedFactor = (0.35 + Math.sqrt(PV) * 0.36) * (engine.playing ? Math.min(2.5, 0.7 + engine.speed * 0.28) : 1);
    for (const p of particles) {
      p.nx += p.vx * speedFactor * dtSec;
      p.ny += p.vy * speedFactor * dtSec;
      if (p.nx < 0.04) { p.nx = 0.04; p.vx = Math.abs(p.vx); }
      if (p.nx > 0.96) { p.nx = 0.96; p.vx = -Math.abs(p.vx); }
      if (p.ny < 0.05) { p.ny = 0.05; p.vy = Math.abs(p.vy); }
      if (p.ny > 0.95) { p.ny = 0.95; p.vy = -Math.abs(p.vy); }
    }

    // 実機図 / ビー玉モードの場合は EngineRenderer へ委譲
    if (engineViewMode !== 'schematic' && window.EngineRenderer) {
      let vMin = 1, vMax = 6;
      if (steps.length > 0) {
        const vs = steps.flatMap(s => [s.from.V, s.to.V]);
        vMin = Math.min(...vs);
        vMax = Math.max(...vs);
        if (vMax - vMin < 0.5) { vMin = 1; vMax = 6; }
      }
      const isMoving = anim.active || engine.playing;
      const stepIndex = engine.playing ? engine.stepIndex : (anim.active ? anim.stepIndex : Math.max(0, activeStepIndex));
      const stepProgress = engine.playing ? engine.progress : (anim.active ? anim.progress : 1);
      const rState = {
        w: CYL_W, h: CYL_H,
        P, V, type: displayState.type,
        Q: displayState.Q, dU: displayState.dU, W: displayState.W,
        isMoving, stepIndex, stepProgress,
        particles, nowMs, vMin, vMax,
      };

      if (engineViewMode === 'marble' && activePresetKey === 'stirling') {
        window.EngineRenderer.drawMarbleStirling(ctx, rState);
      } else if (activePresetKey === 'otto') {
        window.EngineRenderer.drawOttoEngine(ctx, rState);
      } else if (activePresetKey === 'diesel') {
        window.EngineRenderer.drawDieselEngine(ctx, rState);
      } else if (activePresetKey === 'stirling') {
        window.EngineRenderer.drawStirlingBeta(ctx, rState);
      } else {
        window.EngineRenderer.drawGenericCrank(ctx, rState);
      }
      return;
    }

    const cylW = 142;
    const cylX = (w - cylW) / 2;
    const cylBottom = 276;
    const cylMaxH = 164;
    const cylTop = cylBottom - cylMaxH;

    const gasH = (V / 6) * cylMaxH;
    const pistonBottomY = cylBottom - gasH;
    const pistonThick = 14;
    const pistonTopY = pistonBottomY - pistonThick;

    const tNorm = Math.min(1, Math.max(0, (PV - 1) / 24));
    const gasColor = tempToColor(tNorm, 0.22);
    const particleColor = tempToColor(tNorm, 0.92);

    ctx.fillStyle = gasColor;
    ctx.fillRect(cylX, pistonBottomY, cylW, gasH);

    ctx.save();
    ctx.strokeStyle = '#cbd5e1';
    ctx.fillStyle = '#59636e';
    ctx.font = '700 10.5px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (let v = 1; v <= 6; v++) {
      const y = cylBottom - (v / 6) * cylMaxH;
      ctx.beginPath();
      ctx.moveTo(cylX + cylW + 6, y);
      ctx.lineTo(cylX + cylW + 12, y);
      ctx.stroke();
      ctx.fillText(`${v}m³`, cylX + cylW + 14, y);
    }
    ctx.restore();

    const radius = 4;
    ctx.fillStyle = particleColor;
    for (const p of particles) {
      const px = cylX + 6 + p.nx * (cylW - 12);
      const py = pistonBottomY + 6 + p.ny * Math.max(12, gasH - 12);
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    const isAdiabatic = displayState.type === 'adiabatic' && (anim.active || engine.playing);
    if (isAdiabatic) {
      ctx.strokeStyle = 'rgba(142, 65, 114, 0.32)';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(cylX - 3, cylTop);
      ctx.lineTo(cylX - 3, cylBottom + 3);
      ctx.lineTo(cylX + cylW + 3, cylBottom + 3);
      ctx.lineTo(cylX + cylW + 3, cylTop);
      ctx.stroke();
    }

    ctx.strokeStyle = '#1f2328';
    ctx.lineWidth = 5.5;
    ctx.lineJoin = 'miter';
    ctx.beginPath();
    ctx.moveTo(cylX - 3, cylTop - 6);
    ctx.lineTo(cylX - 3, cylBottom + 3);
    ctx.lineTo(cylX + cylW + 3, cylBottom + 3);
    ctx.lineTo(cylX + cylW + 3, cylTop - 6);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#9aa4b2';
    ctx.strokeStyle = '#1f2328';
    ctx.lineWidth = 1.8;
    ctx.fillRect(cylX + 1, pistonTopY, cylW - 2, pistonThick);
    ctx.strokeRect(cylX + 1, pistonTopY, cylW - 2, pistonThick);

    const isIsochoricActive = displayState.type === 'isochoric' && (anim.active || engine.playing || (steps[activeStepIndex]?.type === 'isochoric'));
    if (isIsochoricActive) {
      ctx.fillStyle = COLORS.isochoric;
      ctx.fillRect(cylX - 15, pistonTopY + 3, 19, 8);
      ctx.fillRect(cylX + cylW - 4, pistonTopY + 3, 19, 8);
    }

    const rodW = 12;
    const rodH = 40;
    const trayY = pistonTopY - rodH;
    ctx.fillStyle = '#e5e9ef';
    ctx.fillRect(w / 2 - rodW / 2, trayY, rodW, rodH);
    ctx.strokeRect(w / 2 - rodW / 2, trayY, rodW, rodH);

    const trayW = cylW + 14;
    const trayH = 7;
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(w / 2 - trayW / 2, trayY - trayH, trayW, trayH);
    ctx.strokeRect(w / 2 - trayW / 2, trayY - trayH, trayW, trayH);

    drawWeights(ctx, w / 2, trayY - trayH, P);

    const isMoving = anim.active || engine.playing;
    const activeQ = isMoving ? displayState.Q : 0;
    if (activeQ > 0.05) {
      drawFlame(ctx, w / 2, cylBottom + 7, nowMs, Math.min(1.2, 0.7 + activeQ / 16));
      drawEnergyArrow(ctx, cylX - 28, cylBottom - 22, 'up', COLORS.heat, 'Q in');
    } else if (activeQ < -0.05) {
      drawIce(ctx, w / 2, cylBottom + 7, nowMs);
      drawEnergyArrow(ctx, cylX - 28, cylBottom - 22, 'down', COLORS.cool, 'Q out');
    }

    const activeW = isMoving ? displayState.W : 0;
    if (activeW > 0.05) {
      drawEnergyArrow(ctx, cylX + cylW + 48, pistonTopY - 10, 'up', COLORS.workPos, 'W out');
    } else if (activeW < -0.05) {
      drawEnergyArrow(ctx, cylX + cylW + 48, pistonTopY - 10, 'down', COLORS.workNeg, 'W in');
    }

    if (isAdiabatic) {
      ctx.fillStyle = COLORS.adiabatic;
      ctx.font = '800 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('断熱（Q = 0）', w / 2, cylBottom + 26);
    }
  }

  function drawWeights(ctx, cx, baseY, P) {
    const count = Math.max(1, Math.round(P));
    const blockW = 24;
    const blockH = 17;
    const gap = 3;
    const rows = Math.ceil(count / 3);

    for (let i = 0; i < count; i++) {
      const r = Math.floor(i / 3);
      const inRow = (r === rows - 1 && count % 3 !== 0) ? (count % 3) : 3;
      const c = i % 3;
      const rowW = inRow * blockW + (inRow - 1) * gap;
      const x = cx - rowW / 2 + c * (blockW + gap);
      const y = baseY - (r + 1) * blockH - r * 2;

      ctx.fillStyle = '#424a53';
      ctx.strokeStyle = '#1f2328';
      ctx.lineWidth = 1.4;
      ctx.fillRect(x, y, blockW, blockH);
      ctx.strokeRect(x, y, blockW, blockH);

      ctx.fillStyle = '#ffffff';
      ctx.font = '700 9.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('1Pa', x + blockW / 2, y + blockH / 2 + 0.5);
    }
  }

  function drawFlame(ctx, cx, topY, nowMs, scale) {
    const flicker = Math.sin(nowMs * 0.022) * 2.5;
    const s = scale;
    ctx.save();
    ctx.translate(cx, topY + 44);

    ctx.fillStyle = COLORS.heat;
    ctx.beginPath();
    ctx.moveTo(0, -38 * s + flicker);
    ctx.quadraticCurveTo(19 * s, -19 * s, 12 * s, 0);
    ctx.quadraticCurveTo(0, 6 * s, -12 * s, 0);
    ctx.quadraticCurveTo(-19 * s, -19 * s, 0, -38 * s + flicker);
    ctx.fill();

    ctx.fillStyle = '#F0E442';
    ctx.beginPath();
    ctx.moveTo(0, -22 * s - flicker * 0.6);
    ctx.quadraticCurveTo(8 * s, -10 * s, 5.5 * s, 0);
    ctx.quadraticCurveTo(0, 3.5 * s, -5.5 * s, 0);
    ctx.quadraticCurveTo(-8 * s, -10 * s, 0, -22 * s - flicker * 0.6);
    ctx.fill();

    ctx.restore();
  }

  function drawIce(ctx, cx, topY, nowMs) {
    const pulse = Math.sin(nowMs * 0.008) * 1.8;
    ctx.save();
    ctx.fillStyle = '#d4ecf9';
    ctx.strokeStyle = COLORS.cool;
    ctx.lineWidth = 1.8;

    for (let i = -1; i <= 1; i++) {
      const bx = cx + i * 28 - 11;
      const by = topY + 9 + (i === 0 ? pulse : -pulse * 0.5);
      ctx.fillRect(bx, by, 22, 18);
      ctx.strokeRect(bx, by, 22, 18);
    }

    ctx.fillStyle = COLORS.cool;
    ctx.font = '800 10.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('冷却', cx, topY + 41);
    ctx.restore();
  }

  function drawEnergyArrow(ctx, x, y, dir, color, label) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';

    const len = 28;
    const yStart = dir === 'up' ? y + len / 2 : y - len / 2;
    const yEnd = dir === 'up' ? y - len / 2 : y + len / 2;

    ctx.beginPath();
    ctx.moveTo(x, yStart);
    ctx.lineTo(x, yEnd);
    ctx.stroke();

    const head = 7.5;
    const sign = dir === 'up' ? 1 : -1;
    ctx.beginPath();
    ctx.moveTo(x, yEnd);
    ctx.lineTo(x - head * 0.7, yEnd + head * sign);
    ctx.lineTo(x + head * 0.7, yEnd + head * sign);
    ctx.closePath();
    ctx.fill();

    ctx.font = '800 10.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, x, dir === 'up' ? yEnd - 8 : yEnd + 12);
    ctx.restore();
  }

  function tempToColor(tNorm, alpha) {
    // Okabe-Ito 準拠の温度グラデーション: Blue (#0072B2) -> Orange (#E69F00) -> Vermillion (#D55E00)
    let r, g, b;
    if (tNorm < 0.5) {
      const u = tNorm * 2;
      r = Math.round(0 + (230 - 0) * u);
      g = Math.round(114 + (159 - 114) * u);
      b = Math.round(178 + (0 - 178) * u);
    } else {
      const u = (tNorm - 0.5) * 2;
      r = Math.round(230 + (213 - 230) * u);
      g = Math.round(159 + (94 - 159) * u);
      b = 0;
    }
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  // ===== PVグラフのタップ操作 =====
  function canClickMoveTo(p, v) {
    if (isAlmostEqual(p, current.P) && isAlmostEqual(v, current.V)) return false;
    if (isAlmostEqual(v, current.V)) return 'isochoric';
    if (isAlmostEqual(p, current.P)) return 'isobaric';
    if (Math.abs(p * v - current.P * current.V) < 0.08) return 'isothermal';
    return false;
  }

  pvCanvas.addEventListener('pointerdown', (e) => {
    const rect = pvCanvas.getBoundingClientRect();
    const cssX = e.clientX - rect.left;
    const cssY = e.clientY - rect.top;
    const x = (cssX - pvView.offX) / pvView.scale;
    const y = (cssY - pvView.offY) / pvView.scale;

    let best = null;
    let bestDist = 26;
    for (let p = 1; p <= 6; p++) {
      for (let v = 1; v <= 6; v++) {
        const pt = pvToLogical(p, v);
        const d = Math.hypot(x - pt.x, y - pt.y);
        if (d < bestDist) {
          bestDist = d;
          best = { P: p, V: v };
        }
      }
    }
    if (!best) return;

    const moveType = canClickMoveTo(best.P, best.V);
    if (moveType) {
      addStep(best, moveType, true);
    }
  });

  // ===== イベントリスナー =====
  ui.modeSchematic.addEventListener('click', () => setEngineViewMode('schematic'));
  ui.modeReal.addEventListener('click', () => setEngineViewMode('real'));
  ui.modeMarble.addEventListener('click', () => setEngineViewMode('marble'));
  ui.tabBar.addEventListener('click', () => setRightView('bar'));
  ui.tabTable.addEventListener('click', () => setRightView('table'));
  ui.btnEffDetail.addEventListener('click', () => setEffHighlight(!effHighlightMode));
  ui.btnCloseEff.addEventListener('click', () => setEffHighlight(false));

  ui.btnPUp.addEventListener('click', () => {
    const target = getIsochoricTarget(+1);
    if (target) addStep(target, 'isochoric');
  });

  ui.btnPDown.addEventListener('click', () => {
    const target = getIsochoricTarget(-1);
    if (target) addStep(target, 'isochoric');
  });

  ui.btnVUp.addEventListener('click', () => {
    const target = getIsobaricTarget(+1);
    if (target) addStep(target, 'isobaric');
  });

  ui.btnVDown.addEventListener('click', () => {
    const target = getIsobaricTarget(-1);
    if (target) addStep(target, 'isobaric');
  });

  ui.btnIsoExpand.addEventListener('click', () => {
    const target = getIsoTarget(+1);
    if (target) addStep(target, 'isothermal');
  });

  ui.btnIsoCompress.addEventListener('click', () => {
    const target = getIsoTarget(-1);
    if (target) addStep(target, 'isothermal');
  });

  ui.btnAdiaExpand.addEventListener('click', () => {
    const target = getAdiaTarget(+1);
    if (target) addStep(target, 'adiabatic');
  });

  ui.btnAdiaCompress.addEventListener('click', () => {
    const target = getAdiaTarget(-1);
    if (target) addStep(target, 'adiabatic');
  });

  ui.btnUndo.addEventListener('click', undoStep);
  ui.btnReset.addEventListener('click', () => resetAll(1, 1));

  ui.presetSelect.addEventListener('change', (e) => {
    if (e.target.value) {
      loadPreset(e.target.value);
    }
  });

  ui.btnPlay.addEventListener('click', () => {
    if (engine.playing) stopEngine();
    else startEngine();
  });

  ui.speedSlider.addEventListener('input', (e) => {
    engine.speed = parseFloat(e.target.value);
    ui.speedLabel.textContent = `${engine.speed.toFixed(1)}x`;
  });

  // ===== メインアニメーションループ =====
  let lastFrameTs = performance.now();

  function tick(now) {
    const dtSec = Math.min(0.05, (now - lastFrameTs) / 1000);
    lastFrameTs = now;

    if (anim.active && anim.fullStep) {
      const elapsed = now - anim.startTime;
      const rawT = Math.min(1, elapsed / anim.durationMs);
      anim.progress = rawT;

      const pt = sampleProcess({ from: anim.moveFrom, to: anim.moveTo, type: anim.type }, rawT);
      const partial = calcPhysicsBetween(anim.originFrom, pt, anim.type);
      displayState = {
        P: pt.P,
        V: pt.V,
        type: anim.type,
        Q: anim.fullStep.Q,
        dU: anim.fullStep.dU,
        W: anim.fullStep.W,
      };
      liveEnergy = {
        Q: partial.Q,
        dU: partial.dU,
        W: partial.W,
        label: stepLabel(anim.stepIndex),
      };
      updateLiveNumbers();

      if (rawT >= 1) {
        anim.active = false;
        displayState.P = anim.moveTo.P;
        displayState.V = anim.moveTo.V;
        liveEnergy = {
          Q: anim.fullStep.Q,
          dU: anim.fullStep.dU,
          W: anim.fullStep.W,
          label: stepLabel(anim.stepIndex),
        };
        updateLiveNumbers();
      }
    }

    if (engine.playing && steps.length > 0) {
      const currentStep = steps[engine.stepIndex];
      const baseDurSec = currentStep.realDurSec || (currentStep.arcLen * PLAY_SEC_PER_UNIT);
      const stepDurSec = baseDurSec / engine.speed;
      engine.progress += dtSec / stepDurSec;

      if (engine.progress >= 1) {
        const nextIndex = engine.stepIndex + 1;
        if (nextIndex >= steps.length) {
          if (isClosedCycle()) {
            engine.progress = 0;
            engine.stepIndex = 0;
            activeStepIndex = 0;
            renderProcessNav();
            renderSummaryTable();
          } else {
            const last = steps[steps.length - 1];
            activeStepIndex = steps.length - 1;
            displayState = {
              P: last.to.P,
              V: last.to.V,
              type: last.type,
              Q: last.Q,
              dU: last.dU,
              W: last.W,
            };
            liveEnergy = {
              Q: last.Q,
              dU: last.dU,
              W: last.W,
              label: stepLabel(steps.length - 1),
            };
            updateLiveNumbers();
            stopEngine();
            renderProcessNav();
            renderSummaryTable();
          }
        } else {
          engine.progress = 0;
          engine.stepIndex = nextIndex;
          activeStepIndex = nextIndex;
          renderProcessNav();
          renderSummaryTable();
        }
      }

      if (engine.playing) {
        const activeStep = steps[engine.stepIndex];
        const t = Math.min(1, engine.progress);
        const pt = sampleProcess(activeStep, t);
        const partial = calcPhysicsBetween(activeStep.from, pt, activeStep.type);
        displayState = {
          P: pt.P,
          V: pt.V,
          type: activeStep.type,
          Q: activeStep.Q,
          dU: activeStep.dU,
          W: activeStep.W,
        };
        liveEnergy = {
          Q: partial.Q,
          dU: partial.dU,
          W: partial.W,
          label: stepLabel(engine.stepIndex),
        };
        updateLiveNumbers();
      }
    }

    drawCylinder(dtSec, now);
    drawPVGraph();
    drawBarChart();

    requestAnimationFrame(tick);
  }

  syncAllCanvases();
  updateUI();
  requestAnimationFrame(tick);
})();
