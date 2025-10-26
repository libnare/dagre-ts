// Custom error classes
export class DagreError extends Error {
  constructor(message: string, public code?: string) {
    super(message);
    this.name = 'DagreError';
  }
}

export class GraphError extends DagreError {
  constructor(message: string, public nodeId?: string) {
    super(message, 'GRAPH_ERROR');
    this.name = 'GraphError';
  }
}

export class LayoutError extends DagreError {
  constructor(message: string, public step?: string) {
    super(message, 'LAYOUT_ERROR');
    this.name = 'LayoutError';
  }
}

/**
 * Error thrown when a requested node is not found in the graph.
 */
export class NodeNotFoundError extends GraphError {
  constructor(nodeId: string, context?: string) {
    super(`Node '${nodeId}' not found${context ? ` in ${context}` : ''}`, nodeId);
    this.name = 'NodeNotFoundError';
  }
}

/**
 * Error thrown when a requested edge is not found in the graph.
 */
export class EdgeNotFoundError extends GraphError {
  constructor(sourceId: string, targetId: string, context?: string) {
    super(`Edge '${sourceId}' -> '${targetId}' not found${context ? ` in ${context}` : ''}`, sourceId);
    this.name = 'EdgeNotFoundError';
  }
}

/**
 * Error thrown when a cycle is detected in a graph that should be acyclic.
 */
export class CycleDetectedError extends GraphError {
  constructor(cyclePath: string[], context?: string) {
    super(`Cycle detected: ${cyclePath.join(' -> ')}${context ? ` in ${context}` : ''}`, cyclePath[0]);
    this.name = 'CycleDetectedError';
  }
}

/**
 * Error thrown when an invalid rank value is encountered.
 */
export class InvalidRankError extends LayoutError {
  constructor(rank: number, context?: string) {
    super(`Invalid rank value: ${rank}${context ? ` in ${context}` : ''}`, 'RANK_ERROR');
    this.name = 'InvalidRankError';
  }
}

/**
 * Error thrown when an invalid configuration is provided.
 */
export class InvalidConfigError extends LayoutError {
  constructor(configKey: string, value: unknown, context?: string) {
    super(`Invalid configuration for '${configKey}': ${value}${context ? ` in ${context}` : ''}`, 'CONFIG_ERROR');
    this.name = 'InvalidConfigError';
  }
}

/**
 * Error thrown when a graph operation fails due to structural constraints.
 */
export class GraphStructureError extends GraphError {
  constructor(operation: string, reason: string, context?: string) {
    super(`Graph structure error in ${operation}: ${reason}${context ? ` in ${context}` : ''}`);
    this.name = 'GraphStructureError';
  }
}

// Constants for rank directions
export const RANK_DIRECTIONS = {
  TB: 'TB',  // Top to Bottom
  BT: 'BT',  // Bottom to Top
  LR: 'LR',  // Left to Right
  RL: 'RL'   // Right to Left
} as const;

// Constants for label positions
export const LABEL_POSITIONS = {
  LEFT: 'l',
  RIGHT: 'r',
  CENTER: 'c'
} as const;

// Constants for ranker algorithms
export const RANKERS = {
  NETWORK_SIMPLEX: 'network-simplex',
  TIGHT_TREE: 'tight-tree',
  LONGEST_PATH: 'longest-path'
} as const;

// Constants for alignment
export const ALIGNMENTS = {
  UL: 'ul',  // Up-Left
  UR: 'ur',  // Up-Right
  DL: 'dl',  // Down-Left
  DR: 'dr'   // Down-Right
} as const;

// Branded types for better type safety
export type NodeId = string & { readonly __brand: 'NodeId' };
export type EdgeId = string & { readonly __brand: 'EdgeId' };
export type RankValue = number & { readonly __brand: 'RankValue' };
export type OrderValue = number & { readonly __brand: 'OrderValue' };

// Type definitions for constants
export type RankDirection = typeof RANK_DIRECTIONS[keyof typeof RANK_DIRECTIONS];
export type LabelPosition = typeof LABEL_POSITIONS[keyof typeof LABEL_POSITIONS];
export type Ranker = typeof RANKERS[keyof typeof RANKERS];
export type Alignment = typeof ALIGNMENTS[keyof typeof ALIGNMENTS];

/**
 * Represents a node in the graph layout.
 * 
 * @interface Node
 * @property v - Unique identifier for the node
 * @property width - Width of the node in pixels
 * @property height - Height of the node in pixels
 * @property parent - Optional parent node ID for compound graphs
 * @property x - X coordinate (assigned by layout algorithm)
 * @property y - Y coordinate (assigned by layout algorithm)
 * 
 * @example
 * ```typescript
 * const node: Node = {
 *   v: "node1",
 *   width: 100,
 *   height: 50,
 *   x: 10,
 *   y: 20
 * };
 * ```
 */
export interface Node {
  readonly v: string;
  width: number;
  height: number;
  parent?: string | null;
  x?: number;
  y?: number;
}

