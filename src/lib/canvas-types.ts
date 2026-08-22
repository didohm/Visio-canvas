import type { Database } from "@/integrations/supabase/types";

export type BoardRow = Database["public"]["Tables"]["boards"]["Row"];
export type BoardItemRow = Database["public"]["Tables"]["board_items"]["Row"];

export type Board = BoardRow;
export type BoardItem = BoardItemRow & {
  metadata: BoardItemMetadata | null;
};

export type ShapeKind = "rect" | "circle" | "line" | "arrow";

export type BoardItemMetadata = {
  text?: string;
  fontSize?: number;
  // shape styling
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  opacity?: number;
  cornerRadius?: number;
  // for line/arrow points relative to x,y
  points?: number[];
  // cached extracted palette
  palette?: string[];
  [key: string]: unknown;
};

export const SHAPE_DEFAULTS: Record<ShapeKind, { width: number; height: number; fill: string; stroke: string; strokeWidth: number }> = {
  rect: { width: 160, height: 110, fill: "#E8E6F7", stroke: "#5B5BD6", strokeWidth: 2 },
  circle: { width: 120, height: 120, fill: "#FDE68A", stroke: "#D97706", strokeWidth: 2 },
  line: { width: 160, height: 0, fill: "transparent", stroke: "#111827", strokeWidth: 3 },
  arrow: { width: 160, height: 0, fill: "transparent", stroke: "#111827", strokeWidth: 3 },
};

export type CanvasItemUpdate = Partial<Omit<BoardItemRow, "id">> & { id: string };
