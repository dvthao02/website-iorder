import { collectMediaUsage, permanentlyDeleteQueuedMediaAsset } from "../media/media.repository";
import { removeStoredObject } from "../media/storage";
import { logger } from "../shared/logger";
import { recordJobRun } from "./job-runs";
import {
  countExpiredContent, countQueuedMedia, deleteExpiredContent, listQueuedMedia, recordMediaCleanupAudit,
} from "./maintenance.repository";
import { createMaintenanceService } from "./maintenance.service";

export { maintenanceRequestSchema, MaintenanceBusyError, type MaintenanceResult } from "./maintenance.contract";

/** Dọn thùng rác (media và nội dung đã xóa) dùng chung cho CMS (api/v1/admin/system-maintenance) và lệnh pnpm db:cleanup-*. */
export const maintenance = createMaintenanceService({
  now: () => new Date(),
  monotonic: () => performance.now(),
  countQueuedMedia: (before) => countQueuedMedia(before),
  listQueuedMedia: (before, limit, offset) => listQueuedMedia(before, limit, offset),
  mediaUsageCount: async (id) => (await collectMediaUsage(id)).length,
  removeStoredObject,
  deleteMediaRow: permanentlyDeleteQueuedMediaAsset,
  recordMediaAudit: (entry) => recordMediaCleanupAudit(entry),
  countExpiredContent: (cutoff, now) => countExpiredContent(cutoff, now),
  deleteExpiredContent: (cutoff, now, audit) => deleteExpiredContent(cutoff, now, audit),
  recordRun: (task, run) => recordJobRun(task, run),
  log: { warn: (message, context) => logger.warn(message, context), error: (message, context) => logger.error(message, context) },
});
