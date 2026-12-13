import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { PortalSession } from "./types";

function secretKey(): Buffer {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("Задайте SESSION_SECRET длиной не меньше 16 символов");
  }
  return createHash("sha256").update(secret).digest();
}

export function sealSession(session: PortalSession): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secretKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(session), "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("base64url");
}

export function openSession(token: string | undefined): PortalSession | null {
  if (!token) return null;
  try {
    const buf = Buffer.from(token, "base64url");
    if (buf.length < 29) return null;
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const encrypted = buf.subarray(28);
    const decipher = createDecipheriv("aes-256-gcm", secretKey(), iv);
    decipher.setAuthTag(tag);
    const json = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
    const data = JSON.parse(json) as Partial<PortalSession>;
    if (!data.endpoint || !data.sessionUuid || !data.accountName || !data.accountUuid) {
      return null;
    }
    const loginMethod = data.loginMethod === "domain" ? "domain" : "account";
    const domain =
      loginMethod === "domain" && typeof data.domain === "string" && data.domain ? data.domain : undefined;
    return {
      endpoint: data.endpoint,
      sessionUuid: data.sessionUuid,
      accountName: data.accountName,
      accountUuid: data.accountUuid,
      role: data.role === "admin" ? "admin" : "user",
      loginMethod,
      ...(domain ? { domain } : {}),
    };
  } catch {
    return null;
  }
}
