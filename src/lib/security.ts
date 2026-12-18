import crypto from "node:crypto";

const FALLBACK_DEV_SECRET = "imagekit-local-dev-secret-do-not-use-in-prod";

function getPassSecret(): string {
  return process.env.IMAGEKIT_PASS_SECRET || FALLBACK_DEV_SECRET;
}

export function hashPin(pin: string): string {
  return crypto
    .createHmac("sha256", getPassSecret())
    .update(`pin:${pin.trim()}`)
    .digest("hex");
}

export function verifyPin(pin: string, storedHash: string | null): boolean {
  if (!storedHash) return true;
  const candidate = hashPin(pin);
  if (candidate.length !== storedHash.length) return false;
  return crypto.timingSafeEqual(
    Buffer.from(candidate, "utf8"),
    Buffer.from(storedHash, "utf8")
  );
}

export function signPassToken(payload: {
  passId: string;
  eventId: string;
  slug: string;
}): string {
  const data = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getPassSecret())
    .update(data)
    .digest("base64url");
  return `${data}.${sig}`;
}

export function verifyPassToken(token: string): {
  passId: string;
  eventId: string;
  slug: string;
} | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expected = crypto
    .createHmac("sha256", getPassSecret())
    .update(data)
    .digest("base64url");
  if (sig.length !== expected.length) return null;
  const valid = crypto.timingSafeEqual(
    Buffer.from(sig, "utf8"),
    Buffer.from(expected, "utf8")
  );
  if (!valid) return null;
  try {
    return JSON.parse(Buffer.from(data, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

export function slugifyEventTitle(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  const suffix = crypto.randomBytes(2).toString("hex");
  return `${base || "event"}-${suffix}`;
}

export function generatePassCode(): string {
  return `PASS-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
}
