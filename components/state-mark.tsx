import { stateLabel, stateTone } from "@/lib/format";

export function StateMark({ state }: { state: string }) {
  return (
    <span className={`state-${stateTone(state)} inline-flex items-center gap-1.5 rounded-xl px-2 py-1`}>
      <StateIcon state={state} />
      {stateLabel(state)}
    </span>
  );
}

function StateIcon({ state }: { state: string }) {
  return (
    <svg viewBox="0 0 16 16" className="size-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
      {state === "Running" ? <path d="M5 3.5v9l8-4.5-8-4.5Z" fill="currentColor" stroke="none" /> : null}
      {state === "Active" || state === "Ready" ? <path d="M3.5 8.2 6.4 11l6.1-6.2" /> : null}
      {state === "Stopped" ? <rect x="4" y="4" width="8" height="8" rx="1" fill="currentColor" stroke="none" /> : null}
      {state === "Paused" ? <path d="M5.5 3.5v9M10.5 3.5v9" /> : null}
      {state === "Created" ? <circle cx="8" cy="8" r="4.5" /> : null}
      {state === "Starting" || state === "Rebooting" ? <path d="M11.5 5.2A4.2 4.2 0 1 0 12.2 9M12.2 3.8v2.2H10" /> : null}
      {state === "Stopping" ? <path d="M8 3.2v4.2M11.5 6.2A4.2 4.2 0 1 1 4.5 6.2" /> : null}
      {state === "Migrating" || state === "VolumeMigrating" ? <path d="M3 8h9M9 5l3 3-3 3" /> : null}
      {state === "Destroyed" || state === "Expunging" ? <path d="M4.5 4.5 11.5 11.5M11.5 4.5 4.5 11.5" /> : null}
      {state !== "Running" &&
      state !== "Active" &&
      state !== "Ready" &&
      state !== "Stopped" &&
      state !== "Paused" &&
      state !== "Created" &&
      state !== "Starting" &&
      state !== "Rebooting" &&
      state !== "Stopping" &&
      state !== "Migrating" &&
      state !== "VolumeMigrating" &&
      state !== "Destroyed" &&
      state !== "Expunging" ? (
        <path d="M8 4.2v4.2M8 11.2h.01" />
      ) : null}
    </svg>
  );
}
