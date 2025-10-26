import { Graph, LayoutConfig, GraphEdge, NodeLabel, EdgeLabel, StackItem, isGraphNode, isGraphNodeArray } from './types.js';
import { DagreGraph } from './graph.js';
import { asNonCompoundGraph, getArrayPool, getMapPool, getSetPool, releaseArrayPool, releaseMapPool, releaseSetPool } from './utils.js';

/**
 * Returns the amount of slack for the given edge.
 * The slack is defined as the difference between the length of the edge and its minimum length.
 * 
 * @param _g - The graph (unused but kept for interface compatibility)
 * @param e - The edge to calculate slack for
 * @returns The slack value (positive means the edge is longer than minimum)
 * 
 * @example
 * ```typescript
 * const edgeSlack = slack(graph, edge);
 * ```
 */
export function slack(_g: Graph, e: GraphEdge): number {
  return e.wNode.label.rank! - e.vNode.label.rank! - e.label.minlen;
}

/**
 * Assigns a rank to each node in the input graph that respects the 'minlen' constraint specified on edges between nodes.
 * This basic structure is derived from Gansner, et al., 'A Technique for Drawing Directed Graphs.'
 * 
 * The ranking algorithm determines the vertical layer (rank) of each node in the final layout.
 * Three ranking algorithms are supported: network-simplex, tight-tree, and longest-path.
 * 
 * @param g - The graph to rank (will be modified)
 * @param layout - Layout configuration including ranker algorithm
 * 
 * @preconditions
 * - Graph must be a connected DAG
 * - Graph nodes must be objects
 * - Graph edges must have 'weight' and 'minlen' attributes
 * 
 * @postconditions
 * - Graph nodes will have a 'rank' attribute based on the results of the algorithm
 * - Graph edges will have a 'slack' attribute based on the results of the algorithm
 * 
 * @example
 * ```typescript
 * rank(graph, { ranker: 'network-simplex' });
 * ```
 */
