"use client";

import Link from "next/link";
import { AppFrame } from "@/components/app-frame";

const SERVICES = [
  {
    href: "/deploy?service=vm",
    title: "Виртуальный сервер",
    text: "Образ, сеть, CPU, память и диск в пределах квоты.",
  },
  {
    href: "/deploy?service=vm-disk",
    title: "Сервер с диском данных",
    text: "То же и отдельный диск. Оба диска входят в дисковую квоту.",
  },
  {
    href: "/deploy?service=database",
    title: "База данных",
    text: "База в уже созданном кластере PostgreSQL или ClickHouse и место в Ceph.",
  },
  {
    href: "/deploy?service=ceph",
    title: "Место в локальном Ceph",
    text: "Том в локальном хранилище Ceph. Размер входит в квоту Ceph.",
  },
  {
    href: "/deploy?service=namespace",
    title: "Namespace в Kubernetes",
    text: "Пространство имён в уже созданном кластере. CPU и память входят в квоту.",
  },
];

export function Catalog() {
  return (
    <AppFrame>
      <h1 className="page-title">Каталог</h1>
      <p className="mt-2 text-sm text-muted">Выберите услугу. Размер ресурсов ограничивает квота учётной записи.</p>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {SERVICES.map((service) => (
          <Link key={service.href} href={service.href} className="card flex flex-col p-4 transition-colors hover:border-copper">
            <h2 className="text-base font-medium text-paper">{service.title}</h2>
            <p className="mt-1 flex-1 text-sm text-muted">{service.text}</p>
            <span className="mt-4 text-sm font-medium text-tide">Создать</span>
          </Link>
        ))}
      </div>
    </AppFrame>
  );
}
