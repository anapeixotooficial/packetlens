(() => {
  'use strict';

  // --- Deterministic PRNG (Mulberry32) ---
  function createPrng(seed) {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // --- Network Topology & Dijkstra ---
  const BASE_NODES = [
    { id: 'R1', label: 'R1-Acesso', role: 'access', x: 0.1, y: 0.5 },
    { id: 'R2', label: 'R2-Core N', role: 'core', x: 0.37, y: 0.22 },
    { id: 'R3', label: 'R3-Core S', role: 'core', x: 0.37, y: 0.78 },
    { id: 'R4', label: 'R4-Borda A', role: 'edge', x: 0.66, y: 0.24 },
    { id: 'R5', label: 'R5-Borda B', role: 'edge', x: 0.66, y: 0.76 },
    { id: 'R6', label: 'R6-DC', role: 'datacenter', x: 0.9, y: 0.5 },
  ];

  const BASE_LINKS = [
    { id: 'L1', from: 'R1', to: 'R2', cost: 10, latencyMs: 4, active: true },
    { id: 'L2', from: 'R1', to: 'R3', cost: 18, latencyMs: 7, active: true },
    { id: 'L3', from: 'R2', to: 'R4', cost: 10, latencyMs: 4, active: true },
    { id: 'L4', from: 'R2', to: 'R3', cost: 8, latencyMs: 3, active: true },
    { id: 'L5', from: 'R3', to: 'R5', cost: 14, latencyMs: 6, active: true },
    { id: 'L6', from: 'R4', to: 'R5', cost: 9, latencyMs: 3, active: true },
    { id: 'L7', from: 'R4', to: 'R6', cost: 10, latencyMs: 4, active: true },
    { id: 'L8', from: 'R5', to: 'R6', cost: 15, latencyMs: 6, active: true },
  ];

  function computeShortestPath(nodes, links, source, target) {
    const dist = new Map();
    const prevNode = new Map();
    const prevLink = new Map();
    const unvisited = new Set();

    nodes.forEach((n) => {
      dist.set(n.id, Infinity);
      prevNode.set(n.id, null);
      prevLink.set(n.id, null);
      unvisited.add(n.id);
    });
    dist.set(source, 0);

    while (unvisited.size > 0) {
      let current = null;
      let best = Infinity;
      for (const id of unvisited) {
        const d = dist.get(id);
        if (d < best) {
          best = d;
          current = id;
        }
      }
      if (!current || best === Infinity || current === target) break;
      unvisited.delete(current);

      for (const link of links) {
        if (!link.active) continue;
        let nb = null;
        if (link.from === current) nb = link.to;
        else if (link.to === current) nb = link.from;
        if (!nb || !unvisited.has(nb)) continue;
        const alt = best + link.cost;
        if (alt < dist.get(nb)) {
          dist.set(nb, alt);
          prevNode.set(nb, current);
          prevLink.set(nb, link);
        }
      }
    }

    const path = [];
    const linkIds = [];
    let totalLatencyMs = 0;
    let curr = target;
    while (curr) {
      path.unshift(curr);
      const lk = prevLink.get(curr);
      if (lk) {
        linkIds.unshift(lk.id);
        totalLatencyMs += lk.latencyMs;
      }
      curr = prevNode.get(curr);
    }

    return {
      path,
      linkIds,
      totalCost: dist.get(target),
      totalLatencyMs,
      hopCount: Math.max(0, path.length - 1),
    };
  }

  // --- Discrete-Time Queue Simulator (matches src/sim/engine.ts) ---
  const CLASS_SPECS = {
    pdv: { loadShare: 0.12, minBytes: 160, maxBytes: 240, color: '#38bdf8' },
    cameras: { loadShare: 0.33, minBytes: 900, maxBytes: 1200, color: '#fbbf24' },
    backup: { loadShare: 0.55, minBytes: 1380, maxBytes: 1500, color: '#c084fc' },
  };
  const CLASSES = ['pdv', 'cameras', 'backup'];

  function round2(v) {
    return Math.round(v * 100) / 100;
  }

  function runSimulation(cfg) {
    const rand = createPrng(cfg.seed || 2026);
    const durationMs = cfg.durationMs || 3500;
    const baseRttMs = cfg.baseRttMs || 12;
    const bytesPerTick = (cfg.bandwidthMbps * 1_000_000) / 8 / 1000;
    const totalOffered = bytesPerTick * (cfg.congestionPct / 100);

    const credit = { pdv: 0, cameras: 0, backup: 0 };
    const acc = {
      pdv: { gen: 0, del: 0, drop: 0, bytes: 0, rttSum: 0, jitterSum: 0, jCount: 0, lastRtt: null },
      cameras: { gen: 0, del: 0, drop: 0, bytes: 0, rttSum: 0, jitterSum: 0, jCount: 0, lastRtt: null },
      backup: { gen: 0, del: 0, drop: 0, bytes: 0, rttSum: 0, jitterSum: 0, jCount: 0, lastRtt: null },
    };

    const fifoQ = [];
    const qosQ = { pdv: [], cameras: [], backup: [] };
    const pdvLim = Math.max(8, Math.round(cfg.bufferPackets * 0.25));
    const camLim = Math.max(8, Math.round(cfg.bufferPackets * 0.35));
    const bulkLim = Math.max(4, cfg.bufferPackets - pdvLim - camLim);
    const qosLim = { pdv: pdvLim, cameras: camLim, backup: bulkLim };

    let txBudget = 0;
    let camDeficit = 0;
    let bulkDeficit = 0;
    let totalTxBytes = 0;

    const timeline = [];
    const sampleStep = Math.floor(durationMs / 35);
    let wSum = { pdv: 0, cameras: 0, backup: 0 };
    let wCnt = { pdv: 0, cameras: 0, backup: 0 };

    function deliver(pkt, tick) {
      const rtt = baseRttMs + (tick - pkt.arrivalTick) + pkt.sizeBytes / bytesPerTick;
      const a = acc[pkt.tc];
      a.del += 1;
      a.bytes += pkt.sizeBytes;
      a.rttSum += rtt;
      if (a.lastRtt !== null) {
        a.jitterSum += Math.abs(rtt - a.lastRtt);
        a.jCount += 1;
      }
      a.lastRtt = rtt;
      wSum[pkt.tc] += rtt;
      wCnt[pkt.tc] += 1;
      totalTxBytes += pkt.sizeBytes;
    }

    for (let tick = 0; tick < durationMs; tick++) {
      const arrivals = [];
      for (const tc of CLASSES) {
        const sp = CLASS_SPECS[tc];
        credit[tc] += totalOffered * sp.loadShare * (0.65 + rand() * 0.7);
        while (true) {
          const sz = Math.round(sp.minBytes + rand() * (sp.maxBytes - sp.minBytes));
          if (credit[tc] < sz) break;
          credit[tc] -= sz;
          arrivals.push({ tc, sizeBytes: sz, arrivalTick: tick });
          acc[tc].gen += 1;
        }
      }

      for (let i = arrivals.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        const tmp = arrivals[i];
        arrivals[i] = arrivals[j];
        arrivals[j] = tmp;
      }

      for (const pkt of arrivals) {
        if (cfg.policy === 'fifo') {
          if (fifoQ.length < cfg.bufferPackets) fifoQ.push(pkt);
          else acc[pkt.tc].drop += 1;
        } else {
          if (qosQ[pkt.tc].length < qosLim[pkt.tc]) qosQ[pkt.tc].push(pkt);
          else acc[pkt.tc].drop += 1;
        }
      }

      txBudget = Math.min(txBudget + bytesPerTick, bytesPerTick + 1600);

      if (cfg.policy === 'fifo') {
        while (fifoQ.length > 0 && txBudget >= fifoQ[0].sizeBytes) {
          const p = fifoQ.shift();
          txBudget -= p.sizeBytes;
          deliver(p, tick);
        }
      } else {
        let llqBudget = Math.max(txBudget * 0.4, 480);
        while (qosQ.pdv.length > 0 && txBudget >= qosQ.pdv[0].sizeBytes && llqBudget >= qosQ.pdv[0].sizeBytes) {
          const p = qosQ.pdv.shift();
          txBudget -= p.sizeBytes;
          llqBudget -= p.sizeBytes;
          deliver(p, tick);
        }

        if (txBudget > 0) {
          const hasCam = qosQ.cameras.length > 0;
          const hasBulk = qosQ.backup.length > 0;
          if (hasCam && !hasBulk) {
            while (qosQ.cameras.length > 0 && txBudget >= qosQ.cameras[0].sizeBytes) {
              const p = qosQ.cameras.shift();
              txBudget -= p.sizeBytes;
              deliver(p, tick);
            }
          } else if (!hasCam && hasBulk) {
            while (qosQ.backup.length > 0 && txBudget >= qosQ.backup[0].sizeBytes) {
              const p = qosQ.backup.shift();
              txBudget -= p.sizeBytes;
              deliver(p, tick);
            }
          } else if (hasCam && hasBulk) {
            camDeficit += txBudget * 0.65;
            bulkDeficit += txBudget * 0.35;
            while (qosQ.cameras.length > 0 && camDeficit >= qosQ.cameras[0].sizeBytes && txBudget >= qosQ.cameras[0].sizeBytes) {
              const p = qosQ.cameras.shift();
              camDeficit -= p.sizeBytes;
              txBudget -= p.sizeBytes;
              deliver(p, tick);
            }
            while (qosQ.backup.length > 0 && bulkDeficit >= qosQ.backup[0].sizeBytes && txBudget >= qosQ.backup[0].sizeBytes) {
              const p = qosQ.backup.shift();
              bulkDeficit -= p.sizeBytes;
              txBudget -= p.sizeBytes;
              deliver(p, tick);
            }
            camDeficit = Math.min(camDeficit, 3000);
            bulkDeficit = Math.min(bulkDeficit, 3000);
          }
        }
      }

      if ((tick + 1) % sampleStep === 0) {
        timeline.push({
          pdv: wCnt.pdv > 0 ? wSum.pdv / wCnt.pdv : baseRttMs,
          cameras: wCnt.cameras > 0 ? wSum.cameras / wCnt.cameras : baseRttMs,
          backup: wCnt.backup > 0 ? wSum.backup / wCnt.backup : baseRttMs,
        });
        wSum = { pdv: 0, cameras: 0, backup: 0 };
        wCnt = { pdv: 0, cameras: 0, backup: 0 };
      }
    }

    const classes = {};
    for (const tc of CLASSES) {
      const a = acc[tc];
      classes[tc] = {
        avgRttMs: round2(a.del > 0 ? a.rttSum / a.del : baseRttMs),
        jitterMs: round2(a.jCount > 0 ? a.jitterSum / a.jCount : 0),
        lossPct: round2(a.gen > 0 ? (a.drop / a.gen) * 100 : 0),
      };
    }

    const utilPct = Math.min(
      100,
      round2(((totalTxBytes * 8) / ((durationMs / 1000) * 1_000_000) / cfg.bandwidthMbps) * 100),
    );

    return { classes, timeline, utilPct };
  }

  // --- UI State ---
  const state = {
    policy: 'fifo',
    bandwidthMbps: 20,
    congestionPct: 135,
    bufferPackets: 60,
    linkL3Down: false,
    route: null,
    simResult: null,
    altResult: null,
  };

  // DOM References
  const elBandwidth = document.getElementById('slider-bandwidth');
  const elCongestion = document.getElementById('slider-congestion');
  const elBuffer = document.getElementById('slider-buffer');
  const outBandwidth = document.getElementById('out-bandwidth');
  const outCongestion = document.getElementById('out-congestion');
  const outBuffer = document.getElementById('out-buffer');
  const btnFailover = document.getElementById('btn-failover');
  const btnReset = document.getElementById('btn-reset');
  const ariaStatus = document.getElementById('aria-status');
  const routeStatusPill = document.getElementById('route-status-pill');
  const topoCanvas = document.getElementById('topology-canvas');
  const sparkCanvas = document.getElementById('sparkline-canvas');

  function announce(msg) {
    ariaStatus.textContent = msg;
  }

  function getActiveLinks() {
    return BASE_LINKS.map((l) => ({
      ...l,
      active: l.id === 'L3' ? !state.linkL3Down : true,
    }));
  }

  function recomputeAll(reason) {
    const links = getActiveLinks();
    state.route = computeShortestPath(BASE_NODES, links, 'R1', 'R6');

    const baseCfg = {
      bandwidthMbps: state.bandwidthMbps,
      congestionPct: state.congestionPct,
      bufferPackets: state.bufferPackets,
      baseRttMs: state.route.totalLatencyMs,
      durationMs: 3000,
      seed: 2026,
    };

    state.simResult = runSimulation({ ...baseCfg, policy: state.policy });
    const otherPolicy = state.policy === 'fifo' ? 'llq_cbwfq' : 'fifo';
    state.altResult = runSimulation({ ...baseCfg, policy: otherPolicy });

    updateUI();
    drawSparkline();
    if (reason) announce(reason);
  }

  function updateUI() {
    const r = state.route;
    const res = state.simResult;
    const alt = state.altResult;

    document.getElementById('route-path-text').textContent = r.path.join(' → ');
    document.getElementById('route-hops').textContent = String(r.hopCount);
    document.getElementById('route-cost').textContent = String(r.totalCost);
    document.getElementById('route-latency').textContent = `${r.totalLatencyMs} ms`;
    document.getElementById('util-badge').textContent = `Utilização do Link: ${res.utilPct}%`;

    if (state.linkL3Down) {
      routeStatusPill.textContent = 'Failover Ativo (L3 Offline)';
      routeStatusPill.className = 'pill pill-warn';
      btnFailover.textContent = 'Restaurar Link Primário (L3: R2 ↔ R4)';
      btnFailover.setAttribute('aria-pressed', 'true');
    } else {
      routeStatusPill.textContent = 'Rota Primária Ativa';
      routeStatusPill.className = 'pill pill-ok';
      btnFailover.textContent = 'Simular Queda de Link (L3: R2 ↔ R4)';
      btnFailover.setAttribute('aria-pressed', 'false');
    }

    // Metrics Cards
    document.getElementById('m-pdv-rtt').textContent = `${res.classes.pdv.avgRttMs} ms`;
    document.getElementById('m-pdv-jitter').textContent = `${res.classes.pdv.jitterMs} ms`;
    document.getElementById('m-pdv-loss').textContent = `${res.classes.pdv.lossPct}%`;

    document.getElementById('m-cam-rtt').textContent = `${res.classes.cameras.avgRttMs} ms`;
    document.getElementById('m-cam-jitter').textContent = `${res.classes.cameras.jitterMs} ms`;
    document.getElementById('m-cam-loss').textContent = `${res.classes.cameras.lossPct}%`;

    document.getElementById('m-bulk-rtt').textContent = `${res.classes.backup.avgRttMs} ms`;
    document.getElementById('m-bulk-jitter').textContent = `${res.classes.backup.jitterMs} ms`;
    document.getElementById('m-bulk-loss').textContent = `${res.classes.backup.lossPct}%`;

    const fifoRes = state.policy === 'fifo' ? res : alt;
    const qosRes = state.policy === 'llq_cbwfq' ? res : alt;
    const rttRed =
      fifoRes.classes.pdv.avgRttMs > 0
        ? Math.round(((fifoRes.classes.pdv.avgRttMs - qosRes.classes.pdv.avgRttMs) / fifoRes.classes.pdv.avgRttMs) * 100)
        : 0;
    const lossRed =
      fifoRes.classes.pdv.lossPct > 0
        ? Math.round(((fifoRes.classes.pdv.lossPct - qosRes.classes.pdv.lossPct) / fifoRes.classes.pdv.lossPct) * 100)
        : 0;

    document.getElementById('m-pdv-delta').textContent =
      state.policy === 'llq_cbwfq'
        ? `LLQ reduz RTT em ${rttRed}% e perda em ${lossRed}% vs. FIFO.`
        : `Com LLQ+CBWFQ, o RTT cairia para ${qosRes.classes.pdv.avgRttMs} ms (${rttRed}% menor).`;

    document.getElementById('comparison-banner').textContent =
      `PDV: FIFO ${fifoRes.classes.pdv.avgRttMs} ms (${fifoRes.classes.pdv.lossPct}% perda) vs. QoS ${qosRes.classes.pdv.avgRttMs} ms (${qosRes.classes.pdv.lossPct}% perda)`;
  }

  // --- Sparkline Chart ---
  function drawSparkline() {
    const ctx = sparkCanvas.getContext('2d');
    const w = sparkCanvas.width;
    const h = sparkCanvas.height;
    ctx.clearRect(0, 0, w, h);

    const tl = state.simResult.timeline;
    if (!tl.length) return;

    const pad = { top: 20, right: 20, bottom: 26, left: 48 };
    const plotW = w - pad.left - pad.right;
    const plotH = h - pad.top - pad.bottom;

    let maxVal = 30;
    for (const pt of tl) {
      maxVal = Math.max(maxVal, pt.pdv, pt.cameras, pt.backup);
    }
    maxVal = Math.ceil(maxVal / 10) * 10;

    // Grid lines
    ctx.strokeStyle = '#1e293b';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '12px Segoe UI, sans-serif';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = pad.top + (plotH * i) / 4;
      const val = Math.round(maxVal * (1 - i / 4));
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(w - pad.right, y);
      ctx.stroke();
      ctx.fillText(`${val} ms`, 6, y + 4);
    }

    const series = [
      { key: 'backup', color: '#c084fc' },
      { key: 'cameras', color: '#fbbf24' },
      { key: 'pdv', color: '#38bdf8' },
    ];

    for (const s of series) {
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      tl.forEach((pt, idx) => {
        const x = pad.left + (idx / Math.max(1, tl.length - 1)) * plotW;
        const y = pad.top + plotH - (pt[s.key] / maxVal) * plotH;
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
  }

  // --- Animated Topology Canvas ---
  const animatedPackets = [];
  const dropParticles = [];
  let lastSpawn = 0;

  function spawnVisualPacket(now) {
    if (!state.route || state.route.path.length < 2) return;
    const r = Math.random();
    let tc = 'backup';
    if (r < 0.28) tc = 'pdv';
    else if (r < 0.62) tc = 'cameras';

    const lossProb = (state.simResult?.classes[tc]?.lossPct || 0) / 100;
    const willDrop = Math.random() < lossProb;
    const speedBase = state.policy === 'llq_cbwfq' && tc === 'pdv' ? 0.018 : 0.011;

    animatedPackets.push({
      tc,
      color: CLASS_SPECS[tc].color,
      progress: 0,
      speed: speedBase + Math.random() * 0.004,
      willDrop,
      dropAt: 0.42 + Math.random() * 0.14,
      createdAt: now,
    });
  }

  function renderTopology(now) {
    const ctx = topoCanvas.getContext('2d');
    const w = topoCanvas.width;
    const h = topoCanvas.height;
    ctx.clearRect(0, 0, w, h);

    const links = getActiveLinks();
    const activeLinkSet = new Set(state.route ? state.route.linkIds : []);
    const nodeMap = new Map(BASE_NODES.map((n) => [n.id, { ...n, px: n.x * w, py: n.y * h }]));

    // Draw links
    for (const lk of links) {
      const a = nodeMap.get(lk.from);
      const b = nodeMap.get(lk.to);
      const isRoute = activeLinkSet.has(lk.id);

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(a.px, a.py);
      ctx.lineTo(b.px, b.py);

      if (!lk.active) {
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 6]);
      } else if (isRoute) {
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 4;
      } else {
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 2;
      }
      ctx.stroke();
      ctx.restore();

      // Link label
      const mx = (a.px + b.px) / 2;
      const my = (a.py + b.py) / 2;
      ctx.fillStyle = !lk.active ? '#fca5a5' : isRoute ? '#a7f3d0' : '#94a3b8';
      ctx.font = 'bold 11px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(!lk.active ? `${lk.id} ✕ FALHA` : `${lk.id} (${lk.latencyMs}ms)`, mx, my - 6);
    }

    // Spawn packets proportionally to congestion
    const spawnInterval = Math.max(70, 260 - state.congestionPct);
    if (now - lastSpawn > spawnInterval && animatedPackets.length < 48) {
      spawnVisualPacket(now);
      lastSpawn = now;
    }

    // Move & draw packets along active route
    const routeNodes = (state.route?.path || []).map((id) => nodeMap.get(id));
    const segments = Math.max(1, routeNodes.length - 1);

    for (let i = animatedPackets.length - 1; i >= 0; i--) {
      const p = animatedPackets[i];
      p.progress += p.speed;

      const scaled = Math.min(0.999, p.progress) * segments;
      const segIdx = Math.floor(scaled);
      const localT = scaled - segIdx;
      const fromN = routeNodes[segIdx];
      const toN = routeNodes[Math.min(routeNodes.length - 1, segIdx + 1)];
      if (!fromN || !toN) {
        animatedPackets.splice(i, 1);
        continue;
      }

      const px = fromN.px + (toN.px - fromN.px) * localT;
      const py = fromN.py + (toN.py - fromN.py) * localT;

      if (p.willDrop && p.progress >= p.dropAt) {
        dropParticles.push({ x: px, y: py, vy: 0.7, alpha: 1 });
        animatedPackets.splice(i, 1);
        continue;
      }

      if (p.progress >= 1) {
        animatedPackets.splice(i, 1);
        continue;
      }

      ctx.beginPath();
      ctx.fillStyle = p.color;
      ctx.arc(px, py, p.tc === 'pdv' ? 5.5 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0b1120';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Draw drop particles
    for (let i = dropParticles.length - 1; i >= 0; i--) {
      const d = dropParticles[i];
      d.y += d.vy;
      d.alpha -= 0.025;
      if (d.alpha <= 0) {
        dropParticles.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = d.alpha;
      ctx.fillStyle = '#f87171';
      ctx.font = 'bold 14px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('✕', d.x, d.y);
      ctx.restore();
    }

    // Draw router nodes on top
    for (const n of nodeMap.values()) {
      ctx.beginPath();
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = state.route?.path.includes(n.id) ? '#38bdf8' : '#475569';
      ctx.lineWidth = 3;
      ctx.arc(n.px, n.py, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 12px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(n.id, n.px, n.py + 4);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '11px Segoe UI, sans-serif';
      ctx.fillText(n.label, n.px, n.py + 38);
    }

    requestAnimationFrame(renderTopology);
  }

  // --- Event Listeners ---
  document.querySelectorAll('input[name="policy"]').forEach((radio) => {
    radio.addEventListener('change', (e) => {
      state.policy = e.target.value;
      const label = state.policy === 'fifo' ? 'FIFO sem QoS' : 'LLQ mais CBWFQ com QoS';
      recomputeAll(`Política alterada para ${label}.`);
    });
  });

  elBandwidth.addEventListener('input', () => {
    state.bandwidthMbps = Number(elBandwidth.value);
    outBandwidth.textContent = `${state.bandwidthMbps} Mbps`;
    recomputeAll(`Largura de banda ajustada para ${state.bandwidthMbps} Mbps.`);
  });

  elCongestion.addEventListener('input', () => {
    state.congestionPct = Number(elCongestion.value);
    outCongestion.textContent = `${state.congestionPct}%`;
    recomputeAll(`Carga ajustada para ${state.congestionPct} por cento.`);
  });

  elBuffer.addEventListener('input', () => {
    state.bufferPackets = Number(elBuffer.value);
    outBuffer.textContent = `${state.bufferPackets} pacotes`;
    recomputeAll(`Buffer ajustado para ${state.bufferPackets} pacotes.`);
  });

  btnFailover.addEventListener('click', () => {
    state.linkL3Down = !state.linkL3Down;
    recomputeAll(
      state.linkL3Down
        ? 'Queda no link L3 simulada. Rota recalculada por Dijkstra via contingência.'
        : 'Link L3 restaurado. Tráfego voltou para a rota primária.',
    );
  });

  btnReset.addEventListener('click', () => {
    state.policy = 'fifo';
    state.bandwidthMbps = 20;
    state.congestionPct = 135;
    state.bufferPackets = 60;
    state.linkL3Down = false;
    document.getElementById('policy-fifo').checked = true;
    elBandwidth.value = '20';
    elCongestion.value = '135';
    elBuffer.value = '60';
    outBandwidth.textContent = '20 Mbps';
    outCongestion.textContent = '135%';
    outBuffer.textContent = '60 pacotes';
    recomputeAll('Cenário padrão restaurado.');
  });

  // Initialize
  recomputeAll();
  requestAnimationFrame(renderTopology);
})();
