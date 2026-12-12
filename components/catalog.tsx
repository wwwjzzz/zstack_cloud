"use client";

import Link from "next/link";
import { AppFrame } from "@/components/app-frame";

const SERVICES = [
  {
    index: "01",
    href: "/deploy?service=vm",
    title: "Виртуальный сервер",
    text: "Виртуальная машина из образа. Число CPU, память и размер диска выбираются в пределах квоты учётной записи.",
  },
  {
    index: "02",
    href: "/deploy?service=vm-disk",
    title: "Сервер с диском данных",
    text: "Виртуальная машина и отдельный диск данных. Оба диска списываются из дисковой квоты.",
  },
];

export function Catalog() {
  return (
    <AppFrame>
      <p className="kicker">Каталог</p>
      <h1 className="page-title">Услуги</h1>
      <p className="mt-4 max-w-2xl text-sm leading-6 text-muted">
        Портал создаёт виртуальную машину через API ZStack. Размер CPU, памяти и диска ограничен
        оставшейся квотой вашей учётной записи.
      </p>
      <div className="mt-8 grid gap-4 lg:grid-cols-2">
        {SERVICES.map((service) => (
          <article key={service.href} className="flex flex-col border border-line bg-panel p-6">
            <p className="font-mono text-xs text-copper">{service.index}</p>
            <h2 className="mt-4 text-2xl text-paper">{service.title}</h2>
            <p className="mt-3 flex-1 text-sm leading-6 text-muted">{service.text}</p>
            <Link href={service.href} className="btn-primary mt-6 self-start">
              Развернуть
            </Link>
          </article>
        ))}
      </div>
    </AppFrame>
  );
}
