import { Graph, GraphEdge, StackItem, isString, isStringArray } from './types.js';
import { uniqueId } from './utils.js';

/**
 * Makes the graph acyclic by reversing edges that create cycles.
 * Uses depth-first search to detect cycles and reverses the first edge in each cycle.
 * 
 * This is a critical preprocessing step for the layered layout algorithm,
 * as it ensures the graph can be arranged in layers without cycles.
 * 
 * @param g - The graph to make acyclic (will be modified)
 * 
 * @example
 * ```typescript
 * acyclic_run(graph);
 * ```
 */
export function acyclic_run(g: Graph): void {
  const edges: GraphEdge[] = [];
  const visited = new Set<string>();
  const path = new Set<string>();
  const stack: StackItem[] = Array.from(g.nodes.keys()).reverse();
  while (stack.length > 0) {
    const v = stack.pop();
    if (v === undefined) continue;
    if (isStringArray(v)) {
      path.delete(v[0]);
    } else if (isString(v) && !visited.has(v)) {
      visited.add(v);
      path.add(v);
      stack.push([v]);
      const node = g.node(v);
      if (node) {
        const out = node.out;
        for (let i = out.length - 1; i >= 0; i--) {
          const e = out[i];
          if (path.has(e.w)) {
            edges.push(e);
          }
          stack.push(e.w);
        }
      }
    }
  }
  for (const e of edges) {
    const label = e.label;
    g.removeEdge(e);
    label.forwardName = e.name;
    label.reversed = true;
    g.setEdge(e.w, e.v, label, uniqueId("rev"));
  }
}

/**
 * Restores the original edge directions by reversing the edges that were
 * reversed during the acyclic_run phase.
 * 
 * This is called after the layout algorithm completes to restore the
 * original graph structure.
 * 
 * @param g - The graph to restore (will be modified)
 * 
 * @example
 * ```typescript
 * acyclic_undo(graph);
 * ```
 */
export function acyclic_undo(g: Graph): void {
  for (const e of g.edges.values()) {
    const edge = e.label;
    if (edge.reversed) {
      edge.points!.reverse();
      g.removeEdge(e);
      const forwardName = edge.forwardName;
      delete edge.reversed;
      delete edge.forwardName;
      g.setEdge(e.w, e.v, edge, forwardName);
    }
  }
}
