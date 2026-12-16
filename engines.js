(() => {
  'use strict';

  // Okabe-Ito CUD パレット（app.js と統一）
  const C = {
    isochoric:  '#0072B2',
    isobaric:   '#D55E00',
    isothermal: '#008560',
    adiabatic:  '#8E4172',
    heat:       '#D55E00',
    cool:       '#0072B2',
    workPos:    '#008560',
    workNeg:    '#8E4172',
    metalDark:  '#2f363d',
    metalMid:   '#6a737d',
    metalLight: '#d0d7de',
    ink:        '#1f2328',
  };

  function tempToColor(tNorm, alpha) {
    let r, g, b;
    if (tNorm < 0.5) {
      const u = tNorm * 2;
      r = Math.round(0 + 230 * u);
      g = Math.round(114 + (159 - 114) * u);
      b = Math.round(178 * (1 - u));
    } else {
      const u = (tNorm - 0.5) * 2;
      r = Math.round(230 + (213 - 230) * u);
      g = Math.round(159 + (94 - 159) * u);
      b = 0;
    }
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function drawFlame(ctx, cx, baseY, nowMs, scale = 1) {
    const flicker = Math.sin(nowMs * 0.025) * 2.2;
    ctx.save();
    ctx.translate(cx, baseY);
    ctx.fillStyle = C.heat;
    ctx.beginPath();
    ctx.moveTo(0, -30 * scale + flicker);
    ctx.quadraticCurveTo(15 * scale, -14 * scale, 10 * scale, 0);
    ctx.quadraticCurveTo(0, 5 * scale, -10 * scale, 0);
    ctx.quadraticCurveTo(-15 * scale, -14 * scale, 0, -30 * scale + flicker);
    ctx.fill();

    ctx.fillStyle = '#F0E442';
    ctx.beginPath();
    ctx.moveTo(0, -17 * scale - flicker * 0.5);
    ctx.quadraticCurveTo(6.5 * scale, -8 * scale, 4.5 * scale, 0);
    ctx.quadraticCurveTo(0, 2.5 * scale, -4.5 * scale, 0);
    ctx.quadraticCurveTo(-6.5 * scale, -8 * scale, 0, -17 * scale - flicker * 0.5);
    ctx.fill();
    ctx.restore();
  }

  function drawParticlesInRect(ctx, particles, x, y, w, h, color) {
    ctx.fillStyle = color;
    const r = 3.4;
    for (const p of particles) {
      const px = x + 5 + p.nx * Math.max(8, w - 10);
      const py = y + 5 + p.ny * Math.max(8, h - 10);
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // クランク・フライホイール・コンロッドの共通描画
  // pistonPinY: ピストン中心のY、crankX/Y: クランク中心、crankR: クランク半径、angleRad: 0=上死点(上), PI=下死点(下)
  function drawCrankAssembly(ctx, crankX, crankY, crankR, pistonPinY, angleRad) {
    const fwR = crankR + 18;

    // フライホイール（回転スポーク付き）
    ctx.save();
    ctx.translate(crankX, crankY);
    ctx.fillStyle = '#e5e9ef';
    ctx.strokeStyle = C.metalDark;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, fwR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // フライホイール回転目印（スポーク3本）
    ctx.rotate(angleRad);
    ctx.strokeStyle = '#9aa4b2';
    ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.sin(a) * (fwR - 4), -Math.cos(a) * (fwR - 4));
      ctx.stroke();
    }
    // カウンターウェイト（下側半円）
    ctx.fillStyle = '#59636e';
    ctx.beginPath();
    ctx.arc(0, 0, crankR + 5, 0.25, Math.PI - 0.25);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // クランクピン位置（angle=0 が上死点、時計回り正）
    const pinX = crankX + Math.sin(angleRad) * crankR;
    const pinY = crankY - Math.cos(angleRad) * crankR;

    // コンロッド
    ctx.save();
    ctx.strokeStyle = C.metalMid;
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(crankX, pistonPinY);
    ctx.lineTo(pinX, pinY);
    ctx.stroke();

    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(crankX, pistonPinY);
    ctx.lineTo(pinX, pinY);
    ctx.stroke();
    ctx.restore();

    // クランクアーム
    ctx.save();
    ctx.strokeStyle = C.metalDark;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(crankX, crankY);
    ctx.lineTo(pinX, pinY);
    ctx.stroke();
    ctx.restore();

    // 中心軸＆クランクピン＆ピストンピン
    for (const [px, py, r, fill] of [
      [crankX, crankY, 6, '#1f2328'],
      [pinX, pinY, 5, '#D55E00'],
      [crankX, pistonPinY, 4.5, '#1f2328'],
    ]) {
      ctx.fillStyle = fill;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  // 体積 V とクランク角の同期計算
  // vNorm: 0 (最小体積=TDC) .. 1 (最大体積=BDC)
  // expanding: true -> 0..PI (右側を下る), false -> PI..2PI (左側を上がる)
  function computeCrankAngle(vNorm, expanding) {
    const clamped = Math.max(0, Math.min(1, vNorm));
    // cos(theta) = 1 - 2 * vNorm -> vNorm=0 => theta=0 (TDC), vNorm=1 => theta=PI (BDC)
    const base = Math.acos(1 - 2 * clamped);
    return expanding ? base : (Math.PI * 2 - base);
  }

  // ===== 1. 汎用クランク機関（任意サイクル・基本・高出力・等温・カルノーの実機図） =====
  function drawGenericCrank(ctx, state) {
    const { w, P, V, type, Q, W, isMoving, particles, nowMs, vMin, vMax } = state;
    const PV = P * V;
    const tNorm = Math.min(1, Math.max(0, (PV - 1) / 24));

    const cx = w / 2;
    const cylW = 112;
    const cylX = cx - cylW / 2;
    const headY = 54;
    const minGasH = 22;
    const maxGasH = 114;
    const vNorm = Math.max(0, Math.min(1, (V - 1) / 5));
    const gasH = minGasH + vNorm * (maxGasH - minGasH);
    const pistonTopY = headY + gasH;
    const pistonH = 22;
    const cylBottomY = headY + maxGasH + pistonH + 4;

    // 1. シリンダーヘッド（上部熱交換器）
    ctx.fillStyle = '#424a53';
    ctx.fillRect(cylX - 10, headY - 16, cylW + 20, 16);
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 2;
    ctx.strokeRect(cylX - 10, headY - 16, cylW + 20, 16);

    // 熱源・冷却器（ヘッド上）
    if (isMoving && Q > 0.05) {
      drawFlame(ctx, cx, headY - 17, nowMs, 0.9);
      ctx.fillStyle = C.heat;
      ctx.font = '800 10.5px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('加熱 (Q in)', cx + 22, headY - 26);
    } else if (isMoving && Q < -0.05) {
      ctx.fillStyle = '#d4ecf9';
      ctx.strokeStyle = C.cool;
      ctx.lineWidth = 1.6;
      ctx.fillRect(cx - 42, headY - 34, 84, 15);
      ctx.strokeRect(cx - 42, headY - 34, 84, 15);
      ctx.fillStyle = C.cool;
      ctx.font = '800 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('冷却器 (Q out)', cx, headY - 26.5);
    } else if (isMoving && type === 'adiabatic') {
      ctx.fillStyle = C.adiabatic;
      ctx.font = '800 10.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('断熱状態 (Q = 0)', cx, headY - 24);
    }

    // 2. 気体領域＆分子
    ctx.fillStyle = tempToColor(tNorm, 0.25);
    ctx.fillRect(cylX, headY, cylW, gasH);
    drawParticlesInRect(ctx, particles, cylX, headY, cylW, gasH, tempToColor(tNorm, 0.92));

    // 3. シリンダー壁（断熱時は紫ジャケット）
    if (isMoving && type === 'adiabatic') {
      ctx.strokeStyle = 'rgba(142, 65, 114, 0.35)';
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.moveTo(cylX - 4, headY);
      ctx.lineTo(cylX - 4, cylBottomY);
      ctx.moveTo(cylX + cylW + 4, headY);
      ctx.lineTo(cylX + cylW + 4, cylBottomY);
      ctx.stroke();
    }
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(cylX - 2, headY);
    ctx.lineTo(cylX - 2, cylBottomY);
    ctx.moveTo(cylX + cylW + 2, headY);
    ctx.lineTo(cylX + cylW + 2, cylBottomY);
    ctx.stroke();

    // 4. ピストン
    ctx.fillStyle = '#9aa4b2';
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 1.8;
    ctx.fillRect(cylX + 1, pistonTopY, cylW - 2, pistonH);
    ctx.strokeRect(cylX + 1, pistonTopY, cylW - 2, pistonH);
    // ピストンリング2本
    ctx.strokeStyle = '#2f363d';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cylX + 2, pistonTopY + 5);
    ctx.lineTo(cylX + cylW - 2, pistonTopY + 5);
    ctx.moveTo(cylX + 2, pistonTopY + 10);
    ctx.lineTo(cylX + cylW - 2, pistonTopY + 10);
    ctx.stroke();

    // 5. クランク機構（おもりなし・回転運動を取り出す）
    const crankY = 278;
    const crankR = 32;
    const vRange = Math.max(0.5, vMax - vMin);
    const cycleVNorm = Math.max(0, Math.min(1, (V - vMin) / vRange));
    const expanding = W >= -0.001;
    const angle = computeCrankAngle(cycleVNorm, expanding);
    drawCrankAssembly(ctx, cx, crankY, crankR, pistonTopY + pistonH / 2 + 2, angle);

    // 回転方向ラベル
    ctx.fillStyle = '#59636e';
    ctx.font = '700 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('クランク・フライホイール', cx, 333);
  }

  // ===== 2. オットーサイクル（ガソリンエンジン） =====
  function drawOttoEngine(ctx, state) {
    const { w, P, V, stepIndex, stepProgress, isMoving, particles, nowMs, vMin, vMax } = state;
    const PV = P * V;
    const tNorm = Math.min(1, Math.max(0, (PV - 1) / 24));

    const cx = w / 2;
    const cylW = 112;
    const cylX = cx - cylW / 2;
    const headY = 66;
    const minGasH = 26;
    const maxGasH = 108;
    const vNorm = Math.max(0, Math.min(1, (V - vMin) / Math.max(0.5, vMax - vMin)));
    const gasH = minGasH + vNorm * (maxGasH - minGasH);
    const pistonTopY = headY + gasH;
    const pistonH = 22;
    const cylBottomY = headY + maxGasH + pistonH + 4;

    // 工程判定: 0=圧縮, 1=点火燃焼, 2=膨張仕事, 3=排気
    const isIgniting = isMoving && stepIndex === 1;
    const isExhaust  = isMoving && stepIndex === 3;
    const isPower    = isMoving && stepIndex === 2;

    // 1. シリンダーヘッド＆吸排気ポート
    ctx.fillStyle = '#424a53';
    ctx.fillRect(cylX - 12, headY - 22, cylW + 24, 22);
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 2;
    ctx.strokeRect(cylX - 12, headY - 22, cylW + 24, 22);

    // 吸気ポート（左）＆排気ポート（右）
    ctx.fillStyle = '#e6f2fa';
    ctx.fillRect(cylX - 38, headY - 18, 32, 12);
    ctx.strokeStyle = C.cool;
    ctx.lineWidth = 1.4;
    ctx.strokeRect(cylX - 38, headY - 18, 32, 12);
    ctx.fillStyle = C.cool;
    ctx.font = '700 9.5px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('吸気', cylX - 10, headY - 25);

    ctx.fillStyle = isExhaust ? '#fde8dc' : '#f6f8fa';
    ctx.fillRect(cylX + cylW + 6, headY - 18, 32, 12);
    ctx.strokeStyle = isExhaust ? C.heat : '#8c959f';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(cylX + cylW + 6, headY - 18, 32, 12);
    ctx.fillStyle = isExhaust ? C.heat : '#59636e';
    ctx.textAlign = 'left';
    ctx.fillText('排気', cylX + cylW + 10, headY - 25);

    // 吸気バルブ（左）
    drawValve(ctx, cylX + 26, headY, 0, C.cool);
    // 排気バルブ（右：排気行程で下に開く！）
    const exOpen = isExhaust ? Math.sin(stepProgress * Math.PI) * 9 : 0;
    drawValve(ctx, cylX + cylW - 26, headY, exOpen, isExhaust ? C.heat : '#6a737d');

    // 排気ガス矢印
    if (isExhaust) {
      ctx.fillStyle = C.heat;
      ctx.font = '800 10px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('→', cylX + cylW + 16, headY - 9);
    }

    // 点火プラグ（中央）
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 1.6;
    ctx.fillRect(cx - 5, headY - 38, 10, 26);
    ctx.strokeRect(cx - 5, headY - 38, 10, 26);
    // 電極
    ctx.strokeStyle = '#1f2328';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, headY - 12);
    ctx.lineTo(cx, headY + 5);
    ctx.moveTo(cx - 4, headY + 7);
    ctx.lineTo(cx + 3, headY + 7);
    ctx.stroke();

    // 2. 気体領域＆燃焼フラッシュ
    if (isIgniting) {
      const flash = Math.sin(stepProgress * Math.PI);
      ctx.fillStyle = `rgba(213, 94, 0, ${0.35 + flash * 0.45})`;
      ctx.fillRect(cylX, headY, cylW, gasH);
    } else {
      ctx.fillStyle = tempToColor(tNorm, 0.26);
      ctx.fillRect(cylX, headY, cylW, gasH);
    }
    drawParticlesInRect(ctx, particles, cylX, headY, cylW, gasH, tempToColor(tNorm, 0.92));

    // スパーク火花（点火行程）
    if (isIgniting) {
      ctx.save();
      ctx.strokeStyle = '#F0E442';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx, headY + 5);
      ctx.lineTo(cx - 10, headY + 13);
      ctx.lineTo(cx + 8, headY + 17);
      ctx.lineTo(cx - 4, headY + 23);
      ctx.stroke();

      // 燃焼波紋
      const r = 8 + stepProgress * 36;
      ctx.fillStyle = `rgba(240, 228, 66, ${0.7 * (1 - stepProgress * 0.5)})`;
      ctx.beginPath();
      ctx.arc(cx, headY + 12, Math.min(r, gasH - 2), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 3. シリンダー壁
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(cylX - 2, headY);
    ctx.lineTo(cylX - 2, cylBottomY);
    ctx.moveTo(cylX + cylW + 2, headY);
    ctx.lineTo(cylX + cylW + 2, cylBottomY);
    ctx.stroke();

    // 4. ピストン
    ctx.fillStyle = '#9aa4b2';
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 1.8;
    ctx.fillRect(cylX + 1, pistonTopY, cylW - 2, pistonH);
    ctx.strokeRect(cylX + 1, pistonTopY, cylW - 2, pistonH);

    // 5. クランク機構
    const crankY = 278;
    const crankR = 32;
    let angle = 0;
    if (stepIndex === 0) angle = Math.PI + stepProgress * Math.PI; // 圧縮: 180° -> 360°
    else if (stepIndex === 1) angle = 0;                           // 点火: 0° (TDC)
    else if (stepIndex === 2) angle = stepProgress * Math.PI;      // 膨張: 0° -> 180°
    else angle = Math.PI;                                          // 排気: 180° (BDC)
    if (!isMoving) angle = computeCrankAngle(vNorm, !isPower);
    drawCrankAssembly(ctx, cx, crankY, crankR, pistonTopY + pistonH / 2 + 2, angle);

    // 工程キャプション
    const labels = ['① 断熱圧縮（混合気）', '② 点火・爆発燃焼（定積）', '③ 膨張仕事（動力）', '④ 排気・冷却（定積）'];
    ctx.fillStyle = isIgniting ? C.heat : C.ink;
    ctx.font = '800 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(labels[stepIndex] || 'ガソリンエンジン（オットー）', cx, 333);
  }

  function drawValve(ctx, x, headY, openPx, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, headY - 26 + openPx);
    ctx.lineTo(x, headY + openPx);
    ctx.stroke();
    // バルブ傘
    ctx.beginPath();
    ctx.moveTo(x - 10, headY + openPx);
    ctx.lineTo(x + 10, headY + openPx);
    ctx.lineTo(x + 6, headY + 4 + openPx);
    ctx.lineTo(x - 6, headY + 4 + openPx);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // ===== 3. ディーゼルサイクル（ディーゼルエンジン） =====
  function drawDieselEngine(ctx, state) {
    const { w, P, V, stepIndex, stepProgress, isMoving, particles, nowMs, vMin, vMax } = state;
    const PV = P * V;
    const tNorm = Math.min(1, Math.max(0, (PV - 1) / 24));

    const cx = w / 2;
    const cylW = 112;
    const cylX = cx - cylW / 2;
    const headY = 66;
    const minGasH = 20; // 高圧縮比なのでクリアランス小さめ
    const maxGasH = 112;
    const vNorm = Math.max(0, Math.min(1, (V - vMin) / Math.max(0.5, vMax - vMin)));
    const gasH = minGasH + vNorm * (maxGasH - minGasH);
    const pistonTopY = headY + gasH;
    const pistonH = 22;
    const cylBottomY = headY + maxGasH + pistonH + 4;

    const isInjecting = isMoving && stepIndex === 1;
    const isExhaust   = isMoving && stepIndex === 3;

    // 1. シリンダーヘッド
    ctx.fillStyle = '#424a53';
    ctx.fillRect(cylX - 12, headY - 22, cylW + 24, 22);
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 2;
    ctx.strokeRect(cylX - 12, headY - 22, cylW + 24, 22);

    // 吸気・排気バルブ
    drawValve(ctx, cylX + 24, headY, 0, C.cool);
    const exOpen = isExhaust ? Math.sin(stepProgress * Math.PI) * 9 : 0;
    drawValve(ctx, cylX + cylW - 24, headY, exOpen, isExhaust ? C.heat : '#6a737d');

    // 燃料噴射ノズル（インジェクター：点火プラグの代わり）
    ctx.fillStyle = '#2f363d';
    ctx.fillRect(cx - 6, headY - 40, 12, 34);
    ctx.fillStyle = '#D55E00';
    ctx.fillRect(cx - 3, headY - 6, 6, 10);
    ctx.fillStyle = '#59636e';
    ctx.font = '700 9.5px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('燃料噴射ノズル', cx + 10, headY - 30);

    // 2. 気体領域
    ctx.fillStyle = isInjecting ? 'rgba(213, 94, 0, 0.42)' : tempToColor(tNorm, 0.26);
    ctx.fillRect(cylX, headY, cylW, gasH);
    drawParticlesInRect(ctx, particles, cylX, headY, cylW, gasH, tempToColor(tNorm, 0.92));

    // 燃料ミスト噴射＆自己着火炎（B→C 定圧加熱中）
    if (isInjecting) {
      ctx.save();
      const sprayLen = Math.min(gasH - 4, 16 + stepProgress * 28);
      // 扇状の噴霧＋炎
      const grad = ctx.createRadialGradient(cx, headY + 6, 2, cx, headY + sprayLen * 0.7, sprayLen);
      grad.addColorStop(0, 'rgba(240, 228, 66, 0.95)');
      grad.addColorStop(0.55, 'rgba(213, 94, 0, 0.75)');
      grad.addColorStop(1, 'rgba(213, 94, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(cx, headY + 4);
      ctx.lineTo(cx - sprayLen * 0.9, headY + sprayLen + 4);
      ctx.lineTo(cx + sprayLen * 0.9, headY + sprayLen + 4);
      ctx.closePath();
      ctx.fill();

      // 噴射粒ドット
      ctx.fillStyle = '#1f2328';
      for (let i = 0; i < 8; i++) {
        const frac = ((nowMs * 0.008 + i * 0.13) % 1);
        const spread = (i % 2 === 0 ? 1 : -1) * (0.2 + (i % 3) * 0.22);
        const sx = cx + spread * sprayLen * frac;
        const sy = headY + 5 + sprayLen * frac;
        ctx.beginPath();
        ctx.arc(sx, sy, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 3. シリンダー壁
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(cylX - 2, headY);
    ctx.lineTo(cylX - 2, cylBottomY);
    ctx.moveTo(cylX + cylW + 2, headY);
    ctx.lineTo(cylX + cylW + 2, cylBottomY);
    ctx.stroke();

    // 4. ピストン
    ctx.fillStyle = '#9aa4b2';
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 1.8;
    ctx.fillRect(cylX + 1, pistonTopY, cylW - 2, pistonH);
    ctx.strokeRect(cylX + 1, pistonTopY, cylW - 2, pistonH);

    // 5. クランク機構（B→C→D で連続下降）
    const crankY = 278;
    const crankR = 32;
    const expanding = (stepIndex === 1 || stepIndex === 2);
    const angle = computeCrankAngle(vNorm, expanding);
    drawCrankAssembly(ctx, cx, crankY, crankR, pistonTopY + pistonH / 2 + 2, angle);

    const labels = ['① 空気を高圧縮（高温化）', '② 燃料噴射・自己着火（定圧）', '③ 断熱膨張（動力）', '④ 排気・冷却（定積）'];
    ctx.fillStyle = isInjecting ? C.heat : C.ink;
    ctx.font = '800 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(labels[stepIndex] || 'ディーゼルエンジン', cx, 333);
  }

  // ===== 4. 実用的なスターリングエンジン（β型：同軸ディスプレーサー＋パワーピストン） =====
  function drawStirlingBeta(ctx, state) {
    const { w, P, V, stepIndex, stepProgress, isMoving, particles, nowMs, vMin, vMax } = state;
    const PV = P * V;
    const tNorm = Math.min(1, Math.max(0, (PV - 1) / 24));

    const cx = w / 2;
    const cylW = 104;
    const cylX = cx - cylW / 2;
    const cylBottom = 294;
    const cylTop = 128;
    const cylH = cylBottom - cylTop;

    // パワーピストン位置（上側）：Vが大きいほど上に上がる
    const vNorm = Math.max(0, Math.min(1, (V - vMin) / Math.max(0.5, vMax - vMin)));
    const powerMinY = 178; // V_min (圧縮)
    const powerMaxY = 136; // V_max (膨張)
    const powerY = powerMinY - vNorm * (powerMinY - powerMaxY);
    const powerH = 14;

    // ディスプレーサー位置（下側・気体移動用）：
    // 0(A→B 定積加熱): 下(底) -> 上(冷却側) へ移動し、気体を底(高温)へ送る
    // 1(B→C 等温膨張): 上側キープ（気体は高温側）
    // 2(C→D 定積冷却): 上 -> 下(底) へ移動し、気体を上(低温)へ送る
    // 3(D→A 等温圧縮): 下側キープ（気体は低温側）
    let dispFrac = 0; // 0=底(高温側を占有→気体は上), 1=上(低温側を占有→気体は底)
    if (stepIndex === 0) dispFrac = isMoving ? stepProgress : 1;
    else if (stepIndex === 1) dispFrac = 1;
    else if (stepIndex === 2) dispFrac = isMoving ? (1 - stepProgress) : 0;
    else dispFrac = 0;

    const dispH = 44;
    const dispBotY = cylBottom - 6 - dispH;
    const dispTopY = powerY + powerH + 14;
    const dispY = dispBotY - dispFrac * (dispBotY - dispTopY);

    // 1. シリンダー内の温度勾配背景（底=赤高温、上=青低温）
    const grad = ctx.createLinearGradient(0, cylBottom, 0, powerY + powerH);
    grad.addColorStop(0, 'rgba(213, 94, 0, 0.26)');
    grad.addColorStop(0.5, 'rgba(230, 159, 0, 0.10)');
    grad.addColorStop(1, 'rgba(0, 114, 178, 0.22)');
    ctx.fillStyle = grad;
    ctx.fillRect(cylX, powerY + powerH, cylW, cylBottom - (powerY + powerH));

    // 気体分子（ディスプレーサーが占めていない空間に集中して描画）
    const gasColor = tempToColor(tNorm, 0.9);
    const bottomSpaceH = cylBottom - (dispY + dispH);
    const topSpaceH = dispY - (powerY + powerH);
    if (bottomSpaceH >= topSpaceH) {
      drawParticlesInRect(ctx, particles, cylX, dispY + dispH, cylW, Math.max(14, bottomSpaceH), gasColor);
    } else {
      drawParticlesInRect(ctx, particles, cylX, powerY + powerH, cylW, Math.max(14, topSpaceH), gasColor);
    }

    // 2. 冷却フィン（上部左右）
    ctx.strokeStyle = C.cool;
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 4; i++) {
      const fy = cylTop + 14 + i * 10;
      ctx.beginPath();
      ctx.moveTo(cylX - 18, fy);
      ctx.lineTo(cylX - 3, fy);
      ctx.moveTo(cylX + cylW + 3, fy);
      ctx.lineTo(cylX + cylW + 18, fy);
      ctx.stroke();
    }
    ctx.fillStyle = C.cool;
    ctx.font = '700 9.5px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('冷却フィン', cylX - 20, cylTop + 30);

    // 3. 外付け再生器（リジェネレーター：右側面）
    const regX = cylX + cylW + 10;
    const regY = cylTop + 62;
    const regW = 14;
    const regH = 74;
    const regGrad = ctx.createLinearGradient(0, regY, 0, regY + regH);
    regGrad.addColorStop(0, '#0072B2');
    regGrad.addColorStop(1, '#D55E00');
    ctx.fillStyle = regGrad;
    ctx.globalAlpha = 0.35;
    ctx.fillRect(regX, regY, regW, regH);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(regX, regY, regW, regH);
    ctx.fillStyle = '#59636e';
    ctx.font = '700 9px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('再生器', regX + regW + 4, regY + regH / 2 + 3);

    // 4. シリンダー壁
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(cylX - 2, cylTop);
    ctx.lineTo(cylX - 2, cylBottom + 2);
    ctx.lineTo(cylX + cylW + 2, cylBottom + 2);
    ctx.lineTo(cylX + cylW + 2, cylTop);
    ctx.stroke();

    // 5. ディスプレーサー（左右に気体通過用の隙間あり）
    const gap = 8;
    ctx.fillStyle = '#d0d7de';
    ctx.strokeStyle = '#59636e';
    ctx.lineWidth = 1.6;
    ctx.fillRect(cylX + gap, dispY, cylW - gap * 2, dispH);
    ctx.strokeRect(cylX + gap, dispY, cylW - gap * 2, dispH);
    // 斜線ハッチング
    ctx.strokeStyle = '#8c959f';
    ctx.lineWidth = 1;
    for (let hx = cylX + gap + 8; hx < cylX + cylW - gap; hx += 12) {
      ctx.beginPath();
      ctx.moveTo(hx, dispY);
      ctx.lineTo(hx - 8, dispY + dispH);
      ctx.stroke();
    }
    ctx.fillStyle = C.ink;
    ctx.font = '700 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ディスプレーサー', cx, dispY + dispH / 2 + 3);

    // 6. パワーピストン（気密）
    ctx.fillStyle = '#6a737d';
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 1.8;
    ctx.fillRect(cylX + 1, powerY, cylW - 2, powerH);
    ctx.strokeRect(cylX + 1, powerY, cylW - 2, powerH);

    // 7. 上部の90°位相差クランク＆フライホイール
    const crankX = cx;
    const crankY = 60;
    const fwR = 38;
    const crankR = 20;
    // 1周角（0..2PI）
    const totalPhase = ((stepIndex + (isMoving ? stepProgress : 0)) / 4) * Math.PI * 2;
    const pAngle = totalPhase;
    const dAngle = totalPhase + Math.PI / 2; // ディスプレーサーは90°先行

    ctx.fillStyle = '#eef1f4';
    ctx.strokeStyle = C.metalDark;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(crankX, crankY, fwR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // パワーピストンロッド（2本・左右）
    const pPinX = crankX + Math.cos(pAngle) * crankR;
    const pPinY = crankY + Math.sin(pAngle) * crankR;
    ctx.strokeStyle = C.workPos;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(pPinX, pPinY);
    ctx.lineTo(cx - 20, powerY);
    ctx.stroke();

    // ディスプレーサー同軸ロッド（中央貫通）
    const dPinX = crankX + Math.cos(dAngle) * crankR;
    const dPinY = crankY + Math.sin(dAngle) * crankR;
    ctx.strokeStyle = C.isochoric;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(dPinX, dPinY);
    ctx.lineTo(cx, dispY);
    ctx.stroke();

    // ピン
    for (const [px, py, col] of [[crankX, crankY, '#1f2328'], [pPinX, pPinY, C.workPos], [dPinX, dPinY, C.isochoric]]) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(px, py, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // 8. 底部バーナー（常時加熱）
    drawFlame(ctx, cx, cylBottom + 36, nowMs, 0.95);
    ctx.fillStyle = C.heat;
    ctx.font = '700 9.5px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('高温部(熱源)', cylX - 10, cylBottom - 10);

    // 工程ラベル
    const labels = ['① 定積加熱（気体を高温部へ）', '② 等温膨張（ピストン上昇）', '③ 定積冷却（気体を低温部へ）', '④ 等温圧縮（ピストン下降）'];
    ctx.fillStyle = C.ink;
    ctx.font = '800 10.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(labels[stepIndex] || 'β型スターリングエンジン', cx, 14);
  }

  // ===== 5. ビー玉スターリングエンジン（試験管＋ビー玉＋注射器＋アルコールランプ） =====
  function drawMarbleStirling(ctx, state) {
    const { w, P, V, stepIndex, stepProgress, isMoving, nowMs, vMin, vMax } = state;
    const PV = P * V;
    const tNorm = Math.min(1, Math.max(0, (PV - 1) / 24));

    const vNorm = Math.max(0, Math.min(1, (V - vMin) / Math.max(0.5, vMax - vMin)));

    // 試験管の支点（シーソー中心）
    const pivotX = 148;
    const pivotY = 148;

    // 試験管の傾き（ラジアン）：正=口側(右)下がり、負=底側(左)下がり
    // A→B(0): 右下がり(+0.16)でビー玉は右(口側) → 空気は左(炎の上)で加熱
    // B→C(1): 注射器上昇に伴い +0.16 -> -0.16 へ傾き反転
    // C→D(2): 左下がり(-0.16)でビー玉が左(底側)へ転がり落ち、空気は右(低温)へ
    // D→A(3): 注射器下降に伴い -0.16 -> +0.16 へ戻り、ビー玉も右へ戻る
    let tilt = 0.16;
    let marbleFrac = 1; // 0=左端(底側), 1=右端(口側)

    if (stepIndex === 0) {
      tilt = 0.15;
      marbleFrac = 1;
    } else if (stepIndex === 1) {
      const t = isMoving ? stepProgress : 1;
      tilt = 0.15 - 0.30 * t;
      marbleFrac = 1;
    } else if (stepIndex === 2) {
      const t = isMoving ? stepProgress : 1;
      tilt = -0.15;
      // ビー玉が重力で左へ加速転がり
      marbleFrac = 1 - t * t;
    } else {
      const t = isMoving ? stepProgress : 1;
      tilt = -0.15 + 0.30 * t;
      marbleFrac = t > 0.45 ? Math.min(1, (t - 0.45) / 0.55) : 0;
    }

    // 1. 台座＆支点スタンド
    const baseY = 304;
    ctx.fillStyle = '#424a53';
    ctx.fillRect(24, baseY, w - 48, 10);

    // 支点支柱
    ctx.strokeStyle = '#59636e';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(pivotX, baseY);
    ctx.lineTo(pivotX, pivotY);
    ctx.stroke();

    // 2. アルコールランプ（左端・試験管底の下に固定）
    const lampX = 68;
    ctx.fillStyle = '#eef1f4';
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(lampX - 24, baseY - 46, 48, 46, [10, 10, 2, 2]);
    ctx.fill();
    ctx.stroke();
    // 芯＆口金
    ctx.fillStyle = '#6a737d';
    ctx.fillRect(lampX - 7, baseY - 56, 14, 10);
    drawFlame(ctx, lampX, baseY - 58, nowMs, 0.95);
    ctx.fillStyle = '#59636e';
    ctx.font = '700 9.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('アルコールランプ', lampX, baseY + 21);

    // 3. ガラス注射器（右側に垂直固定＝パワーピストン）
    const syrX = 248;
    const syrW = 30;
    const syrBot = baseY - 10;
    const syrTop = 198;
    const syrH = syrBot - syrTop;

    // 注射器内ピストン位置（Vに完全同期）
    const plungerY = syrBot - 16 - vNorm * (syrH - 28);

    // 注射器内気体
    ctx.fillStyle = tempToColor(tNorm, 0.25);
    ctx.fillRect(syrX - syrW / 2 + 2, plungerY, syrW - 4, syrBot - plungerY);

    // 注射器外筒
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 2;
    ctx.strokeRect(syrX - syrW / 2, syrTop, syrW, syrH);
    // 目盛り線
    ctx.strokeStyle = '#8c959f';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 5; i++) {
      const my = syrBot - (i / 6) * syrH;
      ctx.beginPath();
      ctx.moveTo(syrX + syrW / 2 - 7, my);
      ctx.lineTo(syrX + syrW / 2, my);
      ctx.stroke();
    }

    // 注射器ピストン＆上向きプッシュロッド（試験管の口側を押し上げる！）
    ctx.fillStyle = '#2f363d';
    ctx.fillRect(syrX - syrW / 2 + 2, plungerY - 8, syrW - 4, 8);
    const tubeRightWorldX = pivotX + Math.cos(tilt) * 96;
    const tubeRightWorldY = pivotY + Math.sin(tilt) * 96;
    ctx.strokeStyle = '#6a737d';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(syrX, plungerY - 8);
    ctx.lineTo(syrX, Math.min(plungerY - 22, tubeRightWorldY + 14));
    ctx.stroke();

    ctx.fillStyle = '#59636e';
    ctx.font = '700 9.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('注射器ピストン', syrX, baseY + 21);

    // 4. 連通シリコンチューブ（試験管のゴム栓 → 注射器下部）
    ctx.save();
    ctx.strokeStyle = '#008560';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(tubeRightWorldX + 10, tubeRightWorldY);
    ctx.bezierCurveTo(
      tubeRightWorldX + 46, tubeRightWorldY + 10,
      syrX + 38, syrBot + 4,
      syrX + syrW / 2, syrBot - 6
    );
    ctx.stroke();
    ctx.restore();

    // 5. 揺動するガラス試験管＋ビー玉4個（ディスプレーサー）
    ctx.save();
    ctx.translate(pivotX, pivotY);
    ctx.rotate(tilt);

    const tubeLeft = -104;
    const tubeRight = 96;
    const tubeW = tubeRight - tubeLeft;
    const tubeH = 32;

    // 試験管内の気体グラデーション（左=高温赤、右=低温青）
    const tGrad = ctx.createLinearGradient(tubeLeft, 0, tubeRight, 0);
    tGrad.addColorStop(0, 'rgba(213, 94, 0, 0.30)');
    tGrad.addColorStop(0.5, tempToColor(tNorm, 0.14));
    tGrad.addColorStop(1, 'rgba(0, 114, 178, 0.24)');
    ctx.fillStyle = tGrad;
    ctx.beginPath();
    ctx.roundRect(tubeLeft, -tubeH / 2, tubeW, tubeH, [16, 2, 2, 16]);
    ctx.fill();

    // ビー玉4個（転がり位置 marbleFrac に応じて左右移動）
    const rMarble = 10.5;
    const numMarbles = 4;
    const span = (tubeW - 22) - numMarbles * (rMarble * 2);
    const startX = tubeLeft + 16 + rMarble + marbleFrac * Math.max(0, span);

    for (let i = 0; i < numMarbles; i++) {
      const mx = startX + i * (rMarble * 2 + 0.5);
      const my = 3; // 管底寄りに乗る（上側に空気通過の隙間！）
      const mGrad = ctx.createRadialGradient(mx - 3, my - 3, 1.5, mx, my, rMarble);
      mGrad.addColorStop(0, '#9bd6f5');
      mGrad.addColorStop(0.6, '#0072B2');
      mGrad.addColorStop(1, '#004872');
      ctx.fillStyle = mGrad;
      ctx.beginPath();
      ctx.arc(mx, my, rMarble, 0, Math.PI * 2);
      ctx.fill();
    }

    // 試験管ガラス輪郭
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(tubeLeft, -tubeH / 2, tubeW, tubeH, [16, 2, 2, 16]);
    ctx.stroke();

    // ゴム栓（右口）
    ctx.fillStyle = '#2f363d';
    ctx.fillRect(tubeRight - 4, -tubeH / 2 + 2, 14, tubeH - 4);

    // 支点ピン（試験管の下縁に配置してビー玉と重ならないように）
    ctx.fillStyle = '#D55E00';
    ctx.beginPath();
    ctx.arc(0, tubeH / 2 + 2, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // ラベル
    ctx.fillStyle = C.heat;
    ctx.font = '700 9.5px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('高温側', 26, 108);
    ctx.fillStyle = C.cool;
    ctx.textAlign = 'right';
    ctx.fillText('低温側（空冷）', 256, 108);

    const labels = [
      '① ビー玉は口側 → 空気が炎で加熱（定積）',
      '② 空気膨張 → 注射器上昇・試験管が傾く（等温）',
      '③ ビー玉が底へ転がる → 空気冷却（定積）',
      '④ 注射器下降 → 試験管が戻る（等温）',
    ];
    ctx.fillStyle = C.ink;
    ctx.font = '800 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(labels[stepIndex] || 'ビー玉スターリングエンジン', w / 2, 16);
  }

  window.EngineRenderer = {
    drawGenericCrank,
    drawOttoEngine,
    drawDieselEngine,
    drawStirlingBeta,
    drawMarbleStirling,
  };
})();
