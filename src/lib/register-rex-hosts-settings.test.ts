import { describe, expect, it, vi } from "vitest";
import { createFakeMuxTerminalClient } from "./mux/fake-mux-client";
import { createFakeMuxHosts, type FakeMuxHostSpec } from "./mux/fake-mux-hosts";
import {
  createRexHostsSettingsDefinition,
  formatRexAddress,
  parseRexAddress,
  REX_HOSTS_FIELD_ID,
  REX_IMPORT_KEY_FIELD_ID,
  REX_SERVER_FIELD_ID,
  REX_SERVER_HOST_FIELD_ID,
  RexHostsSettingsSource,
  type RexHostRow,
} from "./register-rex-hosts-settings";

const trusted = "SHA256:trusted";

function setup(specs: FakeMuxHostSpec[] = [], confirm = vi.fn(async () => true)) {
  const { hosts, control } = createFakeMuxHosts(specs);
  const fake = createFakeMuxTerminalClient({ location: "local", rexHostId: "host:7f3a9c21d4", hosts });
  const source = new RexHostsSettingsSource(() => fake.mux, confirm);
  return { source, control, fake, confirm };
}

async function rows(source: RexHostsSettingsSource): Promise<RexHostRow[]> {
  source.get(REX_HOSTS_FIELD_ID);
  await source.refresh();
  return source.get(REX_HOSTS_FIELD_ID) as RexHostRow[];
}

describe("Rex host addresses (LPT-036)", () => {
  it("parses user@host with an optional port and bracketed IPv6", () => {
    expect(parseRexAddress("me@build.example.com")).toEqual({
      username: "me", hostname: "build.example.com", port: 22,
    });
    expect(parseRexAddress(" ops@10.0.0.12:2222 ")).toEqual({
      username: "ops", hostname: "10.0.0.12", port: 2222,
    });
    expect(parseRexAddress("me@[fe80::1]:2200")).toEqual({
      username: "me", hostname: "fe80::1", port: 2200,
    });
    for (const bad of ["build.example.com", "me@", "me@host:0", "me@host:70000", "me@-o x", "me@a/b"]) {
      expect(parseRexAddress(bad)).toBeNull();
    }
  });

  it("formats the default port away and brackets IPv6", () => {
    expect(formatRexAddress({ username: "me", hostname: "h", port: 22 })).toBe("me@h");
    expect(formatRexAddress({ username: "me", hostname: "fe80::1", port: 2200 })).toBe("me@[fe80::1]:2200");
  });
});

