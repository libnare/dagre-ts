import { Graph, NodeLabel } from './types.js';
import { DagreGraph } from './graph.js';

// Global unique ID counter
let uniqueIdCounter = 0;

/**
 * Object pool for arrays to reduce garbage collection overhead.
 * Reuses arrays by clearing them instead of creating new ones.
 */
export class ArrayPool<T> {
  private pool: T[][] = [];
  private enabled: boolean = true;

  constructor() {
    // No size limits
  }

  /**
   * Get an array from the pool or create a new one.
   * @returns A cleared array ready for use
   */
  get(): T[] {
    if (!this.enabled || this.pool.length === 0) {
      return [];
    }
    return this.pool.pop() || [];
  }

  /**
   * Return an array to the pool for reuse.
   * No limits - test unlimited pooling.
   * @param arr - The array to return to the pool
   */
  release(arr: T[]): void {
    if (!this.enabled) {
      return;
    }
    arr.length = 0; // Clear the array
    this.pool.push(arr);
  }

  /**
   * Enable or disable pooling based on graph size.
   * @param enabled - Whether pooling should be enabled
   */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.clear();
    }
  }

  /**
   * Clear the entire pool.
   */
  clear(): void {
    this.pool.length = 0;
  }
}

/**
 * Object pool for Maps to reduce garbage collection overhead.
 */
export class MapPool<K, V> {
  private pool: Map<K, V>[] = [];
  private enabled: boolean = true;

  constructor() {
    // No size limits
  }

  /**
   * Get a Map from the pool or create a new one.
   * @returns A cleared Map ready for use
   */
  get(): Map<K, V> {
    if (!this.enabled || this.pool.length === 0) {
      return new Map<K, V>();
    }
    return this.pool.pop() || new Map<K, V>();
  }

  /**
   * Return a Map to the pool for reuse.
   * No limits - test unlimited pooling.
   * @param map - The Map to return to the pool
   */
  release(map: Map<K, V>): void {
    if (!this.enabled) {
      return;
    }
    map.clear();
    this.pool.push(map);
  }

  /**
   * Enable or disable pooling based on graph size.
   * @param enabled - Whether pooling should be enabled
   */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.clear();
    }
  }

  /**
   * Clear the entire pool.
   */
  clear(): void {
    this.pool.length = 0;
  }
}

/**
 * Object pool for Sets to reduce garbage collection overhead.
 */
export class SetPool<T> {
  private pool: Set<T>[] = [];
  private enabled: boolean = true;

  constructor() {
    // No size limits
  }

  /**
   * Get a Set from the pool or create a new one.
   * @returns A cleared Set ready for use
   */
  get(): Set<T> {
    if (!this.enabled || this.pool.length === 0) {
      return new Set<T>();
    }
    return this.pool.pop() || new Set<T>();
  }

  /**
   * Return a Set to the pool for reuse.
   * No limits - test unlimited pooling.
   * @param set - The Set to return to the pool
   */
  release(set: Set<T>): void {
    if (!this.enabled) {
      return;
    }
    set.clear();
    this.pool.push(set);
  }

  /**
   * Enable or disable pooling based on graph size.
   * @param enabled - Whether pooling should be enabled
   */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.clear();
    }
  }

  /**
   * Clear the entire pool.
   */
  clear(): void {
    this.pool.length = 0;
  }
}

// Global pools for common use cases
export const globalArrayPool = new ArrayPool<any>();
export const globalMapPool = new MapPool<string, any>();
export const globalSetPool = new SetPool<string>();

/**
 * Initialize pooling for optimal performance.
 * All pools are enabled by default with no size limits.
 */
export function initializePooling(): void {
  globalArrayPool.setEnabled(true);
  globalMapPool.setEnabled(true);
  globalSetPool.setEnabled(true);
}

// Helper functions for type-safe pool access
export function getArrayPool<T>(): T[] {
  return globalArrayPool.get() as T[];
}

export function getMapPool<K, V>(): Map<K, V> {
  return globalMapPool.get() as Map<K, V>;
}

export function getSetPool<T>(): Set<T> {
  return globalSetPool.get() as Set<T>;
}

export function releaseArrayPool<T>(arr: T[]): void {
  globalArrayPool.release(arr as any[]);
}

export function releaseMapPool<K, V>(map: Map<K, V>): void {
  globalMapPool.release(map as Map<string, any>);
}

export function releaseSetPool<T>(set: Set<T>): void {
  globalSetPool.release(set as Set<string>);
}

