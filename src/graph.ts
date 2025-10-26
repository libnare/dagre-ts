import { Graph, GraphNode, GraphEdge, NodeLabel, EdgeLabel, NodeNotFoundError, GraphStructureError } from './types.js';

/**
 * DagreGraph is the main graph data structure implementation.
 * Provides methods for managing nodes, edges, and graph hierarchy.
 * 
 * @class DagreGraph
 * @implements {Graph}
 * 
 * @example
 * ```typescript
 * const graph = new DagreGraph(true, true);
 * graph.setNode("node1", { width: 100, height: 50 });
 * graph.setEdge("node1", "node2", { weight: 1 });
 * ```
 */
export class DagreGraph implements Graph {
  directed: boolean;
  compound: boolean;
  nodes: Map<string, GraphNode>;
  edges: Map<string, GraphEdge>;
  _parent?: Map<string, string>;
  _children?: Map<string, Map<string, boolean>>;
  _defaultNodeLabelFn?: (v: string) => NodeLabel | undefined;
  hasBorder?: boolean;
  root?: string;

  /**
   * Creates a new DagreGraph instance.
   * 
   * @param directed - Whether the graph is directed
   * @param compound - Whether the graph supports hierarchy (parent-child relationships)
   * 
   * @example
   * ```typescript
   * const graph = new DagreGraph(true, true); // Directed compound graph
   * ```
   */
  constructor(directed: boolean, compound: boolean) {
    this.directed = directed;
    this.compound = compound;
    this._defaultNodeLabelFn = () => {
      return undefined;
    };
    this.nodes = new Map();
    this.edges = new Map();
    if (this.compound) {
      this._parent = new Map();
      this._children = new Map();
      this._children.set("\x00", new Map());
    }
  }

  /**
   * Set the default node label function.
   * This function is called when a node is created without an explicit label.
   * 
   * @param newDefault - Function that returns a default label for a node
   * 
   * @example
   * ```typescript
   * graph.setDefaultNodeLabel((v) => ({ width: 50, height: 30 }));
   * ```
   */
  setDefaultNodeLabel(newDefault: (v: string) => NodeLabel | undefined): void {
    this._defaultNodeLabelFn = newDefault;
  }

  /**
   * Add or update a node in the graph.
   * 
   * @param v - Node identifier
   * @param label - Optional node label/attributes
   * 
   * @example
   * ```typescript
   * graph.setNode("node1", { width: 100, height: 50 });
   * ```
   */
  setNode(v: string, label?: NodeLabel): void {
    const node = this.nodes.get(v);
    if (node) {
      if (label) {
        node.label = label;
      }
    } else {
      const defaultLabel = this._defaultNodeLabelFn?.(v);
      const nodeLabel = label || defaultLabel || { width: 0, height: 0 };
      const node: GraphNode = {
        label: nodeLabel,
        in: [],
        out: [],
        predecessors: new Map(),
        successors: new Map(),
        v,
      };
      this.nodes.set(v, node);
      if (this.compound) {
        this._parent?.set(v, "\x00");
        this._children?.set(v, new Map());
        this._children?.get("\x00")?.set(v, true);
      }
    }
  }

  /**
   * Get a node by its identifier.
   * 
   * @param v - Node identifier
   * @returns The graph node or undefined if not found
   * 
   * @example
   * ```typescript
   * const node = graph.node("node1");
   * ```
   */
  node(v: string): GraphNode | undefined {
    return this.nodes.get(v);
  }

  /**
   * Check if a node exists in the graph.
   * 
   * @param v - Node identifier
   * @returns True if the node exists
   * 
   * @example
   * ```typescript
   * if (graph.hasNode("node1")) { ... }
   * ```
   */
  hasNode(v: string): boolean {
    return this.nodes.has(v);
  }

  /**
   * Remove a node and all its incident edges from the graph.
   * 
   * @param v - Node identifier to remove
   * 
   * @example
   * ```typescript
   * graph.removeNode("node1");
   * ```
   */
  removeNode(v: string): void {
    const node = this.nodes.get(v);
    if (node) {
      if (this.compound) {
        const parent = this._parent?.get(v);
        if (parent) {
          this._children?.get(parent)?.delete(v);
        }
        this._parent?.delete(v);
        for (const child of this.children(v)) {
          this.setParent(child);
        }
        this._children?.delete(v);
      }
      for (const edge of node.in.concat()) {
        this.removeEdge(edge);
      }
      for (const edge of node.out.concat()) {
        this.removeEdge(edge);
      }
      this.nodes.delete(v);
    }
  }

  setParent(v: string, parent?: string): void {
    if (!this.compound) {
      throw new Error("Cannot set parent in a non-compound graph");
    }
    if (parent) {
      for (let ancestor: string | null = parent; ancestor !== null; ancestor = this.parent(ancestor)) {
        if (ancestor === v) {
          throw new Error(`Setting ${parent} as parent of ${v} would create a cycle.`);
        }
      }
      // Ensure parent node exists with default label
      if (!this.hasNode(parent)) {
        this.setNode(parent, { width: 0, height: 0 });
      }
    } else {
      parent = "\x00";
    }
    const currentParent = this._parent?.get(v);
    if (currentParent) {
      this._children?.get(currentParent)?.delete(v);
    }
    this._parent?.set(v, parent);
    this._children?.get(parent)?.set(v, true);
  }