describe("RexHostsSettingsSource (LPT-036)", () => {
  it("describes the server's own Rex and lists hosts with short statuses", async () => {
    const { source } = setup([
      { hostId: "lab", label: "Lab", hostname: "10.0.0.12", port: 2222, username: "ops" },
      { hostId: "ci", label: "CI", hostname: "ci", username: "ci", fingerprint: trusted, problem: "auth_failed" },
      { hostId: "box", label: "Box", hostname: "box", username: "me", fingerprint: trusted, connected: true },
    ]);
    expect(source.get(REX_SERVER_FIELD_ID)).toBe("On this machine");
    expect(source.get(REX_SERVER_HOST_FIELD_ID)).toBe("host:7f3a9c21d4");
    expect((await rows(source)).map(({ address, status }) => [address, status])).toEqual([
      ["ops@10.0.0.12:2222", "Verify host key"],
      ["ci@ci", "Key refused"],
      ["me@box", "Connected"],
    ]);
  });

  it("saves a draft with a generated key, then verifies and connects", async () => {
    const { source, control, confirm } = setup();
    await rows(source);
    await source.set(REX_HOSTS_FIELD_ID, [{ hostId: "", label: "Build", address: "me@build:2222" }]);
    const draft = (source.get(REX_HOSTS_FIELD_ID) as RexHostRow[])[0]!;
    expect(source.isDraft(draft)).toBe(true);
    expect(source.isDirty(draft)).toBe(true);

    expect(await source.save(0)).toMatchObject({ tone: "success" });
    const saved = (source.get(REX_HOSTS_FIELD_ID) as RexHostRow[])[0]!;
    expect(saved).toMatchObject({ hostId: "host-1", status: "Verify host key" });
    expect(saved.publicKey).toMatch(/^ssh-ed25519 /);
    expect(control.calls[1]).toEqual({
      method: "add",
      request: { label: "Build", username: "me", hostname: "build", port: 2222, key: { kind: "generate" } },
    });

    control.authorize("host-1");
    expect(await source.verify(0)).toEqual({ tone: "success", message: "Connected" });
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ confirmLabel: "Trust and connect" }));
    expect(source.isTrusted((source.get(REX_HOSTS_FIELD_ID) as RexHostRow[])[0]!)).toBe(true);
  });

  it("does not trust a host key the owner declines", async () => {
    const { source, control } = setup(
      [{ hostId: "lab", label: "Lab", hostname: "lab", username: "ops" }],
      vi.fn(async () => false),
    );
    await rows(source);
    expect(await source.verify(0)).toBeUndefined();
    expect(control.calls.map((call) => call.method)).toEqual(["list", "probe"]);
  });

  it("sends a pasted key once and clears it, even when the server refuses it", async () => {
    const { source, control } = setup();
    await rows(source);
    await source.set(REX_IMPORT_KEY_FIELD_ID, "not a key");
    await source.set(REX_HOSTS_FIELD_ID, [{ label: "Lab", address: "ops@lab" }]);
    expect(await source.save(0)).toMatchObject({ tone: "error" });
    expect(source.get(REX_IMPORT_KEY_FIELD_ID)).toBe("");
    expect(control.calls.at(-1)).toMatchObject({ method: "add", request: { key: { kind: "import" } } });
    expect(JSON.stringify(control.calls)).not.toContain("not a key");
  });

  it("refuses a draft without a name or a valid address", async () => {
    const { source, control } = setup();
    await rows(source);
    await source.set(REX_HOSTS_FIELD_ID, [{ label: "", address: "build" }]);
    expect(await source.save(0)).toMatchObject({ tone: "warning" });
    expect(control.calls.map((call) => call.method)).toEqual(["list"]);
  });

  it("updates a saved host and asks before removing it", async () => {
    const confirm = vi.fn(async () => true);
    const { source, control } = setup(
      [{ hostId: "box", label: "Box", hostname: "box", username: "me", fingerprint: trusted }],
      confirm,
    );
    const [row] = await rows(source);
    expect(source.isDirty(row!)).toBe(false);
    await source.set(REX_HOSTS_FIELD_ID, [{ ...row, address: "me@box:2200" }]);
    expect(source.isDirty((source.get(REX_HOSTS_FIELD_ID) as RexHostRow[])[0]!)).toBe(true);
    await source.save(0);
    expect(control.calls.at(-1)).toEqual({
      method: "update",
      request: { hostId: "box", patch: { label: "Box", username: "me", hostname: "box", port: 2200 } },
    });

    expect(await source.confirmRemove(row!)).toBe(true);
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ title: "Remove this host?" }));
    await source.remove(0);
    expect(source.get(REX_HOSTS_FIELD_ID)).toEqual([]);
    expect(control.calls.at(-1)).toEqual({ method: "remove", request: { hostId: "box" } });
  });
});

describe("createRexHostsSettingsDefinition (LPT-036)", () => {
  it("shows only the server's Rex when the client has no hosts capability", () => {
    const { source } = setup();
    const ids = (hosts: boolean) =>
      createRexHostsSettingsDefinition(source, { hosts }).section.fields!.map((field) => field.id);
    expect(ids(false)).toEqual([REX_SERVER_FIELD_ID, REX_SERVER_HOST_FIELD_ID]);
    expect(ids(true)).toEqual([REX_SERVER_FIELD_ID, REX_SERVER_HOST_FIELD_ID, REX_HOSTS_FIELD_ID, REX_IMPORT_KEY_FIELD_ID]);
  });
});
