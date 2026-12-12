import type { PluginSettingsDefinition } from "@lapis-notes/api";
import type {
  WorkspaceActionResult,
  WorkspaceObjectRowAction,
  WorkspaceSettingsSource,
} from "@lapismd/design-core/workspace/settings";

// Design Core also exports a component named WorkspaceSettingField, which
// svelte-check resolves first, so derive the field type from the section.
type SettingField = NonNullable<PluginSettingsDefinition["section"]["fields"]>[number];
import "./rex-hosts-settings.css";
import { hostProblemText, hostStatus, hostStatusLabel, ownRexStatus } from "./mux/mux-hosts";
import type { MuxHost, MuxHostTarget, TerminalMuxClient } from "./mux/mux-types";
import type { TerminalMuxPluginHost } from "./mux/mux-plugin-host";

export const REX_HOSTS_SECTION_ID = "terminal-rex-hosts";
export const REX_SERVER_FIELD_ID = "terminal.rex.server";
export const REX_SERVER_HOST_FIELD_ID = "terminal.rex.serverHostId";
export const REX_HOSTS_FIELD_ID = "terminal.rex.hosts";
export const REX_IMPORT_KEY_FIELD_ID = "terminal.rex.importKey";
const MAX_HOSTS = 16;

/** One row of the hosts table. `hostId` is empty until the host is saved. */
export type RexHostRow = {
  hostId: string;
  label: string;
  /** `user@host` with an optional `:port`. */
  address: string;
  publicKey: string;
  status: string;
};

const ADDRESS = /^([^@\s]+)@(\[[0-9a-fA-F:.]+\]|[^:@\s/]+)(?::(\d{1,5}))?$/;

/** Parses `user@host[:port]`; IPv6 hosts go in brackets. */
export function parseRexAddress(
  value: string,
): { username: string; hostname: string; port: number } | null {
  const match = ADDRESS.exec(value.trim());
  if (!match) return null;
  const port = match[3] ? Number(match[3]) : 22;
  if (port < 1 || port > 65_535) return null;
  return { username: match[1]!, hostname: match[2]!.replace(/^\[|\]$/g, ""), port };
}

export function formatRexAddress(host: Pick<MuxHost, "username" | "hostname" | "port">): string {
  const hostname = host.hostname.includes(":") ? `[${host.hostname}]` : host.hostname;
  return `${host.username}@${hostname}${host.port === 22 ? "" : `:${host.port}`}`;
}

type Confirm = (options: {
  title: string;
  description: string;
  confirmLabel: string;
}) => Promise<boolean>;

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function toRow(host: MuxHost): RexHostRow {
  return {
    hostId: host.hostId,
    label: host.label,
    address: formatRexAddress(host),
    publicKey: host.publicKey,
    status: hostStatusLabel(host),
  };
}

function target(row: RexHostRow): MuxHostTarget | null {
  const address = parseRexAddress(row.address);
  const label = row.label.trim();
  return address && label ? { label, ...address } : null;
}

function failure(error: unknown): WorkspaceActionResult {
  return {
    tone: "error",
    message: error instanceof Error && error.message ? error.message : "The request failed",
  };
}

/**
 * Settings values backed by the host's Rex hosts capability (LPT-036). The
 * controller never persists a definition-backed section, so nothing here,
 * including a pasted private key, reaches the settings file.
 */
export class RexHostsSettingsSource implements WorkspaceSettingsSource {
  readonly #client: () => TerminalMuxClient | null;
  readonly #confirm: Confirm;
  readonly #listeners = new Set<(fieldId?: string) => void>();
  #hosts = new Map<string, MuxHost>();
  #rows: RexHostRow[] = [];
  #importKey = "";
  #loading: Promise<void> | null = null;
  #loaded = false;
  #busy = new Set<string>();

  constructor(client: () => TerminalMuxClient | null, confirm: Confirm) {
    this.#client = client;
    this.#confirm = confirm;
  }

