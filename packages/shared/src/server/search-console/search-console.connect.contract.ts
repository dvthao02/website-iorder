import { z } from "zod";

import { gmailCallbackPath } from "../gmail/gmail.contract";

// "Đăng nhập Google" cho Search Console: người vận hành bấm một nút, đăng nhập Google, cấp quyền; CMS tự xác minh website, thêm vào
// Search Console và gửi sitemap. Dùng chung Client ID/secret và địa chỉ quay lại với "Kết nối Gmail" (đã đăng ký sẵn ở Google Cloud),
// nhưng là một kết nối riêng (token riêng, ngắt riêng). `state` của Search Console bắt đầu bằng "sc." để trang quay lại biết chuyển cho ai.

/** Địa chỉ Google chuyển về sau khi cấp quyền: dùng lại địa chỉ của Gmail để không phải đăng ký thêm ở Google Cloud. */
export const searchConsoleCallbackPath = gmailCallbackPath;
export const searchConsoleStatePrefix = "sc.";

const isoDateTime = z.iso.datetime({ offset: true });

const stepSchema = z.object({ done: z.boolean(), at: isoDateTime.nullable() }).strict();
export type SearchConsoleSetupStep = z.infer<typeof stepSchema>;

/** Việc CMS tự làm sau khi đăng nhập, theo thứ tự: xác minh quyền sở hữu, thêm website vào Search Console, gửi sitemap. */
export const searchConsoleSetupSteps = ["verify", "property", "sitemap"] as const;
export type SearchConsoleSetupStepId = (typeof searchConsoleSetupSteps)[number];

export const searchConsoleConnectionSchema = z.object({
  email: z.string().email(),
  status: z.enum(["connected", "needs_reconnect"]),
  connectedAt: isoDateTime,
  /** Thuộc tính Search Console đang dùng (https://iorder.vn/ hoặc sc-domain:iorder.vn). */
  property: z.string().nullable(),
  steps: z.object({ verify: stepSchema, property: stepSchema, sitemap: stepSchema }).strict(),
  lastRunAt: isoDateTime.nullable(),
  /** Bước chưa làm được và cách sửa (ví dụ project Google Cloud chưa bật API: kèm đường bật). */
  problem: z.object({ message: z.string(), activationUrl: z.string().url().nullable(), serviceName: z.string().nullable() }).strict().nullable(),
}).strict();
export type SearchConsoleConnection = z.infer<typeof searchConsoleConnectionSchema>;

export const emptySetupSteps = (): SearchConsoleConnection["steps"] => ({ verify: { done: false, at: null }, property: { done: false, at: null }, sitemap: { done: false, at: null } });

export const searchConsoleConnectStatusSchema = z.object({
  /** Đã có Client ID/secret (dùng chung với Gmail) chưa. */
  clientConfigured: z.boolean(),
  masterKey: z.enum(["ok", "missing", "invalid"]),
  connection: searchConsoleConnectionSchema.nullable(),
  websiteUrl: z.string().nullable(),
  callbackPath: z.literal(searchConsoleCallbackPath),
});
export type SearchConsoleConnectStatus = z.infer<typeof searchConsoleConnectStatusSchema>;

export const searchConsoleConnectActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("connect"), password: z.string().min(1).max(200), redirectUri: z.string().url().max(500) }).strict(),
  z.object({ action: z.literal("finish"), code: z.string().min(1).max(2000), state: z.string().min(1).max(200) }).strict(),
  z.object({ action: z.literal("setup") }).strict(),
  z.object({ action: z.literal("disconnect"), password: z.string().min(1).max(200) }).strict(),
]);
export type SearchConsoleConnectAction = z.infer<typeof searchConsoleConnectActionSchema>;