/**
 * Represents an edge in the graph layout.
 * 
 * @interface Edge
 * @property v - Source node identifier
 * @property w - Target node identifier
 * @property minlen - Minimum length constraint for the edge
 * @property weight - Weight of the edge (affects layout priority)
 * @property width - Width of edge label in pixels
 * @property height - Height of edge label in pixels
 * @property labeloffset - Offset for edge label positioning
 * @property labelpos - Position of edge label ('l', 'r', 'c')
 * @property points - Control points for edge path (assigned by layout)
 * @property x - X coordinate of edge label (assigned by layout)
 * @property y - Y coordinate of edge label (assigned by layout)
 * 
 * @example
 * ```typescript
 * const edge: Edge = {
 *   v: "node1",
 *   w: "node2",
 *   minlen: 1,
 *   weight: 1,
 *   labelpos: "r"
 * };
 * ```
 */
export interface Edge {
  readonly v: string;
  readonly w: string;
  minlen?: number;
  weight?: number;
  width?: number;
  height?: number;
  labeloffset?: number;
  labelpos?: LabelPosition;
  points?: Array<{x: number; y: number}>;
  x?: number;
  y?: number;
}

/**
 * Configuration options for the layout algorithm.
 * 
 * @interface LayoutConfig
 * @property ranksep - Vertical separation between ranks in pixels (default: 50)
 * @property edgesep - Horizontal separation between edges in pixels (default: 20)
 * @property nodesep - Horizontal separation between nodes in pixels (default: 50)
 * @property rankdir - Direction of the layout ('TB', 'BT', 'LR', 'RL')
 * @property ranker - Algorithm for rank assignment ('network-simplex', 'tight-tree', 'longest-path')
 * @property align - Alignment strategy ('ul', 'ur', 'dl', 'dr')
 * 
 * @example
 * ```typescript
 * const config: LayoutConfig = {
 *   ranksep: 100,
 *   nodesep: 80,
 *   rankdir: "TB",
 *   ranker: "network-simplex"
 * };
 * ```
 */
export interface LayoutConfig {
  ranksep?: number;
  edgesep?: number;
  nodesep?: number;
  rankdir?: RankDirection;
  ranker?: Ranker;
  align?: Alignment;
}

/**
 * Internal state maintained during layout computation.
 * 
 * @interface LayoutState
 * @property width - Total width of the layout
 * @property height - Total height of the layout
 * @property nodeRankFactor - Factor for node rank calculations
 * @property nestingRoot - Root node for nesting operations
 * @property maxRank - Maximum rank value in the graph
 * @property dummyChains - Array of dummy node chains
 * @property log - Optional debug log information
 */
export interface LayoutState {
  width: number;
  height: number;
  nodeRankFactor?: number;
  nestingRoot?: string;
  maxRank?: number;
  dummyChains?: string[];
  log?: string;
}

export interface SelfEdge {
  e: GraphEdge;
  label: EdgeLabel;
}

export interface NodeLabel {
  width: number;
  height: number;
  rank?: number;
  order?: number;
  x?: number;
  y?: number;
  dummy?: string;
  selfEdges?: SelfEdge[];
  borderTop?: string;
  borderBottom?: string;
  borderLeft?: string[];
  borderRight?: string[];
  minRank?: number;
  maxRank?: number;
  parent?: string;
  low?: number;
  lim?: number;
  borderType?: string;
  edgeLabel?: EdgeLabel;
  edgeObj?: GraphEdge;
  label?: EdgeLabel;
  labelpos?: string;
  labeloffset?: number;
  labelRank?: number;
  forwardName?: string;
  reversed?: boolean;
  points?: Array<{x: number; y: number}>;
  weight?: number;
  minlen?: number;
  cutvalue?: number;
  e?: GraphEdge;
}

export interface EdgeLabel {
  weight: number;
  minlen: number;
  width?: number;
  height?: number;
  labeloffset?: number;
  labelpos?: string;
  points?: Array<{x: number; y: number}>;
  x?: number;
  y?: number;
  dummy?: string;
  forwardName?: string;
  reversed?: boolean;
  labelRank?: number;
  nestingEdge?: boolean;
  cutvalue?: number;
}

export interface GraphNode {
  label: NodeLabel;
  in: GraphEdge[];
  out: GraphEdge[];
  predecessors: Map<string, number>;
  successors: Map<string, number>;
  v: string;
}

export interface GraphEdge {
  label: EdgeLabel;
  v: string;
  w: string;
  name?: string;
  key: string;
  vNode: GraphNode;
  wNode: GraphNode;
}

export interface GraphData {
  nodes: Node[];
  edges: Edge[];
  layout?: LayoutConfig;
  options?: {
    direction?: string;
    name?: boolean;
    weights?: boolean;
    attributes?: boolean;
  };
  schema?: string;
  identifier?: string;
  timestamp?: string;
}

export interface LayoutResult {
  width: number;
  height: number;
  nodes: Node[];
  edges: Edge[];
}

