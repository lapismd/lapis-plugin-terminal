import { createFakeMuxTerminalClient, type FakeMuxTerminalClient } from "./fake-mux-client";
import type {
  MuxHost,
  MuxHostProblem,
  MuxHostTarget,
  TerminalMuxClient,
  TerminalMuxHosts,
} from "./mux-types";

export type FakeMuxHostSpec = Partial<Omit<MuxHost, "status">> &
  Pick<MuxHost, "label" | "hostname" | "username"> & {
    /** The host already holds the generated key in `authorized_keys`. */
    authorized?: boolean;
    connected?: boolean;
    problem?: MuxHostProblem | null;
  };

export type FakeMuxHostsControl = {
  readonly calls: Array<{ method: string; request: unknown }>;
  /** The fingerprint a host presents to `probe`; null makes it unreachable. */
  present(hostId: string, fingerprint: string | null): void;
  /** Accept the host's key, as adding it to `authorized_keys` would. */
  authorize(hostId: string): void;
  /** The fake mux client behind an added host, once `client()` made it. */
  fake(hostId: string): FakeMuxTerminalClient | null;
  /** The next call of `method` rejects with `message`. */
  failNext(method: keyof TerminalMuxHosts, message?: string): void;
};

type Entry = {
  host: MuxHost;
  authorized: boolean;
  presented: string | null;
  probed: string | null;
};

const GENERATED = "AAAAC3NzaC1lZDI1NTE5AAAAIFakeLapisRexHostPublicKeyForStories";

/** In-memory `TerminalMuxHosts` for tests and Storybook (LPT-036). */
export function createFakeMuxHosts(specs: FakeMuxHostSpec[] = []): {
  hosts: TerminalMuxHosts;
  control: FakeMuxHostsControl;
} {
  const entries = new Map<string, Entry>();
  const fakes = new Map<string, FakeMuxTerminalClient>();
  const calls: Array<{ method: string; request: unknown }> = [];
  const failures = new Map<string, string>();
  let next = 1;

  const record = (method: string, request: unknown) => {
    calls.push({ method, request });
    const failure = failures.get(method);
    if (failure !== undefined) {
      failures.delete(method);
      throw new Error(failure);
    }
  };
  const copy = (host: MuxHost): MuxHost => structuredClone(host);
  const entry = (hostId: string): Entry => {
    const found = entries.get(hostId);
    if (!found) throw new Error("Rex host not found");
    return found;
  };
  const insert = (spec: FakeMuxHostSpec): Entry => {
    const hostId = spec.hostId ?? `host-${next++}`;
    const fingerprint = spec.fingerprint ?? null;
    const item: Entry = {
      host: {
        hostId,
        label: spec.label,
        hostname: spec.hostname,
        port: spec.port ?? 22,
        username: spec.username,
        remoteSocket: spec.remoteSocket ?? null,
        publicKey: spec.publicKey ?? `ssh-ed25519 ${GENERATED} lapis-server`,
        fingerprint,
        status: {
          connected: spec.connected ?? false,
          problem: fingerprint ? (spec.problem ?? null) : "host_key_unknown",
          rexHostId: spec.connected ? `host:${hostId}-rex-0001` : null,
        },
      },
      authorized: spec.authorized ?? true,
      presented: fingerprint ?? `SHA256:fake/${hostId}/presented+key`,
      probed: null,
    };
    entries.set(hostId, item);
    return item;
  };
  for (const spec of specs) insert(spec);

  const hosts: TerminalMuxHosts = {
    async list() {
      record("list", {});
      return [...entries.values()].map((item) => copy(item.host));
    },
    async add(request) {
      record("add", { ...request, key: { kind: request.key.kind } });
      if (request.key.kind === "import" && !request.key.privateKey.startsWith("-----BEGIN")) {
        throw new Error("Give an unencrypted OpenSSH or PEM private key");
      }
      const target: MuxHostTarget = request;
      const item = insert({
        ...target,
        ...(request.key.kind === "import"
          ? { publicKey: "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIImportedKey imported" }
          : {}),
        authorized: request.key.kind === "import",
      });
      return copy(item.host);
    },
    async update(hostId, patch) {
      record("update", { hostId, patch });
      const item = entry(hostId);
      const moved =
        (patch.hostname !== undefined && patch.hostname !== item.host.hostname) ||
        (patch.port !== undefined && patch.port !== item.host.port);
      Object.assign(item.host, patch);
      if (moved) {
        item.host.fingerprint = null;
        item.host.status = { connected: false, problem: "host_key_unknown", rexHostId: null };
      }
      return copy(item.host);
    },
    async probe(hostId) {
      record("probe", { hostId });
      const item = entry(hostId);
      item.probed = item.presented;
      return item.presented
        ? { fingerprint: item.presented, problem: null }
        : { fingerprint: null, problem: "unreachable" };
    },
    async trust(hostId, fingerprint) {
      record("trust", { hostId, fingerprint });
      const item = entry(hostId);
      if (item.probed !== fingerprint) {
        throw new Error("Probe the host and trust the key it presents");
      }
      item.host.fingerprint = fingerprint;
      item.host.status = { connected: false, problem: null, rexHostId: null };
      return copy(item.host);
    },
    async connect(hostId) {
      record("connect", { hostId });
      const item = entry(hostId);
      const problem: MuxHostProblem | null = !item.host.fingerprint
        ? "host_key_unknown"
        : item.presented !== item.host.fingerprint
          ? "host_key_changed"
          : item.authorized
            ? null
            : "auth_failed";
      item.host.status = problem
        ? { connected: false, problem, rexHostId: null }
        : { connected: true, problem: null, rexHostId: `host:${hostId}-rex-0001` };
      return copy(item.host);
    },
    async remove(hostId) {
      record("remove", { hostId });
      entry(hostId);
      entries.delete(hostId);
    },
    client(hostId): TerminalMuxClient {
      let fake = fakes.get(hostId);
      if (!fake) {
        fake = createFakeMuxTerminalClient({ greet: false, location: "forwarded" });
        fakes.set(hostId, fake);
      }
      const mux = fake.mux;
      if (!entries.has(hostId)) fake.control.setAvailable(false, "Rex host not found");
      return mux;
    },
  };

  const control: FakeMuxHostsControl = {
    calls,
    present(hostId, fingerprint) {
      entry(hostId).presented = fingerprint;
    },
    authorize(hostId) {
      entry(hostId).authorized = true;
    },
    fake(hostId) {
      return fakes.get(hostId) ?? null;
    },
    failNext(method, message = "Host command failed") {
      failures.set(method, message);
    },
  };
  return { hosts, control };
}
