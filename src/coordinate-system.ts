import { Graph, LayoutState, LayoutConfig } from './types.js';

// Coordinate system transformation functions
export function coordinateSystem_adjust(g: Graph, _state: LayoutState, layout: LayoutConfig): void {
  const rankDir = (layout.rankdir || 'TB').toLowerCase();
  
  if (rankDir === 'lr' || rankDir === 'rl') {
    // Swap width and height for left-right layouts
    for (const node of g.nodes.values()) {
      const label = node.label;
      const tempWidth = label.width;
      const tempHeight = label.height;
      label.width = tempHeight;
      label.height = tempWidth;
    }
  }
}

export function coordinateSystem_undo(g: Graph, _state: LayoutState, layout: LayoutConfig): void {
  const rankDir = (layout.rankdir || 'TB').toLowerCase();
  
  if (rankDir === 'bt' || rankDir === 'rl') {
    // Flip Y coordinates for bottom-top and right-left layouts
    for (const node of g.nodes.values()) {
      if (node.label.y !== undefined) {
        node.label.y = -node.label.y;
      }
    }
    for (const e of g.edges.values()) {
      const edge = e.label;
      if (edge.points && Array.isArray(edge.points)) {
        for (const attr of edge.points) {
          attr.y = -attr.y;
        }
      }
      if ('y' in edge && edge.y !== undefined) {
        edge.y = -edge.y;
      }
    }
  }
  
  if (rankDir === 'lr' || rankDir === 'rl') {
    // Swap x and y coordinates for left-right layouts
    const swapXYOne = (attrs: {x?: number; y?: number}) => {
      if (attrs.x !== undefined && attrs.y !== undefined) {
        [attrs.x, attrs.y] = [attrs.y, attrs.x];
      }
    };
    for (const node of g.nodes.values()) {
      swapXYOne(node.label);
    }
    for (const e of g.edges.values()) {
      const edge = e.label;
      if (edge.points && Array.isArray(edge.points)) {
        for (const attr of edge.points) {
          swapXYOne(attr);
        }
      }
      if ('x' in edge) {
        swapXYOne(edge);
      }
    }
  }
  
}

export function translateGraph(g: Graph, state: LayoutState): void {
  let minX = Number.POSITIVE_INFINITY;
  let maxX = 0;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = 0;
  const getExtremes = (attrs: {x?: number; y?: number; width: number; height: number}) => {
    if (attrs.x === undefined || attrs.y === undefined) return;
    const x = attrs.x;
    const y = attrs.y;
    const w = attrs.width;
    const h = attrs.height;
    const _oldMinX = minX;
    minX = Math.min(minX, x - w / 2);
    maxX = Math.max(maxX, x + w / 2);
    minY = Math.min(minY, y - h / 2);
    maxY = Math.max(maxY, y + h / 2);
    
  };
  for (const node of g.nodes.values()) {
    getExtremes(node.label);
  }
  for (const e of g.edges.values()) {
    const edge = e.label;
    if ("x" in edge && edge.width !== undefined && edge.height !== undefined) {
      getExtremes(edge as {x?: number; y?: number; width: number; height: number});
    }
  }
  
  
  for (const node of g.nodes.values()) {
    if (node.label.x !== undefined) {
      node.label.x -= minX;
    }
    if (node.label.y !== undefined) {
      node.label.y -= minY;
    }
  }
  for (const e of g.edges.values()) {
    const edge = e.label;
    if (edge.points && Array.isArray(edge.points)) {
      for (const p of edge.points) {
        p.x -= minX;
        p.y -= minY;
      }
    }
    if ("x" in edge && edge.x !== undefined) {
      edge.x -= minX;
    }
    if ("y" in edge && edge.y !== undefined) {
      edge.y -= minY;
    }
  }
  state.width = maxX - minX;
  state.height = maxY - minY;
  
}
