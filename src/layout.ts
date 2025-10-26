import { Node, Edge, LayoutConfig, LayoutState, Graph, RankDirection } from './types.js';
import { DagreGraph } from './graph.js';
import { addDummyNode, buildLayerMatrix, resetUniqueId, initializePooling } from './utils.js';
import { acyclic_run, acyclic_undo } from './acyclic.js';
import { rank } from './rank.js';
import { injectEdgeLabelProxies, removeEmptyRanks, normalize, denormalize, removeEdgeLabelProxies } from './normalize.js';
import { nestingGraph_run, nestingGraph_cleanup, assignRankMinMax, parentDummyChains, addBorderSegments, removeBorderNodes } from './nesting.js';
import { order } from './order.js';
import { position } from './position.js';
import { coordinateSystem_adjust, coordinateSystem_undo, translateGraph } from './coordinate-system.js';
import { 
  removeSelfEdges as removeSelfEdgesFromEdges, 
  insertSelfEdges as insertSelfEdgesFromEdges, 
  positionSelfEdges, 
  makeSpaceForEdgeLabels as makeSpaceForEdgeLabelsFromEdges, 
  fixupEdgeLabelCoords, 
  assignNodeIntersects as assignNodeIntersectsFromEdges 
} from './edges.js';

// This idea comes from the Gansner paper: to account for edge labels in our layout we split each rank in half by doubling minlen and halving ranksep.
// Then we can place labels at these mid-points between nodes.
// We also add some minimal padding to the width to push the label for the edge away from the edge itself a bit.
export function makeSpaceForEdgeLabels(g: Graph, _state: LayoutState, layout: LayoutConfig): void {
  layout.ranksep! /= 2;
  const rankdir = layout.rankdir;
  for (const e of g.edges.values()) {
    const edge = e.label;
    edge.minlen = (edge.minlen || 1) * 2;
    if (edge.labelpos && edge.labelpos.toLowerCase() !== "c") {
      if (rankdir === "TB" || rankdir === "BT") {
        edge.width = (edge.width || 0) + (edge.labeloffset || 0);
      } else {
        edge.height = (edge.height || 0) + (edge.labeloffset || 0);
      }
    }
  }
}

export function removeSelfEdges(g: Graph): void {
  for (const e of g.edges.values()) {
    if (e.v === e.w) {
      const label = e.vNode.label;
      if (!label.selfEdges) {
        label.selfEdges = [];
      }
      label.selfEdges.push({ e, label: e.label });
      g.removeEdge(e);
    }
  }
}

export function insertSelfEdges(g: Graph): void {
  const layers = buildLayerMatrix(g);
  for (const layer of layers) {
    let orderShift = 0;
    layer.forEach((v, i) => {
      const node = g.node(v);
      if (!node) return;
      const label = node.label;
      label.order = i + orderShift;
      if (label.selfEdges) {
        for (const selfEdge of label.selfEdges) {
          addDummyNode(
            g,
            "selfedge",
            {
              width: selfEdge.label.width || 0,
              height: selfEdge.label.height || 0,
              rank: label.rank,
              order: i + ++orderShift,
              e: selfEdge.e,
              label: selfEdge.label,
            },
            "_se",
          );
        }
        delete label.selfEdges;
      }
    });
  }
}

export function assignNodeIntersects(g: Graph): void {
  // Simple implementation - just initialize points array if not present
  for (const e of g.edges.values()) {
    const edge = e.label;
    if (!edge.points) {
      edge.points = [];
    }
  }
}

// Main layout function
export function layout(nodes: Node[], edges: Edge[], layoutConfig: LayoutConfig, state: LayoutState): void {
  // Reset unique ID counter at the start of each layout
  resetUniqueId();
  
  // Initialize pooling for optimal performance
  initializePooling();
  
  // Build layout graph
  const g = new DagreGraph(true, true);
  for (const node of nodes) {
    g.setNode(node.v, {
      width: node.width,
      height: node.height,
    });
    if (node.parent) {
      g.setParent(node.v, node.parent);
    }
  }
  for (const edge of edges) {
    g.setEdge(edge.v, edge.w, {
      minlen: edge.minlen || 1,
      weight: edge.weight || 1,
      width: edge.width || 0,
      height: edge.height || 0,
      labeloffset: edge.labeloffset || 10,
      labelpos: edge.labelpos || "r",
    });
  }

  // Run layout
  const layout = { ranksep: 50, edgesep: 20, nodesep: 50, rankdir: "TB" as RankDirection, ...layoutConfig };
  const tasks = [
    makeSpaceForEdgeLabelsFromEdges,
    removeSelfEdgesFromEdges,
    acyclic_run,
    nestingGraph_run,
    rank,
    injectEdgeLabelProxies,
    removeEmptyRanks,
    nestingGraph_cleanup,
    assignRankMinMax,
    removeEdgeLabelProxies,
    normalize,
    parentDummyChains,
    addBorderSegments,
    order,
    insertSelfEdgesFromEdges,
    coordinateSystem_adjust,
    position,
    positionSelfEdges,
    removeBorderNodes,
    denormalize,
    fixupEdgeLabelCoords,
    coordinateSystem_undo,
    translateGraph,
    assignNodeIntersectsFromEdges,
    acyclic_undo,
  ];
  while (tasks.length > 0) {
    const task = tasks.shift();
    if (task) {
      (task as (g: Graph, state: LayoutState, layout: LayoutConfig) => void)(g, state, layout);
    }
  }

  // Update source graph
  for (const node of nodes) {
    const graphNode = g.node(node.v);
    if (!graphNode) continue;
    const label = graphNode.label;
    node.x = label.x;
    node.y = label.y;
    if (g.hasChildren(node.v)) {
      node.width = label.width;
      node.height = label.height;
    }
  }
  for (const edge of edges) {
    const graphEdge = g.edge(edge.v, edge.w);
    if (graphEdge) {
      const label = graphEdge.label;
      edge.points = label.points;
      if ("x" in label) {
        edge.x = label.x;
        edge.y = label.y;
      }
    }
  }
  if (state.log) {
    state.log = g.toString();
  }
}