  parent(v: string): string | null {
    if (this.compound) {
      const parent = this._parent?.get(v);
      if (parent && parent !== "\x00") {
        return parent;
      }
    }
    return null;
  }

  children(v?: string): IterableIterator<string> {
    if (this.compound) {
      const childrenMap = this._children?.get(v === undefined ? "\x00" : v);
      if (!childrenMap) {
        return [][Symbol.iterator]();
      }
      return childrenMap.keys();
    } else if (v === undefined) {
      return this.nodes.keys();
    } else if (this.hasNode(v)) {
      return [][Symbol.iterator]();
    }
    return [][Symbol.iterator]();
  }

  hasChildren(v?: string): boolean {
    if (this.compound) {
      const childrenMap = this._children?.get(v === undefined ? "\x00" : v);
      return childrenMap ? childrenMap.size > 0 : false;
    } else if (v === undefined) {
      return this.nodes.size > 0;
    }
    return false;
  }

  predecessors(v: string): Map<string, number> {
    const node = this.nodes.get(v);
    if (!node) {
      throw new NodeNotFoundError(v, 'predecessors lookup');
    }
    return node.predecessors;
  }

  successors(v: string): Map<string, number> {
    const node = this.nodes.get(v);
    if (!node) {
      throw new NodeNotFoundError(v, 'successors lookup');
    }
    return node.successors;
  }

  neighbors(v: string): Set<string> {
    const node = this.nodes.get(v);
    if (!node) {
      throw new NodeNotFoundError(v, 'neighbors lookup');
    }
    const set = new Set<string>();
    // Add predecessors
    for (const k of node.predecessors.keys()) {
      set.add(k);
    }
    // Add successors
    for (const k of node.successors.keys()) {
      set.add(k);
    }
    return set;
  }

  edge(v: string, w: string): GraphEdge | undefined {
    return this.edges.get(this._edgeKey(this.directed, v, w));
  }

  setEdge(v: string, w: string, label?: EdgeLabel, name?: string): void {
    const key = this._edgeKey(this.directed, v, w, name);
    const edge = this.edges.get(key);
    if (edge) {
      if (label) {
        edge.label = label;
      }
    } else {
      if (!this.directed && v > w) {
        [v, w] = [w, v];
      }
      const edgeLabel = label || { weight: 1, minlen: 1 };
      this.setNode(v);
      this.setNode(w);
      const wNode = this.nodes.get(w);
      const vNode = this.nodes.get(v);
      if (!wNode || !vNode) {
        throw new GraphStructureError('setEdge', `Nodes ${v} or ${w} not found`);
      }
      const edge: GraphEdge = { 
        label: edgeLabel, 
        v, 
        w, 
        name, 
        key, 
        vNode, 
        wNode 
      };
      this.edges.set(key, edge);
      const incrementOrInitEntry = (map: Map<string, number>, k: string) => {
        map.set(k, (map.get(k) ?? 0) + 1);
      };
      incrementOrInitEntry(wNode.predecessors, v);
      incrementOrInitEntry(vNode.successors, w);
      wNode.in.push(edge);
      vNode.out.push(edge);
    }
  }

  removeEdge(edge: GraphEdge): void {
    const key = edge.key;
    const v = edge.v;
    const w = edge.w;
    const wNode = edge.wNode;
    const vNode = edge.vNode;
    if (wNode.predecessors.has(v)) {
      const value = wNode.predecessors.get(v);
      if (value !== undefined) {
        if (value === 1) {
          wNode.predecessors.delete(v);
        } else {
          wNode.predecessors.set(v, value - 1);
        }
      }
    }
    if (vNode.successors.has(w)) {
      const value = vNode.successors.get(w);
      if (value !== undefined) {
        if (value === 1) {
          vNode.successors.delete(w);
        } else {
          vNode.successors.set(w, value - 1);
        }
      }
    }
    // Update arrays in-place
    const idxIn = wNode.in.findIndex((e: GraphEdge) => e.key === key);
    if (idxIn !== -1) {
      wNode.in.splice(idxIn, 1);
    }
    const idxOut = vNode.out.findIndex((e: GraphEdge) => e.key === key);
    if (idxOut !== -1) {
      vNode.out.splice(idxOut, 1);
    }
    this.edges.delete(key);
  }

  _edgeKey(isDirected: boolean, v: string, w: string, name?: string): string {
    if (!isDirected && v > w) {
      return name ? `${w}:${v}:${name}` : `${w}:${v}:`;
    }
    return name ? `${v}:${w}:${name}` : `${v}:${w}:`;
  }

  toString(): string {
    return [
      "[nodes]",
      Array.from(this.nodes.values())
        .map((n) => JSON.stringify(n.label))
        .join("\n"),
      "[edges]",
      Array.from(this.edges.values())
        .map((e: GraphEdge) => JSON.stringify(e.label))
        .join("\n"),
      "[parents]",
      JSON.stringify(this._parent, null, 2),
      "[children]",
      JSON.stringify(this._children, null, 2),
    ].join("\n");
  }
}
