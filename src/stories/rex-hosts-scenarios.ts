import { createFakeMuxHosts, type FakeMuxHostSpec, type FakeMuxHostsControl } from "../lib/mux/fake-mux-hosts";
import type { MuxLocation, TerminalMuxHosts } from "../lib/mux/mux-types";

export type RexHostsScenario =
  | "connected"
  | "forwarded"
  | "problems"
  | "not-configured"
  | "empty"
  | "no-hosts-capability";

export const REX_STORY_HOST_ID = "host:7f3a9c21d4e85b60";
const trusted = "SHA256:q2W0yXf1LxH9ntd3k5bE0m6sYb1Jt1o4m7Qe5w8cYkA";

const SPECS: Record<RexHostsScenario, FakeMuxHostSpec[]> = {
  connected: [
    { hostId: "build", label: "Build box", hostname: "build.example.com", username: "me",
      fingerprint: trusted, connected: true },
  ],
  forwarded: [],
  problems: [
    { hostId: "lab", label: "Lab", hostname: "10.0.0.12", port: 2222, username: "ops" },
    { hostId: "old", label: "Old server", hostname: "old.example.com", username: "me",
      fingerprint: trusted, problem: "host_key_changed" },
    { hostId: "ci", label: "CI runner", hostname: "ci.example.com", username: "ci",
      fingerprint: trusted, problem: "auth_failed" },
  ],
  "not-configured": [],
  empty: [],
  "no-hosts-capability": [],
};

/** Fake mux client options and hosts control for one LPT-036 scenario. */
export function rexHostsScenario(scenario: RexHostsScenario): {
  options: { location: MuxLocation; rexHostId: string; hosts?: TerminalMuxHosts };
  hostsControl: FakeMuxHostsControl;
  available: boolean;
} {
  const { hosts, control } = createFakeMuxHosts(SPECS[scenario]);
  return {
    options: {
      location: scenario === "forwarded" ? "forwarded" : "local",
      rexHostId: REX_STORY_HOST_ID,
      ...(scenario === "no-hosts-capability" ? {} : { hosts }),
    },
    hostsControl: control,
    available: scenario !== "not-configured",
  };
}
