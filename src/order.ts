import { Graph, LayoutConfig, BarycenterEntry, MappedEntry, SortResult, LayerGraph, GraphEdge, GraphNode, EdgeLabel, NodeLabel } from './types.js';
import { uniqueId, buildLayerMatrix, maxRank, getArrayPool, getMapPool } from './utils.js';
import { DagreGraph } from './graph.js';

// Order optimization functions
export function order(g: Graph, _layout: LayoutConfig): void {
  const flat = (list: unknown[]): unknown[] => {
    if (Array.isArray(list) && list.every((item) => !Array.isArray(item))) {
      return list;
    }
    const target: unknown[] = [];
    for (const item of list) {
      if (!Array.isArray(item)) {
        target.push(item);
        continue;
      }
      for (const entry of item) {
        target.push(entry);
      }
    }
    return target;
  };

  const resolveConflicts = (entries: BarycenterEntry[], cg: Graph): MappedEntry[] => {
    const mappedEntries = getMapPool<string, MappedEntry>();
    const entriesLen = entries.length;
    
    // Pre-allocate with cached length
    for (let i = 0; i < entriesLen; i++) {
      const entry = entries[i];
      const tmp: MappedEntry = { indegree: 0, in: [], out: [], vs: [entry.v], i };
      if (entry.barycenter !== undefined) {
        tmp.barycenter = entry.barycenter;
        tmp.weight = entry.weight;
      }
      mappedEntries.set(entry.v, tmp);
    }
    
    // Process edges with optimized loop
    for (const e of cg.edges.values()) {
      const entryV = mappedEntries.get(e.v);
      const entryW = mappedEntries.get(e.w);
      if (entryV && entryW) {
        entryW.indegree++;
        entryV.out.push(entryW);
      }
    }
    
    const sourceSet = getArrayPool<MappedEntry>();
    const results = getArrayPool<MappedEntry>();
    
    for (const entry of mappedEntries.values()) {
      if (!entry.indegree) {
        sourceSet.push(entry);
      }
    }
    
    const handleIn = function (vEntry: MappedEntry) {
      return function (uEntry: MappedEntry) {
        if (uEntry.merged) {
          return;
        }
        if (
          uEntry.barycenter === undefined ||
          vEntry.barycenter === undefined ||
          uEntry.barycenter >= vEntry.barycenter
        ) {
          let sum = 0;
          let weight = 0;
          if (vEntry.weight) {
            sum += vEntry.barycenter! * vEntry.weight;
            weight += vEntry.weight;
          }
          if (uEntry.weight) {
            sum += uEntry.barycenter! * uEntry.weight;
            weight += uEntry.weight;
          }
          vEntry.barycenter = sum / weight;
          vEntry.weight = weight;
          vEntry.vs.push(...uEntry.vs);
          uEntry.merged = true;
        }
      };
    };
    const handleOut = function (_vEntry: MappedEntry) {
      return function (wEntry: MappedEntry) {
        wEntry.indegree--;
        if (wEntry.indegree === 0) {
          sourceSet.push(wEntry);
        }
      };
    };
    
    while (sourceSet.length) {
      const entry = sourceSet.pop()!;
      results.push(entry);
      entry.out.forEach(handleOut(entry));
      entry.in.forEach(handleIn(entry));
    }
    return results;
  };

  const sortSubgraph = (g: Graph, v: string, cg: Graph, biasRight: boolean): SortResult => {
  const barycenter = (g: Graph, nodes: Set<string>): BarycenterEntry[] => {
    const nodeArray = Array.from(nodes);
    const nodeArrayLen = nodeArray.length;
    const result: BarycenterEntry[] = [];
    
    for (let i = 0; i < nodeArrayLen; i++) {
      const v = nodeArray[i];
      const node = g.node(v);
      if (!node) {
        result.push({ v, barycenter: 0, weight: 0 });
        continue;
      }
      const inV = node.in;
      const inVLen = inV.length;
      if (!inVLen) {
        result.push({ v });
        continue;
      }
      
      let sum = 0;
      let weight = 0;
      for (let j = 0; j < inVLen; j++) {
        const e = inV[j];
        const edge = e.label;
        const nodeU = e.vNode.label;
        sum += edge.weight * nodeU.order!;
        weight += edge.weight;
      }
      const barycenter = sum / weight;
      result.push({
        v,
        barycenter: barycenter,
        weight: weight,
      });
    }
    return result;
  };

    const sort = (entries: MappedEntry[], biasRight: boolean): SortResult => {
      const consumeUnsortable = (vs: string[], unsortable: MappedEntry[], index: number): number => {
        let last: MappedEntry | null = null;
        while (unsortable.length && (last = unsortable[unsortable.length - 1]) && last.i <= index) {
          unsortable.pop();
          vs.push(...last.vs);
          index++;
        }
        return index;
      };
      const compareWithBias = (bias: boolean) => {
        return function (entryV: MappedEntry, entryW: MappedEntry) {
          const vBary = entryV.barycenter!;
          const wBary = entryW.barycenter!;
          if (vBary < wBary) {
            return -1;
          } else if (vBary > wBary) {
            return 1;
          }
          return bias ? entryW.i - entryV.i : entryV.i - entryW.i;
        };
      };
      
      // partition with optimized loops
      const parts = { lhs: [] as MappedEntry[], rhs: [] as MappedEntry[] };
      const entriesLen = entries.length;
      
      for (let i = 0; i < entriesLen; i++) {
        const value = entries[i];
        if ("barycenter" in value) {
          parts.lhs.push(value);
        } else {
          parts.rhs.push(value);
        }
      }
      
      const sortable = parts.lhs;
      const unsortable = parts.rhs.sort((a, b) => -a.i + b.i);
      const vs: string[] = [];
      let sum = 0;
      let weight = 0;
      let vsIndex = 0;
      
      sortable.sort(compareWithBias(Boolean(biasRight)));
      vsIndex = consumeUnsortable(vs, unsortable, vsIndex);
      
      const sortableLen = sortable.length;
      for (let i = 0; i < sortableLen; i++) {
        const entry = sortable[i];
        vsIndex += entry.vs.length;
        vs.push(...entry.vs);
        sum += entry.barycenter! * entry.weight!;
        weight += entry.weight!;
        vsIndex = consumeUnsortable(vs, unsortable, vsIndex);
      }
      
      const result: SortResult = { vs: flat(vs) as string[] };
      if (weight) {
        result.barycenter = sum / weight;
        result.weight = weight;
      }
      return result;
    };

    const node = g.node(v);
    const bl = node && node.label ? node.label.borderLeft : undefined;
    const br = node && node.label ? node.label.borderRight : undefined;
    const subgraphs: Record<string, SortResult> = {};
    const movable = bl
      ? Array.from(g.children(v)).filter((w) => !bl.includes(w) && !br?.includes(w))
      : g.children(v);
    const barycenters = barycenter(g, new Set(movable));
    for (const entry of barycenters) {
      if (g.hasChildren(entry.v)) {
        const result = sortSubgraph(g, entry.v, cg, biasRight);
        subgraphs[entry.v] = result;
        if ("barycenter" in result) {
          if (entry.barycenter === undefined) {
            entry.barycenter = result.barycenter;
            entry.weight = result.weight;
          } else {
            entry.barycenter =
              (entry.barycenter! * entry.weight! + result.barycenter! * result.weight!) /
              (entry.weight! + result.weight!);
            entry.weight! += result.weight!;
          }
        }
      }
    }
    const entries = resolveConflicts(barycenters, cg);
    // expand subgraphs
    for (const entry of entries) {
      entry.vs = flat(entry.vs.map((v) => (subgraphs[v] ? subgraphs[v].vs : v))) as string[];
    }
    const result = sort(entries, biasRight);
    if (bl) {
      result.vs = flat([bl, result.vs, br]) as string[];
      const predecessors = g.predecessors(bl![0]);
      if (predecessors.size > 0) {
        const blPred = g.node(Array.from(predecessors)[0][0])!.label;
        const brPred = g.node(Array.from(g.predecessors(br![0]))[0][0])!.label;
        if (!("barycenter" in result)) {
          result.barycenter = 0;
          result.weight = 0;
        }
        result.barycenter =
          (result.barycenter! * result.weight! + blPred.order! + brPred.order!) / (result.weight! + 2);
        result.weight! += 2;
      }
    }
    return result;
  };

  const sweepLayerGraphs = (layerGraphs: LayerGraph[], biasRight: boolean): void => {
    const cg = new DagreGraph(true, false);
    for (const lg of layerGraphs) {
      const root = lg.root;
      const sorted = sortSubgraph(lg, root, cg, biasRight);
      const vs = sorted.vs;
      const length = vs.length;
      for (let i = 0; i < length; i++) {
        lg.node(vs[i])!.label.order = i;
      }
      // add subgraph constraints
      const prev: Record<string, string> = {};
      let rootPrev = "";
      let exit = false;
      for (const v of vs) {
        let child = lg.parent(v);
        let prevChild = null;
        while (child) {
          const parent = lg.parent(child);
          if (parent) {
            prevChild = prev[parent];
            prev[parent] = child;
          } else {
            prevChild = rootPrev;
            rootPrev = child;
          }
          if (prevChild && prevChild !== child) {
            cg.setEdge(prevChild, child, { weight: 1, minlen: 1 });
            exit = true;
            break;
          }
          child = parent;
        }
        if (exit) {
          break;
        }
      }
    }
  };

  // A function that takes a layering (an array of layers, each with an array of
  // ordererd nodes) and a graph and returns a weighted crossing count.
  //
  // Pre-conditions:
  //    1. Input graph must be simple (not a multigraph), directed, and include
  //       only simple edges.
  //    2. Edges in the input graph must have assigned weights.
  //
  // Post-conditions:
  //    1. The graph and layering matrix are left unchanged.
  //
  // This algorithm is derived from Barth, et al., 'Bilayer Cross Counting.'
  const crossCount = (g: Graph, layering: string[][], bestCC: number): number => {
    let count = 0;
    for (let i = 1; i < layering.length; i++) {
      const northLayer = layering[i - 1];
      const southLayer = layering[i];
      // Sort all of the edges between the north and south layers by their position in the north layer and then the south.
      // Map these edges to the position of their head in the south layer.
      const southPos = new Map();
      for (let i = 0; i < southLayer.length; i++) {
        southPos.set(southLayer[i], i);
      }
      const southEntries: Array<{pos: number; weight: number}> = [];
      for (const v of northLayer) {
        const entries: Array<{pos: number; weight: number}> = [];
        for (const e of g.node(v)!.out) {
          entries.push({
            pos: southPos.get(e.w),
            weight: e.label.weight,
          });
        }
        entries.sort((a, b) => a.pos - b.pos);
        for (const entry of entries) {
          southEntries.push(entry);
        }
      }
      // Build the accumulator tree
      let firstIndex = 1;
      while (firstIndex < southLayer.length) {
        firstIndex <<= 1;
      }
      const treeSize = 2 * firstIndex - 1;
      firstIndex -= 1;
      const tree = Array.from(new Array(treeSize), () => 0);
      // Calculate the weighted crossings
      for (const entry of southEntries) {
        let index = entry.pos + firstIndex;
        tree[index] += entry.weight;
        let weightSum = 0;
        while (index > 0) {
          if (index % 2) {
            weightSum += tree[index + 1];
          }
          index = (index - 1) >> 1;
          tree[index] += entry.weight;
        }
        count += entry.weight * weightSum;
      }
      if (count > bestCC) {
        break;
      }
    }
    return count;
  };

  // Assigns an initial order value for each node by performing a DFS search
  // starting from nodes in the first rank. Nodes are assigned an order in their
  // rank as they are first visited.
  //
  // This approach comes from Gansner, et al., 'A Technique for Drawing Directed
  // Graphs.'
  //
  // Returns a layering matrix with an array per layer and each layer sorted by
  // the order of its nodes.
  const initOrder = (g: Graph): string[][] => {
    const visited = new Set<string>();
    const nodes = Array.from(g.nodes.values()).filter((node) => !g.hasChildren(node.v));
    let maxRank = -1;
    for (const node of nodes) {
      const rank = node.label.rank;
      if (maxRank === -1 || (rank !== undefined && rank > maxRank)) {
        maxRank = rank!;
      }
    }
    if (maxRank !== -1) {
      const layers: string[][] = Array.from(new Array(maxRank + 1), () => []);
      const queue = nodes
        .sort((a, b) => a.label.rank! - b.label.rank!)
        .map((node) => node.v)
        .reverse();
      for (let i = 0; i < queue.length; i++) {
        const v = queue[i];
        if (!visited.has(v)) {
          visited.add(v);
          const rank = g.node(v)!.label.rank;
          if (rank !== undefined) {
            layers[rank].push(v);
          }
          const successors = Array.from(g.successors(v).keys());
          queue.push(...successors);
        }
      }
      return layers;
    }
    return [];
  };

  // Constructs a graph that can be used to sort a layer of nodes.
  // The graph will contain all base and subgraph nodes from the request layer in their original
  // hierarchy and any edges that are incident on these nodes and are of the type requested by the 'relationship' parameter.
  //
  // Nodes from the requested rank that do not have parents are assigned a root node in the output graph,
  // which is set in the root graph attribute.
  // This makes it easy to walk the hierarchy of movable nodes during ordering.
  //
  // Pre-conditions:
  //    1. Input graph is a DAG
  //    2. Base nodes in the input graph have a rank attribute
  //    3. Subgraph nodes in the input graph has minRank and maxRank attributes
  //    4. Edges have an assigned weight
  //
  // Post-conditions:
  //    1. Output graph has all nodes in the movable rank with preserved hierarchy.
  //    2. Root nodes in the movable layer are made children of the node
  //       indicated by the root attribute of the graph.
  //    3. Non-movable nodes incident on movable nodes, selected by the
  //       relationship parameter, are included in the graph (without hierarchy).
  //    4. Edges incident on movable nodes, selected by the relationship parameter, are added to the output graph.
  //    5. The weights for copied edges are aggregated as need, since the output graph is not a multi-graph.
  const buildLayerGraph = (g: Graph, nodes: GraphNode[], rankIndexes: Map<number, number> | null, rank: number, relationship: boolean): LayerGraph => {
    let root = "";
    while (g.hasNode((root = uniqueId("_root")))) {
      // continue
    }
    const graph = new DagreGraph(true, true);
    (graph as LayerGraph).root = root;
    graph.setDefaultNodeLabel((v) => {
      const node = g.node(v);
      return node ? node.label : undefined;
    });
    const length = nodes.length;
    if (g.hasBorder) {
      let i = 0;
      while (i < length) {
        const node = nodes[i++];
        const label = node.label;
        if (
          label.rank === rank ||
          ("minRank" in label &&
            "maxRank" in label &&
            label.minRank! <= rank &&
            rank <= label.maxRank!)
        ) {
          const v = node.v;
          graph.setNode(v);
          const parent = g.parent(v);
          graph.setParent(v, parent || root);
          // This assumes we have only short edges!
          if (relationship) {
            for (const e of node.in) {
              graph.setEdge(e.v, v, { weight: e.label.weight } as EdgeLabel);
            }
          } else {
            for (const e of node.out) {
              graph.setEdge(e.w, v, { weight: e.label.weight } as EdgeLabel);
            }
          }
          if ("minRank" in label) {
            graph.setNode(v, {
              borderLeft: [label.borderLeft![rank]],
              borderRight: [label.borderRight![rank]],
            } as NodeLabel);
          }
        }
      }
    } else {
      // When label.borderTop isn't set, labels don't have minRank and maxRank properties so checking them can be skipped.
      // And in that case, iterating nodes can be sped up by presorting nodes and using start indexes of each rank.
      let i = rankIndexes?.get(rank) || 0;
      while (i < length) {
        const node = nodes[i++];
        const label = node.label;
        if (label.rank !== rank) {
          break;
        }
        const v = node.v;
        graph.setNode(v);
        const parent = g.parent(v);
        graph.setParent(v, parent || root);
        // This assumes we have only short edges!
        if (relationship) {
          for (const e of node.in) {
            graph.setEdge(e.v, v, { weight: e.label.weight } as EdgeLabel);
          }
        } else {
          for (const e of node.out) {
            graph.setEdge(e.w, v, { weight: e.label.weight } as EdgeLabel);
          }
        }
      }
    }
    return graph as LayerGraph;
  };

  let layering = initOrder(g);
  
  const assignOrder = (g: Graph, layering: string[][]): void => {
    for (const layer of layering) {
      for (let i = 0; i < layer.length; i++) {
        g.node(layer[i])!.label.order = i;
      }
    }
  };
  assignOrder(g, layering);
  
  const rank = maxRank(g) || 0;
  const downLayerGraphs = new Array(rank);
  const upLayerGraphs = new Array(rank);
  const nodes = Array.from(g.nodes.values());
  let rankIndexes: Map<number, number> | null = null;
  if (!g.hasBorder) {
    nodes.sort((a, b) => {
      return a.label.rank! - b.label.rank!;
    });
    rankIndexes = new Map();
    for (let i = 0; i < nodes.length; ++i) {
      const node = nodes[i];
      const rank = node.label.rank;
      if (!rankIndexes.has(rank!)) {
        rankIndexes.set(rank!, i);
      }
    }
  }
  for (let i = 0; i < rank; i++) {
    downLayerGraphs[i] = buildLayerGraph(g, nodes, rankIndexes, i + 1, true);
    upLayerGraphs[i] = buildLayerGraph(g, nodes, rankIndexes, rank - i - 1, false);
  }
  let bestCC = Number.POSITIVE_INFINITY;
  let best: string[][] = [];
  for (let i = 0, lastBest = 0; lastBest < 4; ++i, ++lastBest) {
    sweepLayerGraphs(i % 2 ? downLayerGraphs : upLayerGraphs, i % 4 >= 2);
    layering = buildLayerMatrix(g);
    const cc = crossCount(g, layering, bestCC);
    if (cc < bestCC) {
      lastBest = 0;
      const length = layering.length;
      best = new Array(length);
      for (let j = 0; j < length; j++) {
        best[j] = layering[j].slice();
      }
      bestCC = cc;
    }
  }
  // Reduce crossings
  const calcDir = (idx0: number, idx1: number) => (idx0 < idx1 ? 1 : 2);
  for (let i = 4; i < best.length; i += 2) {
    const layer = best[i];
    for (let j = 0; j < layer.length; ++j) {
      const node = g.nodes.get(layer[j]);
      if (node && node.in && node.in.length === 2) {
        let n0 = node.in[0].vNode.in[0].vNode;
        let n1 = node.in[1].vNode.in[0].vNode;
        const indexes: number[] = [];
        let dirTotal = 0;
        for (let k = i - 2; k >= 0; k -= 2) {
          const layer0 = best[k];
          const idx0 = layer0.indexOf(n0.v);
          const idx1 = layer0.indexOf(n1.v);
          const dir = calcDir(idx0, idx1);
          dirTotal |= dir;
          if (
            idx0 === idx1 ||
            Math.abs(idx0 - idx1) !== 1 ||
            n0.in.length !== 1 ||
            n1.in.length !== 1 ||
            n0.out.length !== 1 ||
            n1.out.length !== 1
          ) {
            if (dirTotal === 3) {
              const topDir = dir;
              let l = k + 2;
              while (indexes.length !== 0) {
                const idx1 = indexes.pop()!;
                const idx0 = indexes.pop()!;
                const layer1 = best[l];
                const layer2 = best[l - 1];
                const idx2 = layer2.indexOf(g.node(layer1[idx0])!.in[0].v);
                const idx3 = layer2.indexOf(g.node(layer1[idx1])!.in[0].v);
                if (calcDir(idx0, idx1) !== topDir) {
                  [layer1[idx0], layer1[idx1]] = [layer1[idx1], layer1[idx0]];
                }
                if (calcDir(idx2, idx3) !== topDir) {
                  [layer2[idx2], layer2[idx3]] = [layer2[idx3], layer2[idx2]];
                }
                l += 2;
              }
            }
            break;
          }
          indexes.push(idx0, idx1);
          n0 = n0.in[0].vNode.in[0].vNode;
          n1 = n1.in[0].vNode.in[0].vNode;
        }
      }
    }
  }
  const exchange = (layer: string[], node0: GraphNode, node1: GraphNode) => {
    const index0 = layer.indexOf(node0.v);
    const index1 = layer.indexOf(node1.v);
    layer[index1] = node0.v;
    layer[index0] = node1.v;
  };
  for (let i = 0; i < best.length - 2; i += 2) {
    const layer0 = best[i];
    const layer1 = best[i + 1];
    const layer2 = best[i + 2];
    for (let j = 0; j < layer0.length; ++j) {
      const node0 = g.nodes.get(layer0[j]);
      if (node0 && node0.out && node0.out.length >= 2) {
        for (let k = 0; k < node0.out.length - 1; ++k) {
          const node1d = node0.out[k].wNode;
          const node2d = node0.out[k + 1].wNode;
          const node1 = node1d.out[0].wNode;
          const node2 = node2d.out[0].wNode;
          if (
            (layer1.indexOf(node1d.v) < layer1.indexOf(node2d.v)) !==
            (layer2.indexOf(node1.v) < layer2.indexOf(node2.v))
          ) {
            exchange(layer1, node1d, node2d);
          }
        }
      }
    }
    for (let j = 0; j < layer2.length; ++j) {
      const node0 = g.nodes.get(layer2[j]);
      if (node0 && node0.in && node0.in.length >= 2) {
        if (node0.in.length === 2) {
          const node1d = node0.in[0].vNode;
          const node2d = node0.in[1].vNode;
          const node1 = node1d.in[0].vNode;
          const node2 = node2d.in[0].vNode;
          if (
            (layer1.indexOf(node1d.v) < layer1.indexOf(node2d.v)) !==
            (layer0.indexOf(node1.v) < layer0.indexOf(node2.v))
          ) {
            exchange(layer1, node1d, node2d);
          }
        } else {
          const indexes1: number[] = [];
          for (let k = 0; k < node0.in.length; ++k) {
            const node1 = node0.in[k].vNode;
            const node2 = node1.in[0].vNode;
            const idx0 = layer0.indexOf(node2.v);
            const idx1 = layer1.indexOf(node1.v);
            // Store index temporarily for sorting
            (node0.in[k] as any).idx0 = idx0;
            indexes1.push(idx1);
          }
          node0.in.sort((a: GraphEdge, b: GraphEdge) => (a as any).idx0 - (b as any).idx0);
          indexes1.sort((a, b) => a - b);
          for (let k = 0; k < indexes1.length; ++k) {
            layer1[indexes1[k]] = node0.in[k].v;
          }
        }
      }
    }
  }
  for (let i = 0; i < best.length - 4; i += 2) {
    const layer0 = best[i];
    const layer2 = best[i + 2];
    const layer4 = best[i + 4];
    if (layer2.length >= 2 && layer4.length >= 2) {
      const layer1 = best[i + 1];
      const layer3 = best[i + 3];
      for (let j = 0; j < layer0.length; ++j) {
        const node0 = g.nodes.get(layer0[j]);
        if (node0 && node0.in && node0.out && node0.out.length >= 2) {
          for (let k = 0; k < node0.out.length - 1; ++k) {
            const node1u = node0.out[k].wNode;
            const node2u = node0.out[k + 1].wNode;
            const node1 = node1u.out[0].wNode;
            const node2 = node2u.out[0].wNode;
            if (node1.out.length === 1 && node2.out.length === 1) {
              const index1 = layer2.indexOf(node1.v);
              const index2 = layer2.indexOf(node2.v);
              if (index1 + 1 === index2) {
                const node1d = node1.out[0].wNode;
                const node2d = node2.out[0].wNode;
                if (node1d.out.length === 1 && node2d.out.length === 1) {
                  const node3 = node1d.out[0].wNode;
                  const node4 = node2d.out[0].wNode;
                  const index3 = layer4.indexOf(node3.v);
                  const index4 = layer4.indexOf(node4.v);
                  if (index3 > index4) {
                    exchange(layer1, node1u, node2u);
                    exchange(layer2, node1, node2);
                    exchange(layer3, node1d, node2d);
                    ++k;
                  }
                }
              }
            }
          }
        }
      }
      for (let j = 0; j < layer2.length - 1; ++j) {
        const node0 = g.nodes.get(layer2[j]);
        if (node0 && node0.in && node0.out && node0.in.length === 1 && node0.out.length === 1) {
          const node1 = g.nodes.get(layer2[j + 1]);
          if (node1 && node1.in && node1.out && node1.in.length === 1 && node1.out.length === 1) {
            const node0u = node0.in[0].vNode;
            const node1u = node1.in[0].vNode;
            if (node0u.in.length === 1 && node1u.in.length === 1) {
              const node2 = node0u.in[0].vNode;
              const node3 = node1u.in[0].vNode;
              let index0 = layer0.indexOf(node2.v);
              let index1 = layer0.indexOf(node3.v);
              if (index1 + 1 === index0) {
                const node0d = node0.out[0].wNode;
                const node1d = node1.out[0].wNode;
                index0 = layer3.indexOf(node0d.v);
                index1 = layer3.indexOf(node1d.v);
                if (index0 + 1 === index1 && node0d.out[0].wNode === node1d.out[0].wNode) {
                  exchange(layer1, node0u, node1u);
                  exchange(layer2, node0, node1);
                  exchange(layer3, node0d, node1d);
                  j += 1;
                }
              }
            }
          }
        }
      }
    }
  }
  assignOrder(g, best);
  
}
