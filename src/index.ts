export { layout } from './layout.js';
export { DagreGraph } from './graph.js';
export { uniqueId, resetUniqueId } from './utils.js';

// Re-export types
export type {
  Node,
  Edge,
  LayoutConfig,
  LayoutState,
  Graph,
  NodeLabel,
  EdgeLabel,
  GraphNode,
  GraphEdge,
  GraphData,
  LayoutResult,
  DagreModule,
  RankDirection,
  LabelPosition,
  Ranker,
  Alignment
} from './types.js';

// Re-export constants
export {
  RANK_DIRECTIONS,
  LABEL_POSITIONS,
  RANKERS,
  ALIGNMENTS
} from './types.js';