export function rank(g: Graph, layout: LayoutConfig): void {
  g = asNonCompoundGraph(g);
  
  // Constructs a spanning tree with tight edges and adjusted the input node's ranks to achieve this.
  // A tight edge is one that is has a length that matches its 'minlen' attribute.
  // The basic structure for this function is derived from Gansner, et al., 'A Technique for Drawing Directed Graphs.'
  //
  // Pre-conditions:
  //    1. Graph must be a DAG.
  //    2. Graph must be connected.
  //    3. Graph must have at least one node.
  //    5. Graph nodes must have been previously assigned a 'rank' property that respects the 'minlen' property of incident edges.
  //    6. Graph edges must have a 'minlen' property.
  //
  // Post-conditions:
  //    - Graph nodes will have their rank adjusted to ensure that all edges are tight.
  //
  // Returns a tree (undirected graph) that is constructed using only 'tight' edges.
  const feasibleTree = (g: Graph): Graph => {
    const t = new DagreGraph(false, false);
    // Choose arbitrary node from which to start our tree
    const start = g.nodes.keys().next().value!;
    const size = g.nodes.size;
    t.setNode(start, {} as NodeLabel);
    // Finds a maximal tree of tight edges and returns the number of nodes in the tree.
    const tightTree = (t: Graph, g: Graph): number => {
      const stack = Array.from(t.nodes.keys()).reverse();
      while (stack.length > 0) {
        const v = stack.pop();
        const node = g.node(v!);
        for (const e of node!.in.concat(node!.out)) {
          const edgeV = e.v;
          const w = v === edgeV ? e.w : edgeV;
          if (!t.hasNode(w) && !slack(g, e)) {
            t.setNode(w, {} as NodeLabel);
            t.setEdge(v!, w, {} as EdgeLabel);
            stack.push(w);
          }
        }
      }
      return t.nodes.size;
    };
    while (tightTree(t, g) < size) {
      // Finds the edge with the smallest slack that is incident on tree and returns it.
      let minKey = Number.MAX_SAFE_INTEGER;
      let edge: GraphEdge | undefined = undefined;
      for (const e of g.edges.values()) {
        if (t.hasNode(e.v) !== t.hasNode(e.w)) {
          const key = slack(g, e);
          if (key < minKey) {
            minKey = key;
            edge = e;
          }
        }
      }
      const delta = t.hasNode(edge!.v) ? slack(g, edge!) : -slack(g, edge!);
      for (const v of t.nodes.keys()) {
        g.node(v)!.label.rank! += delta;
      }
    }
    return t;
  };
  
  // Initializes ranks for the input graph using the longest path algorithm.
  // This algorithm scales well and is fast in practice, it yields rather poor solutions.
  // Nodes are pushed to the lowest layer possible, leaving the bottom ranks wide and leaving edges longer than necessary.
  // However, due to its speed, this algorithm is good for getting an initial ranking that can be fed into other algorithms.
  //
  // This algorithm does not normalize layers because it will be used by other algorithms in most cases.
  // If using this algorithm directly, be sure to run normalize at the end.
  //
  // Pre-conditions:
  //    1. Input graph is a DAG.
  //    2. Input graph node labels can be assigned properties.
  //
  // Post-conditions:
  //    1. Each node will be assign an (unnormalized) 'rank' property.
  const longestPath = (g: Graph): void => {
    const visited = new Set<string>();
    const stack: StackItem[] = [
      Array.from(g.nodes.values())
        .filter((node) => node.in.length === 0)
        .reverse(),
    ];
    while (stack.length > 0) {
      const current = stack[stack.length - 1];
      if (isGraphNodeArray(current)) {
        const node = current.pop();
        if (current.length === 0) {
          stack.pop();
        }
        if (node && !visited.has(node.v)) {
          visited.add(node.v);
          const children = node.out.map((e) => e.wNode);
          if (children.length > 0) {
            stack.push(node);
            stack.push(children.reverse());
          } else {
            node.label.rank = 0;
          }
        }
      } else if (isGraphNode(current)) {
        stack.pop();
        let rank = Number.MAX_SAFE_INTEGER;
        for (const e of current.out) {
          const wRank = e.wNode.label.rank;
          if (wRank !== undefined) {
            rank = Math.min(rank, wRank - e.label.minlen);
          }
        }
        current.label.rank = rank;
      }
    }
  };
  
  // The network simplex algorithm assigns ranks to each node in the input graph
  // and iteratively improves the ranking to reduce the length of edges.
  //
  // Preconditions:
  //    1. The input graph must be a DAG.
  //    2. All nodes in the graph must have an object value.
  //    3. All edges in the graph must have 'minlen' and 'weight' attributes.
  //
  // Postconditions:
  //    1. All nodes in the graph will have an assigned 'rank' attribute that has
  //       been optimized by the network simplex algorithm. Ranks start at 0.
  //
  // A rough sketch of the algorithm is as follows:
  //    1. Assign initial ranks to each node. We use the longest path algorithm,
  //       which assigns ranks to the lowest position possible. In general this
  //       leads to very wide bottom ranks and unnecessarily long edges.
  //    2. Construct a feasible tight tree. A tight tree is one such that all
  //       edges in the tree have no slack (difference between length of edge
  //       and minlen for the edge). This by itself greatly improves the assigned
  //       rankings by shorting edges.
  //    3. Iteratively find edges that have negative cut values. Generally a
  //       negative cut value indicates that the edge could be removed and a new
  //       tree edge could be added to produce a more compact graph.
  //
  // Much of the algorithms here are derived from Gansner, et al., 'A Technique
  // for Drawing Directed Graphs.' The structure of the file roughly follows the
  // structure of the overall algorithm.
  const networkSimplex = (g: Graph): void => {
    // Returns a new graph with only simple edges. Handles aggregation of data associated with multi-edges.
    const simplify = (g: Graph): Graph => {
      const graph = new DagreGraph(true, false);
      for (const node of g.nodes.values()) {
        graph.setNode(node.v, node.label);
      }
      for (const e of g.edges.values()) {
        const simpleEdge = graph.edge(e.v, e.w);
        const simpleLabel = simpleEdge ? simpleEdge.label : { weight: 0, minlen: 1 };
        const label = e.label;
        graph.setEdge(e.v, e.w, {
          weight: simpleLabel.weight + label.weight,
          minlen: Math.max(simpleLabel.minlen, label.minlen),
        });
      }
      return graph;
    };
    
    const initLowLimValues = (tree: Graph, root: string): void => {
      const dfs = (tree: Graph, visited: Set<string>, start: string): void => {
        let nextLim = 1;
        const nodes = getMapPool<string, {label: NodeLabel; low: number; parent: string | null; lim: number | null}>();
        const stack = getArrayPool<[string, string | null, number]>();
        stack.push([start, null, 0]);
        
        while (stack.length > 0) {
          const [v, parent, state] = stack.pop()!;
          if (state === 0) {
            if (!visited.has(v)) {
              visited.add(v);
              const label = tree.node(v)!.label;
              const low = nextLim;
              nodes.set(v, { label, low, parent, lim: null });
              stack.push([v, parent, 1]);
              for (const w of tree.neighbors(v)) {
                if (!visited.has(w)) {
                  stack.push([w, v, 0]);
                }
              }
            }
          } else {
            const data = nodes.get(v)!;
            const label = data.label;
            label.low = data.low;
            label.lim = nextLim++;
            if (data.parent) {
              label.parent = data.parent;
            } else {
              delete label.parent;
            }
          }
        }
        
        // Release pooled resources
        releaseMapPool(nodes);
        releaseArrayPool(stack);
      };
      root = tree.nodes.keys().next().value!;
      const visited = getSetPool<string>();
      dfs(tree, visited, root);
      releaseSetPool(visited);
    };
    
    // Initializes cut values for all edges in the tree.
    const initCutValues = (t: Graph, g: Graph): void => {
      const vs = getArrayPool<string>();
      const visited = getSetPool<string>();
      const stack = getArrayPool<StackItem>();
      stack.push(Array.from(t.nodes.keys()).reverse());
      
      while (stack.length > 0) {
        const current = stack[stack.length - 1];
        if (Array.isArray(current) && current.length > 0 && typeof current[0] === 'string') {
          const v = current.pop();
          if (current.length === 0) {
            stack.pop();
          }
          if (v && typeof v === 'string' && !visited.has(v)) {
            visited.add(v);
            const children = Array.from(t.neighbors(v));
            if (children.length > 0) {
              stack.push(v);
              stack.push(children.reverse());
            } else {
              vs.push(v);
            }
          }
        } else if (typeof current === 'string') {
          stack.pop();
          vs.push(current);
        }
      }
      for (const v of vs.slice(0, vs.length - 1)) {
        // Given the tight tree, its graph, and a child in the graph calculate and
        // return the cut value for the edge between the child and its parent.
        const childLabel = t.node(v)!.label;
        const parent = childLabel.parent;
        // The graph's view of the tree edge we're inspecting
        const edge = g.edge(v, parent!);
        // True if the child is on the tail end of the edge in the directed graph
        const childIsTail = edge ? true : false;
        // The accumulated cut value for the edge between this node and its parent
        const graphEdge = edge ? edge.label : g.edge(parent!, v)!.label;
        let cutValue = graphEdge.weight;
        const node = g.node(v)!;
        for (const e of node.in.concat(node.out)) {
          const isOutEdge = e.v === v;
          const other = isOutEdge ? e.w : e.v;
          if (other !== parent) {
            const pointsToHead = isOutEdge === childIsTail;
            cutValue += pointsToHead ? e.label.weight : -e.label.weight;
            const edge = t.edge(v, other);
            if (edge) {
              const otherCutValue = edge.label.cutvalue;
              if (otherCutValue !== undefined) {
                cutValue += pointsToHead ? -otherCutValue : otherCutValue;
              }
            }
          }
        }
        const parentEdge = t.edge(v, parent!);
        if (parentEdge) {
          parentEdge.label.cutvalue = cutValue;
        }
      }
      
      // Release pooled resources
      releaseArrayPool(vs);
      releaseSetPool(visited);
      releaseArrayPool(stack);
    };
    
    const leaveEdge = (tree: Graph): GraphEdge | undefined => {
      return Array.from(tree.edges.values()).find((e) => e.label.cutvalue !== undefined && e.label.cutvalue < 0);
    };
    
    const enterEdge = (t: Graph, g: Graph, edge: GraphEdge): GraphEdge | undefined => {
      let v = edge.v;
      let w = edge.w;
      // For the rest of this function we assume that v is the tail and w is the
      // head, so if we don't have this edge in the graph we should flip it to
      // match the correct orientation.
      if (!g.edge(v, w)) {
        v = edge.w;
        w = edge.v;
      }
      const vLabel = t.node(v)!.label;
      const wLabel = t.node(w)!.label;
      let tailLabel = vLabel;
      let flip = false;
      // If the root is in the tail of the edge then we need to flip the logic that
      // checks for the head and tail nodes in the candidates function below.
      if (vLabel.lim! > wLabel.lim!) {
        tailLabel = wLabel;
        flip = true;
      }
      // Returns true if the specified node is descendant of the root node per the assigned low and lim attributes in the tree.
      const isDescendant = (vLabel: NodeLabel, rootLabel: NodeLabel): boolean => {
        return rootLabel.low! <= vLabel.lim! && vLabel.lim! <= rootLabel.lim!;
      };
      let minKey = Number.POSITIVE_INFINITY;
      let minValue: GraphEdge | undefined = undefined;
      for (const edge of g.edges.values()) {
        if (
          flip === isDescendant(t.node(edge.v)!.label, tailLabel) &&
          flip !== isDescendant(t.node(edge.w)!.label, tailLabel)
        ) {
          const key = slack(g, edge);
          if (key < minKey) {
            minKey = key;
            minValue = edge;
          }
        }
      }
      return minValue;
    };
    
    const exchangeEdges = (t: Graph, g: Graph, e: GraphEdge, f: GraphEdge): void => {
      t.removeEdge(e);
      t.setEdge(f.v, f.w, { weight: 1, minlen: 1 });
      const root = Array.from(t.nodes.keys()).find((v) => !g.node(v)!.label.parent);
      if (root) {
        initLowLimValues(t, root);
      }
      initCutValues(t, g);
      // update ranks
      const stack = [root!];
      const visited = new Set<string>();
      while (stack.length > 0) {
        const v = stack.pop();
        if (!visited.has(v!)) {
          visited.add(v!);
          const neighbors = Array.from(t.neighbors(v!));
          for (let i = neighbors.length - 1; i >= 0; i--) {
            stack.push(neighbors[i]);
          }
        }
      }
      const vs = Array.from(visited);
      for (const v of vs.slice(1)) {
        const parent = t.node(v)!.label.parent;
        let edge = g.edge(v, parent!);
        let flipped = false;
        if (!edge) {
          edge = g.edge(parent!, v);
          flipped = true;
        }
        if (parent && edge && edge.label && edge.label.minlen !== undefined) {
          const parentNode = g.node(parent);
          if (parentNode && parentNode.label.rank !== undefined) {
            g.node(v)!.label.rank =
              parentNode.label.rank + (flipped ? edge.label.minlen : -edge.label.minlen);
          }
        }
      }
    };
    
    g = simplify(g);
    longestPath(g);
    const t = feasibleTree(g);
    const root = Array.from(t.nodes.keys()).find((v) => !g.node(v)!.label.parent);
    if (root) {
      initLowLimValues(t, root);
    }
    initCutValues(t, g);
    let e: GraphEdge | undefined = undefined;
    let f: GraphEdge | undefined = undefined;
    while ((e = leaveEdge(t))) {
      f = enterEdge(t, g, e);
      if (f) {
        exchangeEdges(t, g, e, f);
      }
    }
  };
  
  switch (layout.ranker) {
    case "tight-tree":
      longestPath(g);
      feasibleTree(g);
      break;
    case "longest-path":
      longestPath(g);
      break;
    default:
      networkSimplex(g);
      break;
  }
}