/**
 * Generate a unique ID with the given prefix.
 * Uses a global counter to ensure uniqueness across the entire application.
 * 
 * @param prefix - The prefix to prepend to the unique number
 * @returns A unique string identifier
 * 
 * @example
 * ```typescript
 * uniqueId("node_"); // "node_1"
 * uniqueId("edge_"); // "edge_2"
 * ```
 */
export function uniqueId(prefix: string): string {
  const id = ++uniqueIdCounter;
  return prefix + id;
}

/**
 * Reset the global unique ID counter to 0.
 * This is typically called at the start of each layout operation
 * to ensure consistent ID generation.
 */
export function resetUniqueId(): void {
  uniqueIdCounter = 0;
}

/**
 * Flatten a nested array structure one level deep.
 * If the array is already flat (no nested arrays), returns it unchanged.
 * 
 * @param list - The array to flatten
 * @returns A flattened array
 * 
 * @example
 * ```typescript
 * flat([1, [2, 3], 4]); // [1, 2, 3, 4]
 * flat([1, 2, 3]); // [1, 2, 3] (unchanged)
 * ```
 */
export function flat<T>(list: T[]): T[] {
  if (Array.isArray(list) && list.every((item) => !Array.isArray(item))) {
    return list;
  }
  const target: T[] = [];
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
}

/**
 * Add a dummy node to the graph and return its ID.
 * Dummy nodes are used internally by the layout algorithm for various purposes
 * such as edge routing, label placement, and compound graph handling.
 * 
 * @param g - The graph to add the dummy node to
 * @param type - The type of dummy node (e.g., "edge", "border", "selfedge")
 * @param label - The label/attributes for the dummy node
 * @param name - The prefix for generating a unique ID
 * @returns The unique ID of the created dummy node
 * 
 * @example
 * ```typescript
 * const dummyId = addDummyNode(graph, "edge", { width: 0, height: 0 }, "_d");
 * ```
 */
export function addDummyNode(g: Graph, type: string, label: NodeLabel, name: string): string {
  let v = "";
  do {
    v = uniqueId(name);
  } while (g.hasNode(v));
  label.dummy = type;
  g.setNode(v, label);
  return v;
}

/**
 * Convert a compound graph to a non-compound graph by removing hierarchy.
 * Only includes nodes that don't have children, effectively flattening the structure.
 * 
 * @param g - The compound graph to convert
 * @returns A new non-compound graph with the same nodes and edges
 * 
 * @example
 * ```typescript
 * const flatGraph = asNonCompoundGraph(compoundGraph);
 * ```
 */
export function asNonCompoundGraph(g: Graph): Graph {
  const graph = new DagreGraph(true, false);
  for (const node of g.nodes.values()) {
    const v = node.v;
    if (!g.hasChildren(v)) {
      graph.setNode(v, node.label);
    }
  }
  for (const e of g.edges.values()) {
    graph.setEdge(e.v, e.w, e.label);
  }
  return graph;
}

/**
 * Find the maximum rank value in the graph.
 * 
 * @param g - The graph to search
 * @returns The maximum rank value, or undefined if no nodes have ranks
 * 
 * @example
 * ```typescript
 * const max = maxRank(graph); // 5
 * ```
 */
export function maxRank(g: Graph): number | undefined {
  let rank = Number.NEGATIVE_INFINITY;
  for (const node of g.nodes.values()) {
    const x = node.label.rank;
    if (x !== undefined && x > rank) {
      rank = x;
    }
  }
  return rank === Number.NEGATIVE_INFINITY ? undefined : rank;
}

/**
 * Build a layer matrix from a graph with assigned ranks and orders.
 * Creates a 2D array where each row represents a rank and contains
 * the node IDs in their assigned order within that rank.
 * 
 * @param g - The graph with assigned ranks and orders
 * @returns A 2D array where layering[rank][order] = nodeId
 * 
 * @example
 * ```typescript
 * const layers = buildLayerMatrix(graph);
 * // layers[0] = ["node1", "node2"] // rank 0 nodes
 * // layers[1] = ["node3"] // rank 1 nodes
 * ```
 */
export function buildLayerMatrix(g: Graph): string[][] {
  const maxRankValue = maxRank(g);
  const length = maxRankValue === undefined ? 0 : maxRankValue + 1;
  const layering: string[][] = Array.from(new Array(length), () => []);
  for (const node of g.nodes.values()) {
    const label = node.label;
    const rank = label.rank;
    if (rank !== undefined) {
      layering[rank][label.order!] = node.v;
    }
  }
  return layering;
}
