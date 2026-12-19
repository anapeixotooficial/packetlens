import { createPrng } from './prng.js';
import type {
  ClassMetrics,
  Packet,
  SimConfig,
  SimResult,
  TimelinePoint,
  TrafficClass,
} from './types.js';

interface ClassSpec {
  label: string;
  loadShare: number;
  minBytes: number;
  maxBytes: number;
}

const CLASS_SPECS: Record<TrafficClass, ClassSpec> = {
  pdv: {
    label: 'PDV / Voz (Crítico)',
    loadShare: 0.12,
    minBytes: 160,
    maxBytes: 240,
  },
  cameras: {
    label: 'Câmeras IP (Streaming)',
    loadShare: 0.33,
    minBytes: 900,
    maxBytes: 1200,
  },
  backup: {
    label: 'Backups / Bulk (Best-Effort)',
    loadShare: 0.55,
    minBytes: 1380,
    maxBytes: 1500,
  },
};

const TRAFFIC_CLASSES: TrafficClass[] = ['pdv', 'cameras', 'backup'];

interface ClassAccumulator {
  generated: number;
  delivered: number;
  dropped: number;
  deliveredBytes: number;
  rtts: number[];
  jitterSum: number;
  jitterCount: number;
  lastRtt: number | null;
}

function createAccumulator(): ClassAccumulator {
  return {
    generated: 0,
    delivered: 0,
    dropped: 0,
    deliveredBytes: 0,
    rtts: [],
    jitterSum: 0,
    jitterCount: 0,
    lastRtt: null,
  };
}

