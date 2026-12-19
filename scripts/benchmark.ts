import { runSimulation } from '../src/sim/engine.js';

export interface BenchmarkSummary {
  rounds: number;
  bandwidthMbps: number;
  congestionPct: number;
  bufferPackets: number;
  durationMs: number;
  fifo: {
    pdvRttMs: number;
    pdvJitterMs: number;
    pdvLossPct: number;
    camRttMs: number;
    camLossPct: number;
    bulkRttMs: number;
    bulkLossPct: number;
    overallLossPct: number;
  };
  qos: {
    pdvRttMs: number;
    pdvJitterMs: number;
    pdvLossPct: number;
    camRttMs: number;
    camLossPct: number;
    bulkRttMs: number;
    bulkLossPct: number;
    overallLossPct: number;
  };
  improvements: {
    pdvRttReductionPct: number;
    pdvJitterReductionPct: number;
    pdvLossReductionPct: number;
    camLossReductionPct: number;
  };
}

function mean(values: number[]): number {
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function pctReduction(before: number, after: number): number {
  if (before === 0) return 0;
  return round2(((before - after) / before) * 100);
}

export function runBenchmark(rounds = 30): BenchmarkSummary {
  const bandwidthMbps = 20;
  const congestionPct = 135;
  const bufferPackets = 60;
  const durationMs = 4000;

  const fifoPdvRtt: number[] = [];
  const fifoPdvJitter: number[] = [];
  const fifoPdvLoss: number[] = [];
  const fifoCamRtt: number[] = [];
  const fifoCamLoss: number[] = [];
  const fifoBulkRtt: number[] = [];
  const fifoBulkLoss: number[] = [];
  const fifoOverallLoss: number[] = [];

  const qosPdvRtt: number[] = [];
  const qosPdvJitter: number[] = [];
  const qosPdvLoss: number[] = [];
  const qosCamRtt: number[] = [];
  const qosCamLoss: number[] = [];
  const qosBulkRtt: number[] = [];
  const qosBulkLoss: number[] = [];
  const qosOverallLoss: number[] = [];

  for (let i = 0; i < rounds; i++) {
    const seed = 1000 + i * 37;
    const fifoRes = runSimulation({
      bandwidthMbps,
      congestionPct,
      bufferPackets,
      policy: 'fifo',
      baseRttMs: 12,
      durationMs,
      seed,
    });
    const qosRes = runSimulation({
      bandwidthMbps,
      congestionPct,
      bufferPackets,
      policy: 'llq_cbwfq',
      baseRttMs: 12,
      durationMs,
      seed,
    });

    fifoPdvRtt.push(fifoRes.classes.pdv.avgRttMs);
    fifoPdvJitter.push(fifoRes.classes.pdv.jitterMs);
    fifoPdvLoss.push(fifoRes.classes.pdv.lossPct);
    fifoCamRtt.push(fifoRes.classes.cameras.avgRttMs);
    fifoCamLoss.push(fifoRes.classes.cameras.lossPct);
    fifoBulkRtt.push(fifoRes.classes.backup.avgRttMs);
    fifoBulkLoss.push(fifoRes.classes.backup.lossPct);
    fifoOverallLoss.push(fifoRes.overall.lossPct);

    qosPdvRtt.push(qosRes.classes.pdv.avgRttMs);
    qosPdvJitter.push(qosRes.classes.pdv.jitterMs);
    qosPdvLoss.push(qosRes.classes.pdv.lossPct);
    qosCamRtt.push(qosRes.classes.cameras.avgRttMs);
    qosCamLoss.push(qosRes.classes.cameras.lossPct);
    qosBulkRtt.push(qosRes.classes.backup.avgRttMs);
    qosBulkLoss.push(qosRes.classes.backup.lossPct);
    qosOverallLoss.push(qosRes.overall.lossPct);
  }

  const fifo = {
    pdvRttMs: round2(mean(fifoPdvRtt)),
    pdvJitterMs: round2(mean(fifoPdvJitter)),
    pdvLossPct: round2(mean(fifoPdvLoss)),
    camRttMs: round2(mean(fifoCamRtt)),
    camLossPct: round2(mean(fifoCamLoss)),
    bulkRttMs: round2(mean(fifoBulkRtt)),
    bulkLossPct: round2(mean(fifoBulkLoss)),
    overallLossPct: round2(mean(fifoOverallLoss)),
  };

  const qos = {
    pdvRttMs: round2(mean(qosPdvRtt)),
    pdvJitterMs: round2(mean(qosPdvJitter)),
    pdvLossPct: round2(mean(qosPdvLoss)),
    camRttMs: round2(mean(qosCamRtt)),
    camLossPct: round2(mean(qosCamLoss)),
    bulkRttMs: round2(mean(qosBulkRtt)),
    bulkLossPct: round2(mean(qosBulkLoss)),
    overallLossPct: round2(mean(qosOverallLoss)),
  };

  return {
    rounds,
    bandwidthMbps,
    congestionPct,
    bufferPackets,
    durationMs,
    fifo,
    qos,
    improvements: {
      pdvRttReductionPct: pctReduction(fifo.pdvRttMs, qos.pdvRttMs),
      pdvJitterReductionPct: pctReduction(fifo.pdvJitterMs, qos.pdvJitterMs),
      pdvLossReductionPct: pctReduction(fifo.pdvLossPct, qos.pdvLossPct),
      camLossReductionPct: pctReduction(fifo.camLossPct, qos.camLossPct),
    },
  };
}

// Run when invoked directly via tsx
const isDirect = process.argv[1]?.endsWith('benchmark.ts');
if (isDirect) {
  const s = runBenchmark(30);
  console.log('\n=== PacketLens Benchmark (30 rodadas determinísticas) ===');
  console.log(
    `Cenário: Link ${s.bandwidthMbps} Mbps | Carga ${s.congestionPct}% | Buffer ${s.bufferPackets} pacotes | Duração ${s.durationMs} ms\n`,
  );
  console.table([
    {
      Métrica: 'PDV / Voz — RTT Médio (ms)',
      FIFO: s.fifo.pdvRttMs,
      'LLQ + CBWFQ': s.qos.pdvRttMs,
      'Redução (%)': `${s.improvements.pdvRttReductionPct}%`,
    },
    {
      Métrica: 'PDV / Voz — Jitter Médio (ms)',
      FIFO: s.fifo.pdvJitterMs,
      'LLQ + CBWFQ': s.qos.pdvJitterMs,
      'Redução (%)': `${s.improvements.pdvJitterReductionPct}%`,
    },
    {
      Métrica: 'PDV / Voz — Perda de Pacotes (%)',
      FIFO: s.fifo.pdvLossPct,
      'LLQ + CBWFQ': s.qos.pdvLossPct,
      'Redução (%)': `${s.improvements.pdvLossReductionPct}%`,
    },
    {
      Métrica: 'Câmeras IP — RTT Médio (ms)',
      FIFO: s.fifo.camRttMs,
      'LLQ + CBWFQ': s.qos.camRttMs,
      'Redução (%)': `${pctReduction(s.fifo.camRttMs, s.qos.camRttMs)}%`,
    },
    {
      Métrica: 'Câmeras IP — Perda de Pacotes (%)',
      FIFO: s.fifo.camLossPct,
      'LLQ + CBWFQ': s.qos.camLossPct,
      'Redução (%)': `${s.improvements.camLossReductionPct}%`,
    },
    {
      Métrica: 'Backups / Bulk — RTT Médio (ms)',
      FIFO: s.fifo.bulkRttMs,
      'LLQ + CBWFQ': s.qos.bulkRttMs,
      'Redução (%)': `${pctReduction(s.fifo.bulkRttMs, s.qos.bulkRttMs)}%`,
    },
    {
      Métrica: 'Backups / Bulk — Perda de Pacotes (%)',
      FIFO: s.fifo.bulkLossPct,
      'LLQ + CBWFQ': s.qos.bulkLossPct,
      'Redução (%)': `${pctReduction(s.fifo.bulkLossPct, s.qos.bulkLossPct)}%`,
    },
  ]);
}