  get #api() {
    return this.#client()?.hosts ?? null;
  }

  get(fieldId: string): unknown {
    switch (fieldId) {
      case REX_SERVER_FIELD_ID:
        return ownRexStatus(this.#client()).text;
      case REX_SERVER_HOST_FIELD_ID: {
        const client = this.#client();
        return client?.available ? (client.rexHostId ?? "") : "";
      }
      case REX_HOSTS_FIELD_ID:
        if (!this.#loaded) void this.refresh();
        return this.#rows.map((row) => ({ ...row }));
      case REX_IMPORT_KEY_FIELD_ID:
        return this.#importKey;
      default:
        return undefined;
    }
  }

  async set(fieldId: string, value: unknown): Promise<void> {
    if (fieldId === REX_IMPORT_KEY_FIELD_ID) {
      this.#importKey = text(value);
    } else if (fieldId === REX_HOSTS_FIELD_ID && Array.isArray(value)) {
      // Edits stay local until the row's Save action sends them.
      this.#rows = value.slice(0, MAX_HOSTS).map((entry) => {
        const row = (entry ?? {}) as Record<string, unknown>;
        const hostId = text(row.hostId);
        const saved = this.#hosts.get(hostId);
        return {
          hostId,
          label: text(row.label),
          address: text(row.address),
          publicKey: saved?.publicKey ?? "",
          status: saved ? hostStatusLabel(saved) : "Not saved",
        };
      });
    } else {
      return;
    }
    this.#emit(fieldId);
  }

  subscribe(listener: (fieldId?: string) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  #emit(fieldId?: string): void {
    for (const listener of this.#listeners) listener(fieldId);
  }

  /** Reload hosts from the server, keeping unsaved rows. */
  refresh(): Promise<void> {
    const api = this.#api;
    if (!api) return Promise.resolve();
    this.#loading ??= api
      .list()
      .then((hosts) => {
        this.#loaded = true;
        this.#hosts = new Map(hosts.map((host) => [host.hostId, host]));
        const drafts = this.#rows.filter((row) => !row.hostId);
        this.#rows = [...hosts.map(toRow), ...drafts];
        this.#emit(REX_HOSTS_FIELD_ID);
      })
      .catch(() => {
        this.#loaded = true;
      })
      .finally(() => {
        this.#loading = null;
      });
    return this.#loading;
  }

  #replace(index: number, host: MuxHost): void {
    this.#hosts.set(host.hostId, host);
    this.#rows = this.#rows.map((row, at) => (at === index ? toRow(host) : row));
    this.#emit(REX_HOSTS_FIELD_ID);
  }

  isDraft(row: Record<string, unknown>): boolean {
    return !text(row.hostId);
  }

  isTrusted(row: Record<string, unknown>): boolean {
    return Boolean(this.#hosts.get(text(row.hostId))?.fingerprint);
  }

  /** A draft, or a saved host whose target differs from the server's. */
  isDirty(row: Record<string, unknown>): boolean {
    const id = text(row.hostId);
    const saved = this.#hosts.get(id);
    if (!saved) return !id;
    const before = toRow(saved);
    return text(row.label) !== before.label || text(row.address) !== before.address;
  }

  /** Asks before removing a saved host; drafts go without asking. */
  confirmRemove(row: Record<string, unknown>): Promise<boolean> {
    const saved = this.#hosts.get(text(row.hostId));
    if (!saved) return Promise.resolve(true);
    return this.#confirm({
      title: "Remove this host?",
      description: `${saved.label} and its key are deleted from the server. Sessions from it close.`,
      confirmLabel: "Remove",
    });
  }

  isBusy(row: Record<string, unknown>): boolean {
    return this.#busy.has(text(row.hostId));
  }

  async #run(
    index: number,
    work: (current: RexHostRow) => Promise<WorkspaceActionResult | void>,
  ): Promise<WorkspaceActionResult | void> {
    const current = this.#rows[index];
    const id = current?.hostId ?? "";
    if (!current || this.#busy.has(id)) return;
    this.#busy.add(id);
    try {
      return await work(current);
    } catch (error) {
      return failure(error);
    } finally {
      this.#busy.delete(id);
      this.#emit(REX_HOSTS_FIELD_ID);
    }
  }

  save(index: number): Promise<WorkspaceActionResult | void> {
    return this.#run(index, async (current) => {
      const api = this.#api;
      if (!api) return;
      const fields = target(current);
      if (!fields) {
        return { tone: "warning", message: "Give a name and an address like me@host or me@host:2222" };
      }
      if (!this.#hosts.has(current.hostId)) {
        const privateKey = this.#importKey.trim();
        // A pasted key is sent once and cleared, whatever the outcome.
        this.#importKey = "";
        this.#emit(REX_IMPORT_KEY_FIELD_ID);
        const host = await api.add({
          ...fields,
          key: privateKey ? { kind: "import", privateKey } : { kind: "generate" },
        });
        this.#replace(index, host);
        return {
          tone: "success",
          message: privateKey
            ? "Saved. Verify the host key to connect."
            : "Saved. Add the public key to authorized_keys on the host, then verify its host key.",
        };
      }
      this.#replace(index, await api.update(current.hostId, fields));
      return { tone: "success", message: "Saved" };
    });
  }

  verify(index: number): Promise<WorkspaceActionResult | void> {
    return this.#run(index, async (current) => {
      const api = this.#api;
      if (!api) return;
      const probe = await api.probe(current.hostId);
      if (!probe.fingerprint) {
        return { tone: "error", message: hostProblemText(probe.problem ?? "unreachable")! };
      }
      const trusted = await this.#confirm({
        title: "Trust this host key?",
        description: `${current.label} presented ${probe.fingerprint}. Check that it matches the host before you trust it.`,
        confirmLabel: "Trust and connect",
      });
      if (!trusted) return;
      await api.trust(current.hostId, probe.fingerprint);
      const host = await api.connect(current.hostId);
      this.#replace(index, host);
      return host.status.connected
        ? { tone: "success", message: "Connected" }
        : { tone: "error", message: hostStatus(host).text };
    });
  }

  connect(index: number): Promise<WorkspaceActionResult | void> {
    return this.#run(index, async (current) => {
      const api = this.#api;
      if (!api) return;
      const host = await api.connect(current.hostId);
      this.#replace(index, host);
      return host.status.connected
        ? { tone: "success", message: "Connected" }
        : { tone: "error", message: hostStatus(host).text };
    });
  }

  remove(index: number): Promise<WorkspaceActionResult | void> {
    return this.#run(index, async (current) => {
      const api = this.#api;
      if (api && this.#hosts.has(current.hostId)) await api.remove(current.hostId);
      this.#hosts.delete(current.hostId);
      this.#rows = this.#rows.filter((_, at) => at !== index);
    });
  }
}

