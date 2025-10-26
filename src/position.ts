import { Graph, LayoutConfig, LayoutState, NodeLabel } from './types.js';
import { asNonCompoundGraph, buildLayerMatrix, getSetPool, getMapPool, releaseMapPool } from './utils.js';
import { DagreGraph } from './graph.js';

/**
 * Position assignment using the Brandes-Köpf algorithm.
 * Assigns horizontal coordinates to nodes within their ranks to minimize edge crossings.
 * 
 * This is the final step in the layered layout algorithm that determines the exact
 * x-coordinates of nodes. It uses a two-phase approach:
 * 1. Vertical alignment to create blocks of nodes
 * 2. Horizontal compaction to assign final coordinates
 * 
 * @param g - The graph to position (will be modified)
 * @param _state - Layout state (unused but kept for interface compatibility)
 * @param layout - Layout configuration
 * 
 * @example
 * ```typescript
 * position(graph, state, { align: 'ul' });
 * ```
 */
export function position(g: Graph, _state: LayoutState, layout: LayoutConfig): void {
  const addConflict = (conflicts: Map<string, Set<string>>, v: string, w: string): void => {
    if (v > w) {
      [v, w] = [w, v];
    }
    let conflictsV = conflicts.get(v);
    if (!conflictsV) {
      conflictsV = getSetPool<string>();
      conflicts.set(v, conflictsV);
    }
    conflictsV.add(w);
  };

  const hasConflict = (conflicts: Map<string, Set<string>>, v: string, w: string): boolean => {
    if (v > w) {
      [v, w] = [w, v];
    }
    return conflicts.has(v) && conflicts.get(v)!.has(w);
  };

  const buildBlockGraph = (g: Graph, layout: LayoutConfig, layering: string[][], root: Map<string, string>, reverseSep: boolean): Graph => {
    const nodeSep = layout.nodesep!;
    const edgeSep = layout.edgesep!;
    const blockGraph = new DagreGraph(true, false);
    for (const layer of layering) {
      let u: string | null = null;
      for (const v of layer) {
        const vRoot = root.get(v);
        blockGraph.setNode(vRoot!, {} as NodeLabel);
        if (u) {
          const uRoot = root.get(u);
          const vLabel = g.node(v)!.label;
          const wLabel = g.node(u)!.label;
          let sum = 0;
          let delta = 0;
          sum += vLabel.width / 2;
          if ("labelpos" in vLabel) {
            switch (vLabel.labelpos) {
              case "l":
                delta = -vLabel.width / 2;
                break;
              case "r":
                delta = vLabel.width / 2;
                break;
              default:
                throw new Error(`Unsupported label position '${vLabel.labelpos}'.`);
            }
          }
          if (delta) {
            sum += reverseSep ? delta : -delta;
          }
          delta = 0;
          sum += (vLabel.dummy ? edgeSep : nodeSep) / 2;
          sum += (wLabel.dummy ? edgeSep : nodeSep) / 2;
          sum += wLabel.width / 2;
          if ("labelpos" in wLabel) {
            switch (wLabel.labelpos) {
              case "l":
                delta = wLabel.width / 2;
                break;
              case "r":
                delta = -wLabel.width / 2;
                break;
              default:
                throw new Error(`Unsupported label position '${wLabel.labelpos}'.`);
            }
          }
          if (delta) {
            sum += reverseSep ? delta : -delta;
          }
          const edge = blockGraph.edge(uRoot!, vRoot!);
          const currentWeight = edge ? (edge.label as any) : 0;
          const max = Math.max(sum, currentWeight);
          if (edge) {
            (edge.label as any) = max;
          } else {
            blockGraph.setEdge(uRoot!, vRoot!, max as any);
          }
        }
        u = v;
      }
    }
    return blockGraph;
  };

  // Try to align nodes into vertical 'blocks' where possible.
  // This algorithm attempts to align a node with one of its median neighbors.
  // If the edge connecting a neighbor is a type-1 conflict then we ignore that possibility.
  // If a previous node has already formed a block with a node after the node we're trying to form a block with,
  // we also ignore that possibility - our blocks would be split in that scenario.
  const verticalAlignment = (layering: string[][], conflicts: Map<string, Set<string>>, neighborFn: (v: string) => Set<string>): { root: Map<string, string>, align: Map<string, string> } => {
    const root = new Map<string, string>();
    const align = new Map<string, string>();
    const pos = new Map<string, number>();
    // We cache the position here based on the layering because the graph and layering may be out of sync.
    // The layering matrix is manipulated to generate different extreme alignments.
    for (const layer of layering) {
      let order = 0;
      for (const v of layer) {
        root.set(v, v);
        align.set(v, v);
        pos.set(v, order);
        order++;
      }
    }
    for (const layer of layering) {
      let prevIdx = -1;
        for (const v of layer) {
          let ws = neighborFn(v);
          if (ws.size > 0) {
            const wsArray = Array.from(ws);
            wsArray.sort((a, b) => pos.get(a)! - pos.get(b)!);
            const mp = (wsArray.length - 1) / 2.0000001;
            const il = Math.ceil(mp);
            for (let i = Math.floor(mp); i <= il; i++) {
              const w = wsArray[i];
              if (align.get(v) === v && prevIdx < pos.get(w)! && !hasConflict(conflicts, v, w)) {
                const x = root.get(w)!;
                align.set(w, v);
                align.set(v, x);
                root.set(v, x);
                prevIdx = pos.get(w)!;
              }
            }
          }
        }
    }
    return { root, align };
  };

  const horizontalCompaction = (g: Graph, layout: LayoutConfig, layering: string[][], root: Map<string, string>, align: Map<string, string>, reverseSep: boolean): Map<string, number> => {
    // This portion of the algorithm differs from BK due to a number of problems.
    // Instead of their algorithm we construct a new block graph and do two sweeps.
    const blockG = buildBlockGraph(g, layout, layering, root, reverseSep);
    const borderType = reverseSep ? "borderLeft" : "borderRight";
    const xs = new Map<string, number>();
    
    // First pass, places blocks with the smallest possible coordinates.
    if (blockG.nodes.size > 0) {
      const stack = Array.from(blockG.nodes.keys());
      const visited = new Set<string>();
      
      while (stack.length > 0) {
        const v = stack.pop()!;
        if (visited.has(v)) {
          let max = 0;
          for (const e of blockG.node(v)!.in) {
            const edgeWeight = e.label as any;
            max = Math.max(max, xs.get(e.v)! + edgeWeight);
          }
          xs.set(v, max);
        } else {
          visited.add(v);
          stack.push(v);
          const predecessors = blockG.predecessors(v);
          for (const pred of predecessors.keys()) {
            stack.push(pred);
          }
        }
      }
    }
    
    // Second pass, removes unused space by moving blocks to the greatest coordinates without violating separation.
    if (blockG.nodes.size > 0) {
      const stack = Array.from(blockG.nodes.keys());
      const visited = new Set<string>();
      while (stack.length > 0) {
        const v = stack.pop()!;
        if (visited.has(v)) {
          let min = Number.POSITIVE_INFINITY;
          for (const e of blockG.node(v)!.out) {
            const edgeWeight = e.label as any;
            min = Math.min(min, xs.get(e.w)! - edgeWeight);
          }
          const label = g.node(v)!.label;
          if (label.dummy) {
            continue;
          }
          if (min !== Number.POSITIVE_INFINITY && label.borderType !== borderType) {
            xs.set(v, Math.max(xs.get(v)!, min));
          }
        } else {
          visited.add(v);
          stack.push(v);
          const successors = blockG.successors(v);
          for (const succ of successors.keys()) {
            stack.push(succ);
          }
        }
      }
    }
    // Assign x coordinates to all nodes
    for (const v of align.values()) {
      xs.set(v, xs.get(root.get(v)!)!);
    }
    
    // Debug: Check xs values after horizontalCompaction
    
    return xs;
  };

  // Marks all edges in the graph with a type-1 conflict with the 'type1Conflict' property.
  // A type-1 conflict is one where a non-inner segment crosses an inner segment.
  // An inner segment is an edge with both incident nodes marked with the 'dummy' property.
  //
  // This algorithm scans layer by layer, starting with the second, for type-1
  // conflicts between the current layer and the previous layer. For each layer
  // it scans the nodes from left to right until it reaches one that is incident
  // on an inner segment. It then scans predecessors to determine if they have
  // edges that cross that inner segment. At the end a final scan is done for all
  // nodes on the current rank to see if they cross the last visited inner segment.
  //
  // This algorithm (safely) assumes that a dummy node will only be incident on a
  // single node in the layers being scanned.
  const findType1Conflicts = (g: Graph, layering: string[][]): Map<string, Set<string>> => {
    const conflicts = getMapPool<string, Set<string>>();
    const layeringLen = layering.length;
    if (layeringLen > 0) {
      let [prev] = layering;
      for (let k = 1; k < layeringLen; k++) {
        const layer = layering[k];
        const layerLen = layer.length;
        // last visited node in the previous layer that is incident on an inner segment.
        let k0 = 0;
        // Tracks the last node in this layer scanned for crossings with a type-1 segment.
        let scanPos = 0;
        const prevLayerLength = prev.length;
        const lastNode = layer[layerLen - 1];
        for (let i = 0; i < layerLen; i++) {
          const v = layer[i];
          const w = g.node(v)!.label.dummy
            ? Array.from(g.predecessors(v).keys()).find((u) => g.node(u)!.label.dummy)
            : null;
          if (w || v === lastNode) {
            const k1 = w ? g.node(w)!.label.order : prevLayerLength;
            for (let j = scanPos; j <= i; j++) {
              const scanNode = layer[j];
              const predecessors = g.predecessors(scanNode);
              if (predecessors.size > 0) {
                for (const u of g.predecessors(scanNode).keys()) {
                  const uLabel = g.node(u)!.label;
                  const uPos = uLabel.order;
                  if (
                    (uPos! < k0 || k1! < uPos!) &&
                    !(uLabel.dummy && g.node(scanNode)!.label.dummy)
                  ) {
                    addConflict(conflicts, u, scanNode);
                  }
                }
              }
            }
            scanPos = i + 1;
            k0 = k1!;
          }
        }
        prev = layer;
      }
    }
    return conflicts;
  };

  const findType2Conflicts = (g: Graph, layering: string[][]): Map<string, Set<string>> => {
    const conflicts = getMapPool<string, Set<string>>();
    const scan = (south: string[], southPos: number, southEnd: number, prevNorthBorder: number, nextNorthBorder: number) => {
      for (let i = southPos; i < southEnd; i++) {
        const v = south[i];
        if (g.node(v)!.label.dummy) {
          for (const u of g.predecessors(v).keys()) {
            const uNode = g.node(u)!.label;
            if (uNode.dummy && (uNode.order! < prevNorthBorder || uNode.order! > nextNorthBorder)) {
              addConflict(conflicts, u, v);
            }
          }
        }
      }
    };
    const layeringLen = layering.length;
    if (layeringLen > 0) {
      let [north] = layering;
      for (let i = 1; i < layeringLen; i++) {
        const south = layering[i];
        const southLen = south.length;
        let prevNorthPos = -1;
        let nextNorthPos = 0;
        let southPos = 0;
        for (let southLookahead = 0; southLookahead < southLen; southLookahead++) {
          const v = south[southLookahead];
          if (g.node(v)!.label.dummy === "border") {
            const predecessors = g.predecessors(v);
            if (predecessors.size > 0) {
              nextNorthPos = g.node(predecessors.keys().next().value!)!.label.order!;
              scan(south, southPos, southLookahead, prevNorthPos, nextNorthPos);
              southPos = southLookahead;
              prevNorthPos = nextNorthPos;
            }
          }
          scan(south, southPos, southLen, nextNorthPos, north.length);
        }
        north = south;
      }
    }
    return conflicts;
  };

  g = asNonCompoundGraph(g);
  const layering = buildLayerMatrix(g);
  const ranksep = layout.ranksep!;
  
  // Assign y-coordinate based on rank
  let y = 0;
  for (const layer of layering) {
    const maxHeight = layer.reduce((a, v) => Math.max(a, g.node(v)!.label.height), 0);
    for (const v of layer) {
      g.node(v)!.label.y = y + maxHeight / 2;
    }
    y += maxHeight + ranksep;
  }
  
  // Debug: Check first few nodes after Y assignment
  // Coordinate assignment based on Brandes and Köpf, 'Fast and Simple Horizontal Coordinate Assignment.'
  const type1Conflicts = findType1Conflicts(g, layering);
  const type2Conflicts = findType2Conflicts(g, layering);
  const conflicts = getMapPool<string, Set<string>>();
  
  // Merge conflicts from both types
  for (const [key, value] of type1Conflicts.entries()) {
    conflicts.set(key, value);
  }
  for (const [key, value] of type2Conflicts.entries()) {
    if (conflicts.has(key)) {
      const existing = conflicts.get(key)!;
      for (const item of value) {
        existing.add(item);
      }
    } else {
      conflicts.set(key, value);
    }
  }
  
  // Release the individual conflict maps
  releaseMapPool(type1Conflicts);
  releaseMapPool(type2Conflicts);
  const xss: Record<string, Map<string, number>> = {};
  for (const vertical of ["u", "d"]) {
    let adjustedLayering = vertical === "u" ? layering : Object.values(layering).reverse();
    for (const horizontal of ["l", "r"]) {
      if (horizontal === "r") {
        adjustedLayering = adjustedLayering.map((layer) => Object.values(layer).reverse());
      }
      const neighborFn = (v: string) => new Set((vertical === "u" ? g.predecessors : g.successors).call(g, v).keys());
      const align = verticalAlignment(adjustedLayering, conflicts, neighborFn);
      const xs = horizontalCompaction(
        g,
        layout,
        adjustedLayering,
        align.root,
        align.align,
        horizontal === "r",
      );
      if (horizontal === "r") {
        for (const [key, value] of xs.entries()) {
          xs.set(key, -value);
        }
      }
      xss[vertical + horizontal] = xs;
    }
  }
  
  // Create xss object with ul, ur, dl, dr properties like original
  const xssObj = xss;
  
  // Find smallest width alignment: Returns the alignment that has the smallest width of the given alignments.
  let minWidth = Number.POSITIVE_INFINITY;
  let minValue: Map<string, number> | null = null;
  for (const xs of Object.values(xss)) {
    let max = Number.NEGATIVE_INFINITY;
    let min = Number.POSITIVE_INFINITY;
    for (const [v, x] of xs.entries()) {
      const halfWidth = g.node(v)!.label.width / 2;
      max = Math.max(x + halfWidth, max);
      min = Math.min(x - halfWidth, min);
    }
    const width = max - min;
    if (width < minWidth) {
      minWidth = width;
      minValue = xs;
    }
  }
  // Align the coordinates of each of the layout alignments such that
  // left-biased alignments have their minimum coordinate at the same point as
  // the minimum coordinate of the smallest width alignment and right-biased
  // alignments have their maximum coordinate at the same point as the maximum
  // coordinate of the smallest width alignment.
  const alignTo = minValue;
  const range = (values: number[]): [number, number] => {
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (const value of values) {
      if (value < min) {
        min = value;
      }
      if (value > max) {
        max = value;
      }
    }
    return [min, max];
  };
  const alignToRange = range(Array.from(alignTo!.values()));
  for (const vertical of ["u", "d"]) {
    for (const horizontal of ["l", "r"]) {
      const alignment = vertical + horizontal;
      const xs = xss[alignment];
      if (xs !== alignTo) {
        const vsValsRange = range(Array.from(xs.values()));
        const delta =
          horizontal === "l"
            ? alignToRange[0] - vsValsRange[0]
            : alignToRange[1] - vsValsRange[1];
        if (delta) {
          const list = new Map<string, number>();
          for (const [key, value] of xs.entries()) {
            list.set(key, value + delta);
          }
          xss[alignment] = list;
        }
      }
    }
  }
  
  // balance
  const align = layout.align;
  if (align) {
    const xs = xssObj[align.toLowerCase()];
    if (xs) {
      for (const v of xssObj.ul.keys()) {
        g.node(v)!.label.x = xs.get(v);
      }
    }
  } else {
    for (const v of xssObj.ul.keys()) {
      const xs = [xssObj.ul.get(v), xssObj.ur.get(v), xssObj.dl.get(v), xssObj.dr.get(v)].sort(
        (a, b) => a! - b!,
      );
      g.node(v)!.label.x = (xs[1]! + xs[2]!) / 2;
    }
  }
  
  // Release pooled resources
  releaseMapPool(conflicts);
}
