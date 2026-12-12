"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppFrame } from "@/components/app-frame";
import { ApiError, api } from "@/lib/client-api";
import { formatBytes, stateLabel } from "@/lib/format";
import type { VmService } from "@/lib/types";

export function Overview() {
  const [services, setServices] = useState<VmService[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ services: VmService[] }>("/api/services")
      .then((data) => setServices(data.services))
      .catch((caught: unknown) => {
        if (caught instanceof ApiError && caught.status !== 401) setError(caught.message);
      });
  }, []);

  const running = services?.filter((service) => service.state === "Running").length ?? 0;
  const stopped = services?.filter((service) => service.state === "Stopped").length ?? 0;

  return (
    <AppFrame>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="kicker">Частное облако</p>
          <h1 className="page-title">Обзор</h1>
        </div>
        <Link href="/catalog" className="btn-primary">
          Развернуть услугу
        </Link>
      </header>

      {error ? (
        <p role="alert" className="mt-6 text-sm text-danger">
          {error}
        </p>
      ) : null}

      <section className="mt-8 grid gap-4 sm:grid-cols-3">
        <Stat label="Всего услуг" value={services ? String(services.length) : "…"} />
        <Stat label="Работают" value={services ? String(running) : "…"} />
        <Stat label="Остановлены" value={services ? String(stopped) : "…"} />
      </section>

      <section className="mt-10">
        <h2 className="text-lg text-paper">Последние серверы</h2>
        {!services ? <p className="mt-4 text-sm text-muted">Загрузка…</p> : null}
        {services && services.length === 0 ? (
          <p className="mt-4 max-w-xl text-sm leading-6 text-muted">
            Услуг пока нет. В каталоге можно развернуть виртуальный сервер из образа, плана
            CPU и памяти и сети L3 вашего облака.
          </p>
        ) : null}
        <ul className="mt-4 divide-y divide-line border-y border-line">
          {services?.slice(0, 5).map((service) => (
            <li key={service.uuid} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <p className="text-paper">{service.name}</p>
                <p className="font-mono text-xs text-muted">
                  {service.cpuNum} vCPU · {formatBytes(service.memorySize)} · {service.ips[0] ?? "без адреса"}
                </p>
              </div>
              <span className={service.state === "Running" ? "text-sage" : "text-muted"}>
                {stateLabel(service.state)}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </AppFrame>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <article className="border border-line bg-panel px-5 py-4">
      <p className="text-xs tracking-wide text-muted uppercase">{label}</p>
      <p className="mt-2 font-mono text-3xl text-paper">{value}</p>
    </article>
  );
}
