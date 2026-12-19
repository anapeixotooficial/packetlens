import type { RouteResult, TopologyLink, TopologyNode } from './types.js';

export interface NetworkTopology {
  nodes: TopologyNode[];
  links: TopologyLink[];
}

/**
 * Default fictitious enterprise/campus network topology with redundant paths
 * for demonstrating Dijkstra (OSPF/SDN) shortest-path routing and link failover.
 */
export function createDefaultTopology(): NetworkTopology {
  return {
    nodes: [
      { id: 'R1', label: 'R1-Acesso (Loja/Campus)', role: 'access', x: 0.1, y: 0.5 },
      { id: 'R2', label: 'R2-Core Norte', role: 'core', x: 0.38, y: 0.22 },
      { id: 'R3', label: 'R3-Core Sul', role: 'core', x: 0.38, y: 0.78 },
      { id: 'R4', label: 'R4-Borda Primária', role: 'edge', x: 0.68, y: 0.25 },
      { id: 'R5', label: 'R5-Borda Contingência', role: 'edge', x: 0.68, y: 0.75 },
      { id: 'R6', label: 'R6-Datacenter', role: 'datacenter', x: 0.91, y: 0.5 },
    ],
    links: [
      { id: 'L1', from: 'R1', to: 'R2', cost: 10, latencyMs: 4, bandwidthMbps: 100, active: true },
      { id: 'L2', from: 'R1', to: 'R3', cost: 18, latencyMs: 7, bandwidthMbps: 100, active: true },
      { id: 'L3', from: 'R2', to: 'R4', cost: 10, latencyMs: 4, bandwidthMbps: 100, active: true },
      { id: 'L4', from: 'R2', to: 'R3', cost: 8, latencyMs: 3, bandwidthMbps: 100, active: true },
      { id: 'L5', from: 'R3', to: 'R5', cost: 14, latencyMs: 6, bandwidthMbps: 100, active: true },
      { id: 'L6', from: 'R4', to: 'R5', cost: 9, latencyMs: 3, bandwidthMbps: 100, active: true },
      { id: 'L7', from: 'R4', to: 'R6', cost: 10, latencyMs: 4, bandwidthMbps: 100, active: true },
      { id: 'L8', from: 'R5', to: 'R6', cost: 15, latencyMs: 6, bandwidthMbps: 100, active: true },
    ],
  };
}

/**
 * Computes the shortest path between `source` and `target` over active bidirectional links
 * using Dijkstra's algorithm (OSPF-style link-state cost metric).
 */
export function computeShortestPath(
  topology: NetworkTopology,
  source: string,
  target: string,
): RouteResult {
  const dist = new Map<string, number>();
  const prevNode = new Map<string, string | null>();
  const prevLink = new Map<string, TopologyLink | null>();
  const unvisited = new Set<string>();

  for (const node of topology.nodes) {
    dist.set(node.id, Infinity);
    prevNode.set(node.id, null);
    prevLink.set(node.id, null);
    unvisited.add(node.id);
  }

  if (!dist.has(source) || !dist.has(target)) {
    return {
      source,
      target,
      reachable: false,
      path: [],
      linkIds: [],
      totalCost: Infinity,
      totalLatencyMs: Infinity,
      hopCount: 0,
    };
  }

  dist.set(source, 0);

  while (unvisited.size > 0) {
    // Select unvisited node with minimum distance
    let current: string | null = null;
    let bestDist = Infinity;
    for (const nodeId of unvisited) {
      const d = dist.get(nodeId) ?? Infinity;
      if (d < bestDist) {
        bestDist = d;
        current = nodeId;
      }
    }

    if (current === null || bestDist === Infinity) break;
    if (current === target) break;

    unvisited.delete(current);

    for (const link of topology.links) {
      if (!link.active) continue;
      let neighbor: string | null = null;
      if (link.from === current) neighbor = link.to;
      else if (link.to === current) neighbor = link.from;

      if (!neighbor || !unvisited.has(neighbor)) continue;

      const alt = bestDist + link.cost;
      if (alt < (dist.get(neighbor) ?? Infinity)) {
        dist.set(neighbor, alt);
        prevNode.set(neighbor, current);
        prevLink.set(neighbor, link);
      }
    }
  }

  const finalCost = dist.get(target) ?? Infinity;
  if (finalCost === Infinity) {
    return {
      source,
      target,
      reachable: false,
      path: [],
      linkIds: [],
      totalCost: Infinity,
      totalLatencyMs: Infinity,
      hopCount: 0,
    };
  }

  const path: string[] = [];
  const linkIds: string[] = [];
  let totalLatencyMs = 0;
  let curr: string | null = target;

  while (curr !== null) {
    path.unshift(curr);
    const link = prevLink.get(curr);
    if (link) {
      linkIds.unshift(link.id);
      totalLatencyMs += link.latencyMs;
    }
    curr = prevNode.get(curr) ?? null;
  }

  return {
    source,
    target,
    reachable: true,
    path,
    linkIds,
    totalCost: finalCost,
    totalLatencyMs,
    hopCount: Math.max(0, path.length - 1),
  };
}

/**
 * Returns a new topology with the specified link toggled (down/up) to simulate link failover.
 */
export function setLinkState(
  topology: NetworkTopology,
  linkId: string,
  active: boolean,
): NetworkTopology {
  return {
    nodes: topology.nodes.map((n) => ({ ...n })),
    links: topology.links.map((l) =>
      l.id === linkId ? { ...l, active } : { ...l },
    ),
  };
}
