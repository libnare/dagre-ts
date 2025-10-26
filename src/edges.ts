import { Graph, LayoutConfig, LayoutState } from './types.js';
import { addDummyNode, buildLayerMatrix } from './utils.js';

// Edge processing functions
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
      const label = g.node(v)!.label;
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

export function positionSelfEdges(g: Graph): void {
  for (const edge of g.edges.values()) {
    if (edge.v === edge.w) {
      const node = g.node(edge.v);
      if (node) {
        const label = edge.label;
        label.x = node.label.x;
        label.y = node.label.y;
      }
    }
  }
}

export function makeSpaceForEdgeLabels(g: Graph, _state: LayoutState, layout: LayoutConfig): void {
  layout.ranksep! /= 2;
  const rankdir = layout.rankdir!;
  for (const e of g.edges.values()) {
    const edge = e.label;
    edge.minlen! *= 2;
    if (edge.labelpos!.toLowerCase() !== "c") {
      if (rankdir === "TB" || rankdir === "BT") {
        edge.width! += edge.labeloffset!;
      } else {
        edge.height! += edge.labeloffset!;
      }
    }
  }
}

export function fixupEdgeLabelCoords(g: Graph): void {
  for (const e of g.edges.values()) {
    const edge = e.label;
    if ("x" in edge) {
      if (edge.labelpos === "l" || edge.labelpos === "r") {
        edge.width! -= edge.labeloffset!;
      }
      switch (edge.labelpos) {
        case "l":
          edge.x! -= edge.width! / 2 + edge.labeloffset!;
          break;
        case "r":
          edge.x! += edge.width! / 2 + edge.labeloffset!;
          break;
        default:
          throw new Error(`Unsupported label position '${edge.labelpos}'.`);
      }
    }
  }
  
}

export function assignNodeIntersects(g: Graph): void {
  // Finds where a line starting at point ({x, y}) would intersect a rectangle
  // ({x, y, width, height}) if it were pointing at the rectangle's center.
  const intersectRect = (rect: {x: number; y: number; width: number; height: number}, point: {x: number; y: number}) => {
    const x = rect.x;
    const y = rect.y;
    // Rectangle intersection algorithm from: http://math.stackexchange.com/questions/108113/find-edge-between-two-boxes
    const dx = point.x - x;
    const dy = point.y - y;
    if (dx === 0 && dy === 0) {
      throw new Error("Not possible to find intersection inside of the rectangle");
    }
    let w = rect.width / 2;
    let h = rect.height / 2;
    if (Math.abs(dy) * w > Math.abs(dx) * h) {
      // Intersection is top or bottom of rect.
      h = dy < 0 ? -h : h;
      return { x: x + (h * dx) / dy, y: y + h };
    }
    // Intersection is left or right of rect.
    w = dx < 0 ? -w : w;
    return { x: x + w, y: y + (w * dy) / dx };
  };
  
  for (const edge of g.edges.values()) {
    const label = edge.label;
    const vNode = edge.vNode.label;
    const wNode = edge.wNode.label;
    let p1 = null;
    let p2 = null;
    if (label.points) {
      [p1] = label.points;
      p2 = label.points[label.points.length - 1];
    } else {
      label.points = [];
      p1 = wNode;
      p2 = vNode;
    }
    if (p1.x !== undefined && p1.y !== undefined) {
      const vRect = {x: vNode.x || 0, y: vNode.y || 0, width: vNode.width, height: vNode.height};
      const intersection1 = intersectRect(vRect, {x: p1.x, y: p1.y});
      label.points.unshift(intersection1);
    }
    if (p2.x !== undefined && p2.y !== undefined) {
      const wRect = {x: wNode.x || 0, y: wNode.y || 0, width: wNode.width, height: wNode.height};
      const intersection2 = intersectRect(wRect, {x: p2.x, y: p2.y});
      label.points.push(intersection2);
    }
  }
}
