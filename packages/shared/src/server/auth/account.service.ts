import { hasDatabaseErrorCode } from "../shared/database-error";
import { logger } from "../shared/logger";
import { avatarUploadOptions, deleteAdminMedia, uploadAdminMedia } from "../media/media.service";
import { AccountUnavailableError, changeOwnPasswordSchema, CurrentPasswordMismatchError, ProfileEmailInUseError, updateOwnProfileSchema } from "./account.contract";
import { cmsPreferencesSchema, isDefaultSidebarPreferences, type CmsPreferences, readSidebarPreferences, sidebarPreferencesSchema } from "./cms-preferences.contract";
import { findActivePasswordHash, findOwnCmsPreferences, replaceOwnAvatar, saveOwnCmsPreferences, replaceOwnPassword, updateOwnProfile as saveOwnProfile } from "./auth.repository";
import { clearAdministratorLoginAttempt, consumeAdministratorLoginAttempt } from "./login-throttle";
import { hashPassword, verifyPassword } from "./password";

type AccountActor = { userId: string; username: string; sessionId: string };

/** Họ tên, email, số điện thoại của chính tài khoản. Email trùng tài khoản khác báo lỗi tiếng Việt, không lộ lỗi PostgreSQL. */
export async function updateOwnProfile(actor: Pick<AccountActor, "userId">, input: unknown) {
  const values = updateOwnProfileSchema.parse(input);
  try {
    const saved = await saveOwnProfile(actor.userId, values);
    if (!saved) throw new AccountUnavailableError();
    return saved;
  } catch (error) {
    if (hasDatabaseErrorCode(error, "23505")) throw new ProfileEmailInUseError();
    throw error;
  }
}

/** Tùy chỉnh thanh bên CMS của chính tài khoản (mặc định khi chưa từng chỉnh hoặc dữ liệu cũ không hợp lệ). */
export async function getOwnSidebarPreferences(actor: Pick<AccountActor, "userId">) {
  const row = await findOwnCmsPreferences(actor.userId);
  if (!row) throw new AccountUnavailableError();
  return readSidebarPreferences(row.cmsPreferences);
}

/** Lưu tùy chỉnh thanh bên (thay cả khối). Về mặc định thì bỏ hẳn khối sidebar; giữ nguyên các phần tùy chỉnh khác nếu sau này có. */
export async function updateOwnSidebarPreferences(actor: Pick<AccountActor, "userId">, input: unknown) {
  const sidebar = sidebarPreferencesSchema.parse(input);
  const row = await findOwnCmsPreferences(actor.userId);
  if (!row) throw new AccountUnavailableError();
  const current = cmsPreferencesSchema.safeParse(row.cmsPreferences ?? {});
  const next: CmsPreferences = current.success ? { ...current.data } : {};
  if (isDefaultSidebarPreferences(sidebar)) delete next.sidebar;
  else next.sidebar = sidebar;
  if (!(await saveOwnCmsPreferences(actor.userId, Object.keys(next).length ? next : null))) throw new AccountUnavailableError();
  return sidebar;
}

// Ảnh đại diện cũ đã thay hoặc bỏ thì chuyển vào hàng đợi xóa của thư viện media. Ảnh còn được nơi khác dùng (MediaInUseError)
// hoặc lỗi dọn dẹp không được làm hỏng thao tác chính, nên chỉ ghi log.
async function discardAvatarMedia(mediaId: string | null, userId: string) {
  if (!mediaId) return;
  try {
    await deleteAdminMedia(mediaId, userId);
  } catch (error) {
    logger.warn("Không dọn được ảnh đại diện cũ khỏi thư viện media.", { mediaId, error });
  }
}

/** Tải ảnh đại diện mới lên (chỉ PNG/JPEG/WebP, tối đa 2 MB) và gắn vào tài khoản; ảnh cũ được dọn. */
export async function setOwnAvatar(actor: Pick<AccountActor, "userId">, file: File) {
  const asset = await uploadAdminMedia(file, actor.userId, avatarUploadOptions);
  let replaced: Awaited<ReturnType<typeof replaceOwnAvatar>>;
  try {
    replaced = await replaceOwnAvatar(actor.userId, asset.id);
  } catch (error) {
    await discardAvatarMedia(asset.id, actor.userId);
    throw error;
  }
  if (!replaced) {
    await discardAvatarMedia(asset.id, actor.userId);
    throw new AccountUnavailableError();
  }
  await discardAvatarMedia(replaced.previousMediaId, actor.userId);
  return { avatarUrl: asset.url };
}

export async function removeOwnAvatar(actor: Pick<AccountActor, "userId">) {
  const replaced = await replaceOwnAvatar(actor.userId, null);
  if (!replaced) throw new AccountUnavailableError();
  await discardAvatarMedia(replaced.previousMediaId, actor.userId);
}

/**
 * Xác nhận lại mật khẩu của chính tài khoản đang đăng nhập trước thao tác nhạy cảm (đổi mật khẩu, phục hồi/tải bản sao lưu lên):
 * phiên bị lộ một mình không đủ. Sai mật khẩu tính chung giới hạn thử với đăng nhập (theo tên đăng nhập và IP) nên không dò được;
 * đúng thì xóa bộ đếm. Ném CurrentPasswordMismatchError khi sai, LoginRateLimitError khi bị chặn tạm.
 */
export async function confirmOwnPassword(actor: Pick<AccountActor, "userId" | "username">, password: string, ipAddress: string | null) {
  const attempt = { username: actor.username, password };
  await consumeAdministratorLoginAttempt(attempt, ipAddress);
  const storedHash = await findActivePasswordHash(actor.userId);
  if (!password || !storedHash || !(await verifyPassword(password, storedHash))) throw new CurrentPasswordMismatchError();
  await clearAdministratorLoginAttempt(attempt, ipAddress);
}

/** Tài khoản tự đổi mật khẩu (xác nhận mật khẩu hiện tại như confirmOwnPassword). Trả về số phiên khác đã bị đăng xuất. */
export async function changeOwnPassword(actor: AccountActor, input: unknown, ipAddress: string | null) {
  const values = changeOwnPasswordSchema.parse(input);
  await confirmOwnPassword(actor, values.currentPassword, ipAddress);
  return replaceOwnPassword(actor.userId, actor.sessionId, await hashPassword(values.newPassword));
}
