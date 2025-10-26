import { Graph, LayoutState } from './types.js';
import { addDummyNode } from './utils.js';

// Nesting graph functions for handling compound graphs
export function nestingGraph_run(g: Graph, state: LayoutState): void {
  const root = addDummyNode(g, "root", { width: 0, height: 0 }, "_root");
  
  const treeDepths = (g: Graph): Record<string, number> => {
    const depths: Record<string, number> = {};
    const dfs = (v: string, depth: number): void => {
      for (const child of g.children(v)) {
        dfs(child, depth + 1);
      }
      depths[v] = depth;
    };
    for (const v of g.children()) {
      dfs(v, 1);
    }
    return depths;
  };

  const dfs = (g: Graph, root: string, nodeSep: number, weight: number, height: number, depths: Record<string, number>, v: string): void => {
    const children = Array.from(g.children(v));
    if (!children.length) {
      if (v !== root) {
        g.setEdge(root, v, { weight: 0, minlen: nodeSep });
      }
      return;
    }
    const top = addDummyNode(g, "border", { width: 0, height: 0 }, "_bt");
    const bottom = addDummyNode(g, "border", { width: 0, height: 0 }, "_bb");
    const node = g.node(v);
    if (node) {
      const label = node.label;
      g.hasBorder = true;
      g.setParent(top, v);
      label.borderTop = top;
      g.setParent(bottom, v);
      label.borderBottom = bottom;
      for (const child of children) {
        dfs(g, root, nodeSep, weight, height, depths, child);
        const childNode = g.node(child);
        if (childNode) {
          const childLabel = childNode.label;
          const childTop = childLabel.borderTop ? childLabel.borderTop : child;
          const childBottom = childLabel.borderBottom ? childLabel.borderBottom : child;
          const thisWeight = childLabel.borderTop ? weight : 2 * weight;
          const minlen = childTop === childBottom ? height - depths[v] + 1 : 1;
          g.setEdge(top, childTop, { weight: thisWeight, minlen, nestingEdge: true });
          g.setEdge(childBottom, bottom, { weight: thisWeight, minlen, nestingEdge: true });
        }
      }
      if (!g.parent(v)) {
        g.setEdge(root, top, { weight: 0, minlen: height + depths[v] });
      }
    }
  };

  const depths = treeDepths(g);
  const height = Math.max(...Object.values(depths)) - 1;
  const nodeSep = 2 * height + 1;
  state.nestingRoot = root;
  
  // Multiply minlen by nodeSep to align nodes on non-border ranks
  for (const e of g.edges.values()) {
    e.label.minlen *= nodeSep;
  }
  
  // Calculate a weight that is sufficient to keep subgraphs vertically compact
  const weight = Array.from(g.edges.values()).reduce((acc, e) => acc + e.label.weight, 0) + 1;
  
  // Create border nodes and link them up
  for (const child of g.children()) {
    dfs(g, root, nodeSep, weight, height, depths, child);
  }
  
  // Save the multiplier for node layers for later removal of empty border layers
  state.nodeRankFactor = nodeSep;
}

export function nestingGraph_cleanup(g: Graph, state: LayoutState): void {
  if (state.nestingRoot) {
    g.removeNode(state.nestingRoot);
    delete state.nestingRoot;
  }
  for (const e of g.edges.values()) {
    if (e.label.nestingEdge) {
      g.removeEdge(e);
    }
  }
}

export function assignRankMinMax(g: Graph, state: LayoutState): void {
  // Adjusts the ranks for all nodes in the graph such that all nodes v have rank(v) >= 0 and at least one node w has rank(w) = 0
  let min = Number.POSITIVE_INFINITY;
  for (const node of g.nodes.values()) {
    const rank = node.label.rank;
    if (rank !== undefined && rank < min) {
      min = rank;
    }
  }
  for (const node of g.nodes.values()) {
    const label = node.label;
    if (label.rank !== undefined) {
      label.rank -= min;
    }
  }
  let maxRank = 0;
  if (g.hasBorder) {
    for (const node of g.nodes.values()) {
      const label = node.label;
      if (label.borderTop && label.borderBottom) {
        const borderTopNode = g.node(label.borderTop);
        const borderBottomNode = g.node(label.borderBottom);
        if (borderTopNode && borderBottomNode) {
          label.minRank = borderTopNode.label.rank;
          label.maxRank = borderBottomNode.label.rank;
          if (label.maxRank !== undefined) {
            maxRank = Math.max(maxRank, label.maxRank);
          }
        }
      }
    }
  }
  state.maxRank = maxRank;
}

export function parentDummyChains(g: Graph, _state: LayoutState): void {
  // Find a path from v to w through the lowest common ancestor (LCA). Return the full path and the LCA
  const _findPath = (g: Graph, postorderNums: Record<string, {low: number; lim: number}>, v: string, w: string) => {
    const low = Math.min(postorderNums[v].low, postorderNums[w].low);
    const lim = Math.max(postorderNums[v].lim, postorderNums[w].lim);
    // Traverse up from v to find the LCA
    let parent: string | null = v;
    const vPath: string[] = [];
    do {
      parent = g.parent(parent);
      if (parent) vPath.push(parent);
    } while (parent && (postorderNums[parent].low > low || lim > postorderNums[parent].lim));
    const lca = parent;
    // Traverse from w to LCA
    const wPath: string[] = [];
    parent = w;
    do {
      parent = g.parent(parent);
      if (parent) wPath.push(parent);
    } while (parent && (postorderNums[parent].low > low || lim > postorderNums[parent].lim));
    return { path: vPath.concat(wPath.reverse()), lca };
  };

  const postorderNums: Record<string, {low: number; lim: number}> = {};
  let postorderNum = 0;

  const dfs = (v: string): void => {
    const children = g.children(v);
    Array.from(children).forEach((child) => dfs(child));
    postorderNums[v] = { low: postorderNum, lim: postorderNum++ };
  };

  for (const v of g.children()) {
    dfs(v);
  }

  for (const edge of g.edges.values()) {
    const edgeLabel = edge.label;
    const v = edge.v;
    const w = edge.w;
    const vRank = g.node(v)?.label.rank;
    const wRank = g.node(w)?.label.rank;
    const vPostorder = postorderNums[v];
    const wPostorder = postorderNums[w];

    if (vRank !== undefined && wRank !== undefined && vRank === wRank && vPostorder && wPostorder) {
      if (vPostorder.low < wPostorder.low) {
        edgeLabel.minlen = 2;
      }
    }
  }
}

export function addBorderSegments(g: Graph): void {
  for (const v of g.nodes.keys()) {
    const node = g.node(v);
    if (node && node.label.minRank !== undefined && node.label.maxRank !== undefined) {
      if (node.label.minRank !== node.label.maxRank) {
        const borderNode = addDummyNode(g, "_bt", { width: 0, height: 0 }, "_bt");
        g.setParent(borderNode, v);
        g.setEdge(borderNode, v, { weight: 1, minlen: 1, nestingEdge: true });
      }
    }
  }
}

export function removeBorderNodes(g: Graph, borderType: string): void {
  for (const v of g.nodes.keys()) {
    const node = g.node(v);
    if (node && node.label.borderType === borderType) {
      g.removeNode(v);
    }
  }
}