function computePercentile(sortedValues: number[], percentile: number): number {
  if (sortedValues.length === 0) return 0;
  const idx = Math.min(
    sortedValues.length - 1,
    Math.floor((percentile / 100) * sortedValues.length),
  );
  return sortedValues[idx];
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Runs a discrete-time (1 ms/tick) network queue simulation comparing
 * FIFO vs LLQ + CBWFQ (QoS) across PDV/Voice, IP Cameras, and Bulk Backup traffic.
 */
export function runSimulation(input: SimConfig): SimResult {
  const config: Required<SimConfig> = {
    bandwidthMbps: Math.max(1, input.bandwidthMbps),
    congestionPct: Math.max(5, input.congestionPct),
    bufferPackets: Math.max(6, Math.round(input.bufferPackets)),
    policy: input.policy,
    baseRttMs: input.baseRttMs ?? 12,
    durationMs: Math.max(200, Math.round(input.durationMs ?? 5000)),
    seed: input.seed ?? 42,
  };

  const rand = createPrng(config.seed);
  // Link transmission capacity in bytes per 1 ms tick
  const bytesPerTick = (config.bandwidthMbps * 1_000_000) / 8 / 1000;
  const totalOfferedBytesPerTick = bytesPerTick * (config.congestionPct / 100);

  // Fractional byte credit accumulators per class for smooth Poisson-like arrivals
  const arrivalCredit: Record<TrafficClass, number> = {
    pdv: 0,
    cameras: 0,
    backup: 0,
  };

  const acc: Record<TrafficClass, ClassAccumulator> = {
    pdv: createAccumulator(),
    cameras: createAccumulator(),
    backup: createAccumulator(),
  };

  // Queues
  const fifoQueue: Packet[] = [];
  const qosQueues: Record<TrafficClass, Packet[]> = {
    pdv: [],
    cameras: [],
    backup: [],
  };

  // Buffer limits for LLQ + CBWFQ (strictly protects PDV and guarantees Cameras slice)
  const pdvBufLimit = Math.max(8, Math.round(config.bufferPackets * 0.25));
  const camBufLimit = Math.max(8, Math.round(config.bufferPackets * 0.35));
  const bulkBufLimit = Math.max(4, config.bufferPackets - pdvBufLimit - camBufLimit);
  const qosBufLimits: Record<TrafficClass, number> = {
    pdv: pdvBufLimit,
    cameras: camBufLimit,
    backup: bulkBufLimit,
  };

  let nextPacketId = 1;
  let txBudgetBytes = 0;
  let totalTransmittedBytes = 0;

  // CBWFQ deficit counters (weights: cameras 65%, backup 35%)
  let camDeficit = 0;
  let bulkDeficit = 0;

  const timeline: TimelinePoint[] = [];
  const sampleInterval = Math.max(50, Math.floor(config.durationMs / 40));
  let windowDrops = 0;
  let windowRttSum: Record<TrafficClass, number> = { pdv: 0, cameras: 0, backup: 0 };
  let windowRttCount: Record<TrafficClass, number> = { pdv: 0, cameras: 0, backup: 0 };

  const recordDelivery = (pkt: Packet, tick: number): void => {
    const queueDelayMs = tick - pkt.arrivalTick;
    const serializationMs = (pkt.sizeBytes / bytesPerTick);
    const rttMs = config.baseRttMs + queueDelayMs + serializationMs;

    const a = acc[pkt.trafficClass];
    a.delivered += 1;
    a.deliveredBytes += pkt.sizeBytes;
    a.rtts.push(rttMs);

    if (a.lastRtt !== null) {
      a.jitterSum += Math.abs(rttMs - a.lastRtt);
      a.jitterCount += 1;
    }
    a.lastRtt = rttMs;

    windowRttSum[pkt.trafficClass] += rttMs;
    windowRttCount[pkt.trafficClass] += 1;
    totalTransmittedBytes += pkt.sizeBytes;
  };

  for (let tick = 0; tick < config.durationMs; tick++) {
    // 1. Packet arrivals with mild stochastic burstiness
    // Collect arrivals across all classes and shuffle them to model asynchronous interleaving
    const arrivals: Packet[] = [];
    for (const tc of TRAFFIC_CLASSES) {
      const spec = CLASS_SPECS[tc];
      const burstFactor = 0.65 + rand() * 0.7; // mean 1.0
      arrivalCredit[tc] += totalOfferedBytesPerTick * spec.loadShare * burstFactor;

      // Generate packets while credit covers a packet size
      while (true) {
        const pktSize = Math.round(
          spec.minBytes + rand() * (spec.maxBytes - spec.minBytes),
        );
        if (arrivalCredit[tc] < pktSize) break;
        arrivalCredit[tc] -= pktSize;

        arrivals.push({
          id: nextPacketId++,
          trafficClass: tc,
          sizeBytes: pktSize,
          arrivalTick: tick,
        });
        acc[tc].generated += 1;
      }
    }

    // Fisher-Yates shuffle using deterministic PRNG so FIFO tail-drop is order-unbiased
    for (let i = arrivals.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = arrivals[i];
      arrivals[i] = arrivals[j];
      arrivals[j] = tmp;
    }

    for (const pkt of arrivals) {
      const tc = pkt.trafficClass;
      if (config.policy === 'fifo') {
        if (fifoQueue.length < config.bufferPackets) {
          fifoQueue.push(pkt);
        } else {
          acc[tc].dropped += 1;
          windowDrops += 1;
        }
      } else {
        if (qosQueues[tc].length < qosBufLimits[tc]) {
          qosQueues[tc].push(pkt);
        } else {
          acc[tc].dropped += 1;
          windowDrops += 1;
        }
      }
    }

    // 2. Packet transmission (dequeue)
    // Carry over unused partial-packet credit up to 1 MTU so low-bandwidth links still transmit smoothly
    txBudgetBytes = Math.min(txBudgetBytes + bytesPerTick, bytesPerTick + 1600);

    if (config.policy === 'fifo') {
      while (fifoQueue.length > 0 && txBudgetBytes >= fifoQueue[0].sizeBytes) {
        const pkt = fifoQueue.shift()!;
        txBudgetBytes -= pkt.sizeBytes;
        recordDelivery(pkt, tick);
      }
    } else {
      // LLQ: Strict priority for PDV/Voice (capped at 35% of link + burst to avoid starvation)
      let llqBudget = Math.max(txBudgetBytes * 0.4, 480);
      while (
        qosQueues.pdv.length > 0 &&
        txBudgetBytes >= qosQueues.pdv[0].sizeBytes &&
        llqBudget >= qosQueues.pdv[0].sizeBytes
      ) {
        const pkt = qosQueues.pdv.shift()!;
        txBudgetBytes -= pkt.sizeBytes;
        llqBudget -= pkt.sizeBytes;
        recordDelivery(pkt, tick);
      }

      // CBWFQ: Weighted Fair Queuing (Deficit Round Robin) between Cameras (65%) and Backup (35%)
      if (txBudgetBytes > 0) {
        const hasCam = qosQueues.cameras.length > 0;
        const hasBulk = qosQueues.backup.length > 0;

        if (hasCam && !hasBulk) {
          while (
            qosQueues.cameras.length > 0 &&
            txBudgetBytes >= qosQueues.cameras[0].sizeBytes
          ) {
            const pkt = qosQueues.cameras.shift()!;
            txBudgetBytes -= pkt.sizeBytes;
            recordDelivery(pkt, tick);
          }
        } else if (!hasCam && hasBulk) {
          while (
            qosQueues.backup.length > 0 &&
            txBudgetBytes >= qosQueues.backup[0].sizeBytes
          ) {
            const pkt = qosQueues.backup.shift()!;
            txBudgetBytes -= pkt.sizeBytes;
            recordDelivery(pkt, tick);
          }
        } else if (hasCam && hasBulk) {
          camDeficit += txBudgetBytes * 0.65;
          bulkDeficit += txBudgetBytes * 0.35;

          // Serve cameras first according to deficit
          while (
            qosQueues.cameras.length > 0 &&
            camDeficit >= qosQueues.cameras[0].sizeBytes &&
            txBudgetBytes >= qosQueues.cameras[0].sizeBytes
          ) {
            const pkt = qosQueues.cameras.shift()!;
            camDeficit -= pkt.sizeBytes;
            txBudgetBytes -= pkt.sizeBytes;
            recordDelivery(pkt, tick);
          }

          // Serve backup according to deficit
          while (
            qosQueues.backup.length > 0 &&
            bulkDeficit >= qosQueues.backup[0].sizeBytes &&
            txBudgetBytes >= qosQueues.backup[0].sizeBytes
          ) {
            const pkt = qosQueues.backup.shift()!;
            bulkDeficit -= pkt.sizeBytes;
            txBudgetBytes -= pkt.sizeBytes;
            recordDelivery(pkt, tick);
          }

          // Cap accumulated deficits so unused credit doesn't grow unbounded
          camDeficit = Math.min(camDeficit, 3000);
          bulkDeficit = Math.min(bulkDeficit, 3000);
        }
      }
    }

    // 3. Record timeline telemetry sample
    if ((tick + 1) % sampleInterval === 0) {
      const totalQueued =
        config.policy === 'fifo'
          ? fifoQueue.length
          : qosQueues.pdv.length + qosQueues.cameras.length + qosQueues.backup.length;

      timeline.push({
        tickMs: tick + 1,
        pdvRttMs:
          windowRttCount.pdv > 0
            ? round2(windowRttSum.pdv / windowRttCount.pdv)
            : config.baseRttMs,
        camerasRttMs:
          windowRttCount.cameras > 0
            ? round2(windowRttSum.cameras / windowRttCount.cameras)
            : config.baseRttMs,
        backupRttMs:
          windowRttCount.backup > 0
            ? round2(windowRttSum.backup / windowRttCount.backup)
            : config.baseRttMs,
        queueOccupancyPct: round2((totalQueued / config.bufferPackets) * 100),
        droppedInWindow: windowDrops,
      });

      windowDrops = 0;
      windowRttSum = { pdv: 0, cameras: 0, backup: 0 };
      windowRttCount = { pdv: 0, cameras: 0, backup: 0 };
    }
  }

  const durationSec = config.durationMs / 1000;
  const classes = {} as Record<TrafficClass, ClassMetrics>;

  let totalGen = 0;
  let totalDel = 0;
  let totalDrop = 0;
  let weightedRttSum = 0;

  for (const tc of TRAFFIC_CLASSES) {
    const a = acc[tc];
    const sorted = [...a.rtts].sort((x, y) => x - y);
    const avgRtt =
      a.rtts.length > 0
        ? a.rtts.reduce((sum, v) => sum + v, 0) / a.rtts.length
        : config.baseRttMs;
    const jitter = a.jitterCount > 0 ? a.jitterSum / a.jitterCount : 0;
    const lossPct = a.generated > 0 ? (a.dropped / a.generated) * 100 : 0;
    const throughputMbps = (a.deliveredBytes * 8) / (durationSec * 1_000_000);

    classes[tc] = {
      trafficClass: tc,
      label: CLASS_SPECS[tc].label,
      generated: a.generated,
      delivered: a.delivered,
      dropped: a.dropped,
      lossPct: round2(lossPct),
      avgRttMs: round2(avgRtt),
      p95RttMs: round2(computePercentile(sorted, 95)),
      jitterMs: round2(jitter),
      throughputMbps: round2(throughputMbps),
    };

    totalGen += a.generated;
    totalDel += a.delivered;
    totalDrop += a.dropped;
    weightedRttSum += avgRtt * a.delivered;
  }

  const totalThroughputMbps = (totalTransmittedBytes * 8) / (durationSec * 1_000_000);
  const overallAvgRtt = totalDel > 0 ? weightedRttSum / totalDel : config.baseRttMs;

  return {
    config,
    classes,
    overall: {
      generated: totalGen,
      delivered: totalDel,
      dropped: totalDrop,
      lossPct: round2(totalGen > 0 ? (totalDrop / totalGen) * 100 : 0),
      avgRttMs: round2(overallAvgRtt),
      throughputMbps: round2(totalThroughputMbps),
      linkUtilizationPct: round2(
        Math.min(100, (totalThroughputMbps / config.bandwidthMbps) * 100),
      ),
    },
    timeline,
  };
}
