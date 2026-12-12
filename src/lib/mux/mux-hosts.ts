import type { TerminalMuxPluginHost } from "./mux-plugin-host";
import type {
  MuxHost,
  MuxHostProblem,
  MuxSessionSummary,
  TerminalMuxClient,
} from "./mux-types";
import type { MuxWorkspace } from "./mux-workspace";

/** Fixed text for each host problem; never a path or remote output (LPT-036). */
export const MUX_HOST_PROBLEM_TEXT: Record<MuxHostProblem, string> = {
  credentials_locked: "Credential storage is locked on the server",
  host_key_unknown: "Trust the host key to connect",
  host_key_changed: "The host key changed. Check the host, then trust it again",
  auth_failed: "The host refused the key. Add the public key to authorized_keys",
  unreachable: "The host is unreachable",
  rex_unavailable: "Rex is not running on the host",
};

export function hostProblemText(problem: MuxHostProblem | null | undefined): string | null {
  return problem ? (MUX_HOST_PROBLEM_TEXT[problem] ?? "The host is unavailable") : null;
}

/** The first characters of a Rex host ID, without its `host:` prefix. */
export function shortRexHostId(id: string | null | undefined): string | null {
  if (!id) return null;
  return id.replace(/^host:/, "").slice(0, 8);
}

export type MuxStatusLine = { tone: "ok" | "muted" | "error"; text: string };

/** The host's own Rex, read-only (LPT-036). */
export function ownRexStatus(client: TerminalMuxClient | null): MuxStatusLine {
  if (!client || !client.available) {
    return { tone: "muted", text: "Not configured. The server administrator sets it up." };
  }
  // The host ID has its own copyable setting, so it is not repeated here.
  return {
    tone: "ok",
    text: client.location === "forwarded" ? "Through an SSH forward" : "On this machine",
  };
}

export function hostStatus(host: MuxHost): MuxStatusLine {
  const problem = hostProblemText(host.status.problem);
  if (problem) return { tone: "error", text: problem };
  if (host.status.connected) {
    const id = shortRexHostId(host.status.rexHostId);
    return { tone: "ok", text: id ? `Connected · host ${id}` : "Connected" };
  }
  return { tone: "muted", text: "Not connected" };
}

/** Short problem labels for a table cell; `hostStatus` has the full text. */
export const MUX_HOST_PROBLEM_LABEL: Record<MuxHostProblem, string> = {
  credentials_locked: "Locked",
  host_key_unknown: "Verify host key",
  host_key_changed: "Host key changed",
  auth_failed: "Key refused",
  unreachable: "Unreachable",
  rex_unavailable: "Rex not running",
};

/** A one- or two-word status for a host row (LPT-036). */
export function hostStatusLabel(host: MuxHost): string {
  if (host.status.problem) return MUX_HOST_PROBLEM_LABEL[host.status.problem];
  if (host.status.connected) return "Connected";
  return host.fingerprint ? "Not connected" : "Verify host key";
}

export function hostAddress(host: Pick<MuxHost, "username" | "hostname" | "port">): string {
  return `${host.username}@${host.hostname}${host.port && host.port !== 22 ? `:${host.port}` : ""}`;
}

/** A Rex a session can be attached from or created on. */
export type MuxTarget = {
  hostId: string | null;
  label: string;
  workspace: MuxWorkspace;
};

/** The host's own Rex when usable, then every trusted added host (LPT-037). */
export async function muxTargets(
  plugin: Pick<TerminalMuxPluginHost, "mux" | "muxFor">,
): Promise<MuxTarget[]> {
  const targets: MuxTarget[] = [];
  const own = plugin.mux.mux;
  if (own?.available) targets.push({ hostId: null, label: "Server Rex", workspace: plugin.mux });
  const hosts = own?.hosts ? await own.hosts.list().catch(() => [] as MuxHost[]) : [];
  for (const host of hosts) {
    if (!host.fingerprint) continue;
    targets.push({ hostId: host.hostId, label: host.label, workspace: plugin.muxFor(host.hostId) });
  }
  return targets;
}

export type MuxSessionChoice = {
  target: MuxTarget;
  session: MuxSessionSummary;
};

/** Sessions on every target that answers, labelled by target when several. */
export async function muxSessionChoices(targets: MuxTarget[]): Promise<MuxSessionChoice[]> {
  const lists = await Promise.all(
    targets.map(async (target) => {
      const client = target.workspace.mux;
      if (!client) return [];
      const sessions = await client.listSessions().catch(() => [] as MuxSessionSummary[]);
      return sessions.map((session) => ({ target, session }));
    }),
  );
  return lists.flat();
}