/** The declarative "Rex hosts" section (LPT-036). */
export function createRexHostsSettingsDefinition(
  source: RexHostsSettingsSource,
  options: { sourcePluginId?: string; hosts: boolean },
): PluginSettingsDefinition {
  const rowActions: WorkspaceObjectRowAction[] = [
    {
      id: "save",
      label: "Save",
      icon: "save",
      variant: "default",
      hidden: (row) => !source.isDirty(row),
      busy: (row) => source.isBusy(row),
      run: (_row, index) => source.save(index),
    },
    {
      id: "verify",
      label: "Verify host key",
      icon: "shield-check",
      variant: "outline",
      hidden: (row) => source.isDraft(row) || source.isTrusted(row),
      busy: (row) => source.isBusy(row),
      run: (_row, index) => source.verify(index),
    },
    {
      id: "connect",
      label: "Connect",
      icon: "plug",
      variant: "outline",
      hidden: (row) => source.isDraft(row) || !source.isTrusted(row),
      busy: (row) => source.isBusy(row),
      run: (_row, index) => source.connect(index),
    },
    {
      id: "remove",
      label: "Remove",
      icon: "trash-2",
      variant: "destructive",
      busy: (row) => source.isBusy(row),
      confirm: (row) => source.confirmRemove(row),
      run: (_row, index) => source.remove(index),
    },
  ];
  const fields: SettingField[] = [
    {
      id: REX_SERVER_FIELD_ID,
      type: "output",
      presentation: "status",
      title: "Server Rex",
      description: "The server's own Rex. The server administrator sets it up.",
    },
    {
      id: REX_SERVER_HOST_FIELD_ID,
      type: "output",
      presentation: "copyable",
      title: "Server Rex host ID",
      description: "Identifies the server's Rex to other Rex clients.",
      copyLabel: "Copy server Rex host ID",
      emptyLabel: "Not connected",
    },
  ];
  if (options.hosts) {
    fields.push(
      {
        id: REX_HOSTS_FIELD_ID,
        type: "object-array",
        title: "SSH hosts",
        description:
          "Machines the server reaches over SSH, as user@host or user@host:port. Save a host to generate its key, add the public key to authorized_keys there, then verify the host key.",
        default: [],
        allowAdd: true,
        allowRemove: false,
        addLabel: "Add host",
        maximumItems: MAX_HOSTS,
        properties: [
          { id: "hostId", title: "ID", type: "string", presentation: "hidden", readOnly: true },
          { id: "label", title: "Name", type: "string", required: true },
          { id: "address", title: "Address", type: "string", required: true },
          {
            id: "publicKey",
            title: "Public key",
            type: "string",
            presentation: "copyable",
            readOnly: true,
          },
          { id: "status", title: "Status", type: "string", presentation: "status", readOnly: true },
        ],
        rowActions,
      },
      {
        id: REX_IMPORT_KEY_FIELD_ID,
        type: "string",
        presentation: "textarea",
        title: "Existing private key",
        description:
          "Optional. Paste an unencrypted private key before saving a new host to use it instead of a generated one. It is sent once, stored encrypted on the server, and cleared here.",
        default: "",
        placeholder: "-----BEGIN OPENSSH PRIVATE KEY-----",
      },
    );
  }
  return {
    section: {
      id: REX_HOSTS_SECTION_ID,
      title: "Rex hosts",
      description: "Where the Terminal mirrors Rex sessions from.",
      icon: "server",
      order: 46,
      navigationGroupId: "core-plugins",
      ...(options.sourcePluginId ? { sourcePluginId: options.sourcePluginId } : {}),
      fields,
    },
    source,
  };
}

/** Registers the section when the host passes a mux client (LPT-036). */
export function registerRexHostsSettings(
  plugin: Pick<TerminalMuxPluginHost, "id" | "sessions" | "registerSettingsSection">,
): void {
  const client = plugin.sessions.mux;
  if (!client) return;
  const source = new RexHostsSettingsSource(
    () => plugin.sessions.mux ?? null,
    async (options) => {
      const { promptConfirm } = await import("@lapis-notes/api");
      return promptConfirm(globalThis.document, {
        ...options,
        confirmVariant: options.confirmLabel === "Remove" ? "destructive" : "default",
      });
    },
  );
  const definition = createRexHostsSettingsDefinition(source, {
    sourcePluginId: plugin.id,
    hosts: Boolean(client.hosts),
  });
  try {
    plugin.registerSettingsSection(definition);
  } catch (error) {
    // Hosts without a workspace settings surface show no section.
    if (!(error instanceof Error) || error.message !== "Workspace host binding is not initialized") {
      throw error;
    }
  }
}
