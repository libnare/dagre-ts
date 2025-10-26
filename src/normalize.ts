import { Graph, LayoutState, EdgeLabel, NodeLabel } from './types.js';
import { addDummyNode } from './utils.js';

// Creates temporary dummy nodes that capture the rank in which each edge's label is going to, if it has one of non-zero width and height.
// We do this so that we can safely remove empty ranks while preserving balance for the label's position.
export function injectEdgeLabelProxies(g: Graph): void {
  for (const e of g.edges.values()) {
    const edge = e.label;
    if (edge.width && edge.height) {
      const v = e.vNode.label;
      const w = e.wNode.label;
      addDummyNode(g, "edge-proxy", { 
        width: 0, 
        height: 0, 
        rank: (w.rank! - v.rank!) / 2 + v.rank!, 
        e 
      }, "_ep");
    }
  }
}

export function removeEmptyRanks(g: Graph, state: LayoutState): void {
  // Ranks may not start at 0, so we need to offset them
  if (g.nodes.size > 0) {
    let minRank = Number.MAX_SAFE_INTEGER;
    let maxRank = Number.MIN_SAFE_INTEGER;
    const nodes = Array.from(g.nodes.values());
    for (const node of nodes) {
      const label = node.label;
      if (label.rank !== undefined) {
        minRank = Math.min(minRank, label.rank);
        maxRank = Math.max(maxRank, label.rank);
      }
    }
    const size = maxRank - minRank;
    if (size > 0) {
      const layers = new Array(size);
      for (const node of nodes) {
        const label = node.label;
        if (label.rank !== undefined) {
          const rank = label.rank - minRank;
          if (!layers[rank]) {
            layers[rank] = [];
          }
          layers[rank].push(node.v);
        }
      }
      let delta = 0;
      const nodeRankFactor = state.nodeRankFactor;
      for (let i = 0; i < layers.length; i++) {
        const vs = layers[i];
        if (vs === undefined && i % nodeRankFactor! !== 0) {
          delta--;
        } else if (delta && vs) {
          for (const v of vs) {
            g.node(v)!.label.rank! += delta;
          }
        }
      }
    }
  }
}

// Breaks any long edges in the graph into short segments that span 1 layer each.
// This operation is undoable with the denormalize function.
//
// Pre-conditions:
//   1. The input graph is a DAG.
//   2. Each node in the graph has a 'rank' property.
//
// Post-condition:
//   1. All edges in the graph have a length of 1.
//   2. Dummy nodes are added where edges have been split into segments.
//   3. The graph is augmented with a 'dummyChains' attribute which contains
//      the first dummy in each chain of dummy nodes produced.
export function normalize(g: Graph, state: LayoutState): void {
  state.dummyChains = [];
  for (const e of g.edges.values()) {
    let v = e.v;
    const w = e.w;
    const name = e.name;
    const edgeLabel = e.label;
    const labelRank = edgeLabel.labelRank;
    let vRank = g.node(v)!.label.rank;
    const wRank = g.node(w)!.label.rank;
    if (wRank! !== vRank! + 1) {
      g.removeEdge(e);
      let first = true;
      vRank!++;
      while (vRank! < wRank!) {
        edgeLabel.points = [];
        // Remove the edge from the graph (key will be regenerated)
        const attrs: NodeLabel = {
          width: 0,
          height: 0,
          edgeLabel,
          edgeObj: e,
          rank: vRank,
        };
        const dummy = addDummyNode(g, "edge", attrs, "_d");
        if (vRank === labelRank) {
          attrs.width = edgeLabel.width!;
          attrs.height = edgeLabel.height!;
          attrs.dummy = "edge-label";
          attrs.labelpos = edgeLabel.labelpos;
        }
        g.setEdge(v, dummy, { weight: edgeLabel.weight } as EdgeLabel, name);
        if (first) {
          state.dummyChains!.push(dummy);
          first = false;
        }
        v = dummy;
        vRank!++;
      }
      g.setEdge(v, w, { weight: edgeLabel.weight } as EdgeLabel, name);
    }
  }
}

export function denormalize(g: Graph, state: LayoutState): void {
  for (let v of state.dummyChains!) {
    let label = g.node(v)!.label;
    const edgeLabel = label.edgeLabel;
    const e = label.edgeObj;
    g.setEdge(e!.v, e!.w, edgeLabel, e!.name);
    while (label.dummy) {
      const w = g.successors(v).keys().next().value;
      g.removeNode(v);
      edgeLabel!.points!.push({ x: label.x!, y: label.y! });
      if (label.dummy === "edge-label") {
        edgeLabel!.x = label.x;
        edgeLabel!.y = label.y;
        edgeLabel!.width = label.width;
        edgeLabel!.height = label.height;
      }
      v = w!;
      label = g.node(v)!.label;
    }
  }
  
}

export function removeEdgeLabelProxies(g: Graph): void {
  for (const node of g.nodes.values()) {
    const label = node.label;
    if (label.dummy === "edge-proxy") {
      label.e!.label.labelRank = label.rank;
      g.removeNode(node.v);
    }
  }
}
