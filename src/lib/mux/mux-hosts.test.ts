import { describe, expect, it } from "vitest";
import { createFakeMuxTerminalClient } from "./fake-mux-client";
import { createFakeMuxHosts } from "./fake-mux-hosts";
import {
  hostProblemText,
  hostStatus,
  hostStatusLabel,
  MUX_HOST_PROBLEM_TEXT,
  muxSessionChoices,
  muxTargets,
  ownRexStatus,
  shortRexHostId,
} from "./mux-hosts";
import type { MuxHost, TerminalMuxClient } from "./mux-types";
import { parseTerminalMuxViewState } from "./mux-view-type";
import type { MuxWorkspace } from "./mux-workspace";

const host = (overrides: Partial<MuxHost> = {}): MuxHost => ({
  hostId: "h",
  label: "Box",
  hostname: "box",
  port: 22,
  username: "me",
  remoteSocket: null,
  publicKey: "ssh-ed25519 AAAA lapis-server",
  fingerprint: "SHA256:x",
  status: { connected: false, problem: null, rexHostId: null },
  ...overrides,
});

describe("Rex host status (LPT-036)", () => {
  it("describes the server's own Rex", () => {
    const fake = createFakeMuxTerminalClient({ location: "forwarded", rexHostId: "host:7f3a9c21d4e8" });
    expect(ownRexStatus(fake.mux).text).toBe("Through an SSH forward · host 7f3a9c21");
    fake.control.setAvailable(false, "off");
    expect(ownRexStatus(fake.mux).text).toBe("Not configured. The server administrator sets it up.");
    expect(ownRexStatus(null).tone).toBe("muted");
    expect(shortRexHostId("host:abcdef0123")).toBe("abcdef01");
  });

  it("maps every problem code to fixed text and a short label", () => {
    for (const code of Object.keys(MUX_HOST_PROBLEM_TEXT) as Array<keyof typeof MUX_HOST_PROBLEM_TEXT>) {
      const problem = host({ status: { connected: false, problem: code, rexHostId: null } });
      expect(hostStatus(problem)).toEqual({ tone: "error", text: MUX_HOST_PROBLEM_TEXT[code] });
      expect(hostStatusLabel(problem).length).toBeLessThan(20);
    }
    expect(hostProblemText(null)).toBeNull();
    expect(hostStatusLabel(host({ fingerprint: null }))).toBe("Verify host key");
    expect(hostStatusLabel(host())).toBe("Not connected");
    expect(
      hostStatus(host({ status: { connected: true, problem: null, rexHostId: "host:0123456789" } })).text,
    ).toBe("Connected · host 01234567");
  });
});

describe("Rex targets (LPT-037)", () => {
  function plugin(client: TerminalMuxClient) {
    const workspaces = new Map<string, MuxWorkspace>();
    const workspace = (mux: TerminalMuxClient | null) => ({ mux }) as unknown as MuxWorkspace;
    return {
      mux: workspace(client),
      muxFor(hostId?: string | null) {
        if (!hostId) return this.mux;
        let found = workspaces.get(hostId);
        if (!found) workspaces.set(hostId, (found = workspace(client.hosts!.client(hostId))));
        return found;
      },
    };
  }

  it("lists the server's Rex and trusted hosts, labelled by host", async () => {
    const { hosts, control } = createFakeMuxHosts([
      { hostId: "box", label: "Build box", hostname: "box", username: "me", fingerprint: "SHA256:b", connected: true },
      { hostId: "new", label: "Untrusted", hostname: "new", username: "me" },
    ]);
    hosts.client("box");
    control.fake("box")!.control.seedSession({ sessionId: "r", label: "remote", windows: [{ label: "w", layout: "a" }] });
    const fake = createFakeMuxTerminalClient({ hosts });
    fake.control.seedSession({ sessionId: "l", label: "local", windows: [{ label: "w", layout: "a" }] });

    const targets = await muxTargets(plugin(fake.mux) as never);
    expect(targets.map((target) => [target.hostId, target.label])).toEqual([
      [null, "Server Rex"],
      ["box", "Build box"],
    ]);
    const choices = await muxSessionChoices(targets);
    expect(choices.map((choice) => [choice.target.label, choice.session.label])).toEqual([
      ["Server Rex", "local"],
      ["Build box", "remote"],
    ]);
  });

  it("skips the server's Rex when it is unavailable", async () => {
    const { hosts } = createFakeMuxHosts([
      { hostId: "box", label: "Box", hostname: "box", username: "me", fingerprint: "SHA256:b" },
    ]);
    const fake = createFakeMuxTerminalClient({ hosts });
    fake.control.setAvailable(false, "off");
    expect((await muxTargets(plugin(fake.mux) as never)).map((target) => target.hostId)).toEqual(["box"]);
  });

  it("keeps hostId in view state and rejects an empty one", () => {
    expect(parseTerminalMuxViewState({ provider: "rex", sessionId: "s", windowId: "w", hostId: "box" })).toEqual({
      provider: "rex", sessionId: "s", windowId: "w", hostId: "box",
    });
    expect(parseTerminalMuxViewState({ provider: "rex", sessionId: "s", windowId: "w", hostId: "" })).toBeNull();
  });
});
