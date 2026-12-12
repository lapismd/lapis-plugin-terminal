/**
 * Snake_case multiplexer wire protocol (LPT-044). It matches the Lapis Server
 * Rex protocol bindings, so a transport can pass its values through unchanged.
 */
import type {
  MuxClaimMode,
  MuxDirection,
  MuxLocation,
  MuxRect,
  MuxSplitSide,
} from "./mux-types";

export type MuxCommand =
  | { kind: "status" }
  | { kind: "list_sessions" }
  | {
      kind: "create_session";
      label: string | null;
      cwd: string | null;
      cols: number | null;
      rows: number | null;
    }
  | { kind: "attach"; session_id: string }
  | { kind: "detach"; session_id: string }
  | { kind: "view"; session_id: string }
  | { kind: "new_window"; session_id: string; label: string | null }
  | { kind: "move_window"; session_id: string; window_id: string; to_session_id: string; before_window_id: string | null }
  | { kind: "close_window"; session_id: string; window_id: string }
  | { kind: "rename_session"; session_id: string; label: string }
  | { kind: "rename_window"; session_id: string; window_id: string; label: string }
  | {
      kind: "split";
      session_id: string;
      anchor_pane_id: string;
      direction: MuxDirection;
      side: MuxSplitSide;
      ratio: number | null;
    }
  | { kind: "close_pane"; session_id: string; pane_id: string }
  | {
      kind: "resize_split";
      session_id: string;
      direction: MuxDirection;
      before_pane_id: string;
      after_pane_id: string;
      ratio: number;
    }
  | { kind: "focus_pane"; session_id: string; pane_id: string }
  | { kind: "zoom_pane"; session_id: string; pane_id: string; zoomed: boolean }
  | { kind: "claim_pane"; session_id: string; pane_id: string; mode: MuxClaimMode }
  | {
      kind: "float_pane";
      session_id: string;
      pane_id: string;
      floating: boolean;
      bounds: MuxRect | null;
    }
  | { kind: "move_layer"; session_id: string; layer_id: string; bounds: MuxRect }
  | {
      kind: "move_pane";
      session_id: string;
      pane_id: string;
      target_pane_id: string;
      direction: MuxDirection;
      side: MuxSplitSide;
    }
  | { kind: "minimize_layer"; session_id: string; layer_id: string; minimized: boolean }
  | { kind: "write"; stream_id: string; data: string }
  | { kind: "resize"; stream_id: string; cols: number; rows: number };

export type MuxValue =
  | {
      kind: "status";
      available: boolean;
      window_moves?: boolean;
      /** Where the provider runs, when it is enabled. */
      location?: MuxLocation;
      /** The provider's host ID, once it has connected. */
      host_id?: string;
    }
  | { kind: "sessions"; sessions: unknown[] }
  | { kind: "session"; session: unknown }
  | { kind: "view"; view: unknown; window_moves?: boolean }
  | { kind: "window"; window_id: string }
  | { kind: "pane"; pane_id: string }
  | { kind: "done" };

export type MuxEvent = {
  session_id: string;
  revision: number;
  closed: boolean;
  /** The pane whose program changed, without a layout change. */
  pane_id?: string;
  /** That pane's whole new program, or `null` when the provider forgot it. */
  program?: unknown;
};

export type MuxEvents = {
  cursor: number;
  events: MuxEvent[];
  truncated: boolean;
  available: boolean;
};

/** One bounded read of a pane stream that resumes at a cursor. */
export type MuxTerminalOutput = {
  cursor: number;
  bytes: number[];
  truncated: boolean;
  running: boolean;
  exit_code: number | null;
};

export type MuxStreamOutput = {
  stream_id: string;
  /** `null` when the stream is gone. */
  output: MuxTerminalOutput | null;
};

export type MuxOutputs = { outputs: MuxStreamOutput[] };
