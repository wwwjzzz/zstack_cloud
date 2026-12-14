"use client";

import Link from "next/link";
import { AppFrame } from "@/components/app-frame";
import { ServiceIcon } from "@/components/service-icon";

const SERVICES = [
  { href: "/deploy?service=vm", name: "vm", title: "Виртуальный сервер", text: "Образ, сеть, CPU, память, диск" },
  { href: "/deploy?service=vm-disk", name: "vm-disk", title: "Сервер с диском данных", text: "Отдельный диск в той же квоте" },
  { href: "/deploy?service=database", name: "database", title: "База данных", text: "PostgreSQL или ClickHouse, место в Ceph" },
  { href: "/deploy?service=ceph", name: "ceph", title: "Место в Ceph", text: "Том в локальном хранилище" },
  { href: "/deploy?service=namespace", name: "namespace", title: "Namespace", text: "CPU и память в кластере Kubernetes" },
] as const;

export function Catalog() {
  return (
    <AppFrame>
      <h1 className="page-title">Каталог</h1>
      <ul className="mt-5 grid gap-3 sm:grid-cols-2">
        {SERVICES.map((service) => (
          <li key={service.href}>
            <Link
              href={service.href}
              className="card flex h-full items-start gap-3 p-4 transition-colors hover:border-paper"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-line bg-ink text-paper">
                <ServiceIcon name={service.name} />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium text-paper">{service.title}</span>
                <span className="mt-1 block text-xs leading-5 text-muted">{service.text}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </AppFrame>
  );
}