export interface DagreModule {
  layout: (nodes: Node[], edges: Edge[], config: LayoutConfig, state: LayoutState) => void;
}

export interface GraphConstructor {
  new (directed: boolean, compound: boolean): Graph;
}

// Order algorithm types
export interface BarycenterEntry {
  v: string;
  barycenter?: number;
  weight?: number;
}

export interface MappedEntry {
  indegree: number;
  in: MappedEntry[];
  out: MappedEntry[];
  vs: string[];
  i: number;
  barycenter?: number;
  weight?: number;
  merged?: boolean;
}

export interface SortResult {
  vs: string[];
  barycenter?: number;
  weight?: number;
}

export interface LayerGraph extends Graph {
  root: string;
}

// Stack types for algorithm traversals
export type StackItem = GraphNode | GraphNode[] | string | string[];

// Type guards for node labels
export function isDummyNodeLabel(label: NodeLabel): boolean {
  return label.dummy !== undefined;
}

export function isEdgeDummyNodeLabel(label: NodeLabel): boolean {
  return label.dummy === "edge";
}

export function isEdgeLabelDummyNodeLabel(label: NodeLabel): boolean {
  return label.dummy === "edge-label";
}

export function isSelfEdgeDummyNodeLabel(label: NodeLabel): boolean {
  return label.dummy === "selfedge";
}

export function isBorderDummyNodeLabel(label: NodeLabel): boolean {
  return label.dummy === "border";
}

export function isRootDummyNodeLabel(label: NodeLabel): boolean {
  return label.dummy === "root";
}

export function isRegularNodeLabel(label: NodeLabel): boolean {
  return label.dummy === undefined;
}

// Type guards for edge labels
export function isCutValueEdgeLabel(label: EdgeLabel): boolean {
  return label.cutvalue !== undefined;
}

// Stack type guards
export function isGraphNodeArray(item: StackItem): item is GraphNode[] {
  return Array.isArray(item) && item.length > 0 && typeof item[0] === 'object' && 'label' in item[0];
}

export function isStringArray(item: StackItem): item is string[] {
  return Array.isArray(item) && item.length > 0 && typeof item[0] === 'string';
}

export function isGraphNode(item: StackItem): item is GraphNode {
  return !Array.isArray(item) && typeof item === 'object' && 'label' in item;
}

export function isString(item: StackItem): item is string {
  return typeof item === 'string';
}

// Assertion functions for runtime type checking
export function assertIsNodeId(value: string): asserts value is NodeId {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`Invalid NodeId: ${value}`);
  }
}

export function assertIsEdgeId(value: string): asserts value is EdgeId {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`Invalid EdgeId: ${value}`);
  }
}

export function assertIsRankValue(value: number): asserts value is RankValue {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new Error(`Invalid RankValue: ${value}`);
  }
}

export function assertIsOrderValue(value: number): asserts value is OrderValue {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new Error(`Invalid OrderValue: ${value}`);
  }
}

/**
 * Core graph data structure interface.
 * Provides methods for managing nodes, edges, and graph hierarchy.
 * 
 * @interface Graph
 * @property directed - Whether the graph is directed
 * @property compound - Whether the graph supports hierarchy (parent-child relationships)
 * @property nodes - Map of node ID to GraphNode
 * @property edges - Map of edge key to GraphEdge
 * @property _parent - Internal map of node to parent relationships
 * @property _children - Internal map of node to children relationships
 * @property _defaultNodeLabelFn - Function to create default node labels
 * @property hasBorder - Whether the graph has border nodes for compound graphs
 * @property root - Root node ID for the graph
 * 
 * @example
 * ```typescript
 * const graph = new DagreGraph(true, true);
 * graph.setNode("node1", { width: 100, height: 50 });
 * graph.setEdge("node1", "node2", { weight: 1 });
 * ```
 */
export interface Graph {
  directed: boolean;
  compound: boolean;
  nodes: Map<string, GraphNode>;
  edges: Map<string, GraphEdge>;
  _parent?: Map<string, string>;
  _children?: Map<string, Map<string, boolean>>;
  _defaultNodeLabelFn?: (v: string) => NodeLabel | undefined;
  hasBorder?: boolean;
  root?: string;
  
  setDefaultNodeLabel(fn: (v: string) => NodeLabel | undefined): void;
  setNode(v: string, label?: NodeLabel): void;
  node(v: string): GraphNode | undefined;
  hasNode(v: string): boolean;
  removeNode(v: string): void;
  setParent(v: string, parent?: string): void;
  parent(v: string): string | null;
  children(v?: string): IterableIterator<string>;
  hasChildren(v?: string): boolean;
  predecessors(v: string): Map<string, number>;
  successors(v: string): Map<string, number>;
  neighbors(v: string): Set<string>;
  edge(v: string, w: string): GraphEdge | undefined;
  setEdge(v: string, w: string, label?: EdgeLabel, name?: string): void;
  removeEdge(edge: GraphEdge): void;
  _edgeKey(isDirected: boolean, v: string, w: string, name?: string): string;
  toString(): string;
}
