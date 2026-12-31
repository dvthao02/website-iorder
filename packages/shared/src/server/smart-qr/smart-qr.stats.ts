import { smartQrDevices, smartQrSystems, type SmartQrDevice, type SmartQrStats, type SmartQrSystem } from "./smart-qr.contract";
import { dayStart, vietnamDay } from "../analytics/analytics-query";
import type { DashboardRange } from "../dashboard/dashboard-range";

const hourMs = 3_600_000;
const dayMs = 24 * hourMs;

export type SmartQrScanRow = { hour: Date; system: string; device: string; scans: number };

/** Đầu giờ của một thời điểm: lượt quét chỉ lưu tới mức này. */
export const scanHour = (now: Date) => new Date(Math.floor(now.getTime() / hourMs) * hourMs);

/** Khoảng `days` ngày gần nhất tính cả hôm nay (giờ Việt Nam), và mốc đầu của khoảng liền trước. */
export function statsWindow(days: DashboardRange, now: Date) {
  const from = dayStart(vietnamDay(now.getTime())) - (days - 1) * dayMs;
  return { from: new Date(from), previousFrom: new Date(from - days * dayMs) };
}

function ranked<Key extends string>(keys: readonly Key[], totals: Map<string, number>) {
  return keys.map((key) => ({ key, scans: totals.get(key) ?? 0 })).filter((item) => item.scans > 0).sort((a, b) => b.scans - a.scans);
}

/** Gộp các dòng đếm theo giờ thành số liệu của màn Thống kê. */
export function summarizeScans(rows: readonly SmartQrScanRow[], days: DashboardRange, now: Date): SmartQrStats {
  const { from } = statsWindow(days, now);
  const byDay = new Map<string, number>();
  const bySystem = new Map<string, number>();
  const byDevice = new Map<string, number>();
  const hourly = new Array<number>(24).fill(0);
  let total = 0;
  let previous = 0;
  const add = (map: Map<string, number>, key: string, scans: number) => map.set(key, (map.get(key) ?? 0) + scans);
  for (const row of rows) {
    if (row.hour < from) { previous += row.scans; continue; }
    total += row.scans;
    add(byDay, vietnamDay(row.hour.getTime()), row.scans);
    add(bySystem, smartQrSystems.includes(row.system as SmartQrSystem) ? row.system : "other", row.scans);
    add(byDevice, smartQrDevices.includes(row.device as SmartQrDevice) ? row.device : "other", row.scans);
    hourly[new Date(row.hour.getTime() + 7 * hourMs).getUTCHours()] += row.scans;
  }
  const daily = Array.from({ length: days }, (_, index) => {
    const date = vietnamDay(from.getTime() + index * dayMs);
    return { date, scans: byDay.get(date) ?? 0 };
  });
  return { days, total, previous, daily, hourly, systems: ranked(smartQrSystems, bySystem), devices: ranked(smartQrDevices, byDevice) };
}
