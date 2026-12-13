type ServiceIconName = "vm" | "vm-disk" | "database" | "ceph" | "namespace";

export function ServiceIcon({ name }: { name: ServiceIconName }) {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
      {name === "vm" ? (
        <>
          <rect x="3" y="4" width="18" height="12" rx="1.5" />
          <path d="M8 20h8M12 16v4" />
        </>
      ) : null}
      {name === "vm-disk" ? (
        <>
          <rect x="3" y="5" width="12" height="9" rx="1.5" />
          <circle cx="17" cy="16" r="4" />
          <path d="M17 14.5v3" />
        </>
      ) : null}
      {name === "database" ? (
        <>
          <ellipse cx="12" cy="6" rx="7" ry="2.5" />
          <path d="M5 6v6c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6" />
          <path d="M5 12v6c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-6" />
        </>
      ) : null}
      {name === "ceph" ? (
        <>
          <path d="M12 3 4 7.5 12 12l8-4.5L12 3Z" />
          <path d="M4 12 12 16.5 20 12" />
          <path d="M4 16.5 12 21l8-4.5" />
        </>
      ) : null}
      {name === "namespace" ? (
        <>
          <rect x="3" y="3" width="7.5" height="7.5" rx="1.2" />
          <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.2" />
          <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.2" />
          <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.2" />
        </>
      ) : null}
    </svg>
  );
}
