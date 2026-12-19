export type TrafficClass = 'pdv' | 'cameras' | 'backup';

export type QueuePolicy = 'fifo' | 'llq_cbwfq';

export interface SimConfig {
  /** Link bandwidth in Mbps (e.g., 10 to 1000) */
  bandwidthMbps: number;
  /** Offered load as percentage of link bandwidth (e.g., 30 to 180) */
  congestionPct: number;
  /** Total queue buffer capacity in packets */
  bufferPackets: number;
  /** Scheduling discipline */
  policy: QueuePolicy;
  /** Base propagation RTT in milliseconds (without queueing delay) */
  baseRttMs?: number;
  /** Simulation duration in milliseconds (1 tick = 1 ms) */
  durationMs?: number;
  /** Deterministic PRNG seed */
  seed?: number;
}

export interface Packet {
  id: number;
  trafficClass: TrafficClass;
  sizeBytes: number;
  arrivalTick: number;
}

export interface ClassMetrics {
  trafficClass: TrafficClass;
  label: string;
  generated: number;
  delivered: number;
  dropped: number;
  lossPct: number;
  avgRttMs: number;
  p95RttMs: number;
  jitterMs: number;
  throughputMbps: number;
}

export interface TimelinePoint {
  tickMs: number;
  pdvRttMs: number;
  camerasRttMs: number;
  backupRttMs: number;
  queueOccupancyPct: number;
  droppedInWindow: number;
}

export interface SimResult {
  config: Required<SimConfig>;
  classes: Record<TrafficClass, ClassMetrics>;
  overall: {
    generated: number;
    delivered: number;
    dropped: number;
    lossPct: number;
    avgRttMs: number;
    throughputMbps: number;
    linkUtilizationPct: number;
  };
  timeline: TimelinePoint[];
}

export interface TopologyNode {
  id: string;
  label: string;
  role: 'access' | 'core' | 'edge' | 'datacenter';
  x: number;
  y: number;
}

export interface TopologyLink {
  id: string;
  from: string;
  to: string;
  cost: number;
  latencyMs: number;
  bandwidthMbps: number;
  active: boolean;
}

export interface RouteResult {
  source: string;
  target: string;
  reachable: boolean;
  path: string[];
  linkIds: string[];
  totalCost: number;
  totalLatencyMs: number;
  hopCount: number;
}
