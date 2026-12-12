const STATES: Record<string, string> = {
  Running: "Работает",
  Stopped: "Остановлена",
  Starting: "Запускается",
  Stopping: "Останавливается",
  Rebooting: "Перезагружается",
  Destroyed: "Удалена",
  Expunging: "Очищается",
  Created: "Создана",
  Migrating: "Миграция",
  Paused: "На паузе",
  Unknown: "Неизвестно",
  VolumeMigrating: "Перенос диска",
};

export function stateLabel(state: string): string {
  return STATES[state] ?? state;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "—";
  const gib = bytes / 1024 ** 3;
  if (gib >= 1) {
    const rounded = gib >= 10 ? Math.round(gib) : Math.round(gib * 10) / 10;
    return `${rounded} ГиБ`;
  }
  return `${Math.max(1, Math.round(bytes / 1024 ** 2))} МиБ`;
}

export function formatDate(value: string | number | null): string {
  if (value === null || value === "") return "—";
  if (typeof value === "number") {
    return new Date(value).toLocaleString("ru-RU");
  }
  if (/^\d{12,}$/.test(value)) {
    return new Date(Number(value)).toLocaleString("ru-RU");
  }
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return value;
  return new Date(parsed).toLocaleString("ru-RU");
}
