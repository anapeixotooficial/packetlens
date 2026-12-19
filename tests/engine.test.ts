import { describe, expect, it } from 'vitest';
import { runSimulation } from '../src/sim/engine.js';

describe('PacketLens Queue Simulation Engine', () => {
  it('is 100% deterministic for the same seed and configuration', () => {
    const cfg = {
      bandwidthMbps: 50,
      congestionPct: 125,
      bufferPackets: 60,
      policy: 'llq_cbwfq' as const,
      durationMs: 2500,
      seed: 1337,
    };

    const runA = runSimulation(cfg);
    const runB = runSimulation(cfg);

    expect(runA).toEqual(runB);
  });

  it('exhibits significant packet loss and high PDV RTT under FIFO congestion', () => {
    const fifo = runSimulation({
      bandwidthMbps: 20,
      congestionPct: 135,
      bufferPackets: 60,
      policy: 'fifo',
      baseRttMs: 12,
      durationMs: 4000,
      seed: 2026,
    });

    expect(fifo.overall.dropped).toBeGreaterThan(0);
    expect(fifo.overall.lossPct).toBeGreaterThan(10);
    expect(fifo.classes.pdv.lossPct).toBeGreaterThan(5);
    expect(fifo.classes.pdv.avgRttMs).toBeGreaterThan(25);
  });

  it('dramatically reduces PDV RTT, jitter, and packet loss under LLQ + CBWFQ', () => {
    const baseCfg = {
      bandwidthMbps: 20,
      congestionPct: 135,
      bufferPackets: 60,
      baseRttMs: 12,
      durationMs: 4000,
      seed: 2026,
    };

    const fifo = runSimulation({ ...baseCfg, policy: 'fifo' });
    const qos = runSimulation({ ...baseCfg, policy: 'llq_cbwfq' });

    // PDV critical traffic must be strongly protected
    expect(qos.classes.pdv.avgRttMs).toBeLessThan(fifo.classes.pdv.avgRttMs * 0.5);
    expect(qos.classes.pdv.jitterMs).toBeLessThan(fifo.classes.pdv.jitterMs * 0.6);
    expect(qos.classes.pdv.lossPct).toBeLessThan(1.0);
    expect(qos.classes.pdv.lossPct).toBeLessThan(fifo.classes.pdv.lossPct * 0.1);

    // Bulk/Backup absorbs congestion drops in QoS mode
    expect(qos.classes.backup.lossPct).toBeGreaterThan(qos.classes.pdv.lossPct);
  });

  it('delivers virtually zero loss when offered load is well below link capacity', () => {
    const lowLoad = runSimulation({
      bandwidthMbps: 100,
      congestionPct: 45,
      bufferPackets: 60,
      policy: 'fifo',
      durationMs: 2000,
      seed: 7,
    });

    expect(lowLoad.overall.lossPct).toBeLessThan(0.5);
    expect(lowLoad.classes.pdv.avgRttMs).toBeLessThan(16);
    expect(lowLoad.timeline.length).toBeGreaterThan(10);
  });
});
