<script lang="ts">
  import { describeActivity, type MuxActivity } from "./program-activity";

  /**
   * A compact trailing activity indicator (LPT-041). It always reserves its
   * slot so tabs and headers keep their size. Program text is shown only as
   * plain text in the label and tooltip.
   */
  let {
    activity,
    appName,
    stale = false,
  }: {
    activity: MuxActivity;
    appName?: string;
    /** The provider is disconnected; the state may be out of date. */
    stale?: boolean;
  } = $props();

  let shown = $derived(activity.state !== "unknown" && activity.state !== "idle");
  let label = $derived.by(() => {
    const parts = [appName, describeActivity(activity)].filter(Boolean).join(": ");
    const detail = [activity.title, activity.message].filter(Boolean).join(" — ");
    const text = detail ? `${parts} — ${detail}` : parts;
    return stale ? `${text} (may be out of date)` : text;
  });
</script>

<span
  class={["mux-activity", `mux-activity--${activity.state}`, { "mux-activity--stale": stale }]}
  data-testid="mux-activity"
  data-state={activity.state}
  data-reason={activity.blockedReason}
  role={shown ? "img" : undefined}
  aria-label={shown ? label : undefined}
  aria-hidden={shown ? undefined : "true"}
  title={shown ? label : undefined}
>
  {#if shown}
    <span class="mux-activity-mark" aria-hidden="true"></span>
  {/if}
</span>

<style>
  .mux-activity {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: 0.75rem;
    height: 0.75rem;
  }

  .mux-activity-mark {
    display: block;
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 999px;
    background: currentColor;
  }

  .mux-activity--working .mux-activity-mark {
    width: 0.625rem;
    height: 0.625rem;
    border: 1.5px solid color-mix(in srgb, currentColor 25%, transparent);
    border-top-color: currentColor;
    background: transparent;
    animation: mux-activity-spin 0.9s linear infinite;
  }

  .mux-activity--blocked {
    color: var(--ui-workspace-warning, var(--warning, #f97316));
  }

  .mux-activity--blocked .mux-activity-mark {
    box-shadow: 0 0 0 2px color-mix(in srgb, currentColor 30%, transparent);
  }

  .mux-activity--done {
    color: var(--success, #16a34a);
  }

  .mux-activity--error {
    color: var(--destructive, #dc2626);
  }

  .mux-activity--stale {
    opacity: 0.45;
  }

  @keyframes mux-activity-spin {
    to {
      transform: rotate(360deg);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mux-activity--working .mux-activity-mark {
      animation: none;
      border-color: currentColor;
      border-right-color: transparent;
    }
  }
</style>
