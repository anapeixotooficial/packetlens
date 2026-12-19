import { describe, expect, it } from 'vitest';
import {
  computeShortestPath,
  createDefaultTopology,
  setLinkState,
} from '../src/sim/routing.js';

describe('PacketLens Dijkstra Routing & Failover', () => {
  it('computes the optimal primary path R1 -> R2 -> R4 -> R6 when all links are active', () => {
    const topo = createDefaultTopology();
    const route = computeShortestPath(topo, 'R1', 'R6');

    expect(route.reachable).toBe(true);
    expect(route.path).toEqual(['R1', 'R2', 'R4', 'R6']);
    expect(route.linkIds).toEqual(['L1', 'L3', 'L7']);
    expect(route.totalCost).toBe(30);
    expect(route.totalLatencyMs).toBe(12);
    expect(route.hopCount).toBe(3);
  });

  it('reroutes automatically when primary core link L3 (R2-R4) fails', () => {
    const topo = createDefaultTopology();
    const degraded = setLinkState(topo, 'L3', false);
    const route = computeShortestPath(degraded, 'R1', 'R6');

    expect(route.reachable).toBe(true);
    expect(route.linkIds).not.toContain('L3');
    expect(route.path[0]).toBe('R1');
    expect(route.path[route.path.length - 1]).toBe('R6');
    expect(route.totalCost).toBeGreaterThan(30);
    expect(route.totalLatencyMs).toBeGreaterThan(12);
  });

  it('returns unreachable when all egress links to R6 are down', () => {
    let topo = createDefaultTopology();
    topo = setLinkState(topo, 'L7', false);
    topo = setLinkState(topo, 'L8', false);
    const route = computeShortestPath(topo, 'R1', 'R6');

    expect(route.reachable).toBe(false);
    expect(route.path).toEqual([]);
    expect(route.totalCost).toBe(Infinity);
  });
});
