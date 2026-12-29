import { Ratelimit } from "@upstash/ratelimit";
import { isIP } from "node:net";
import { Redis } from "@upstash/redis";

let _ipLimiter: Ratelimit | null = null;
let _workspaceLimiter: Ratelimit | null = null;
let _disabledReasonLogged = false;
let lastDegradedWarning = -Infinity;

function getLimiters(): { ipLimiter: Ratelimit; workspaceLimiter: Ratelimit } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (!url || !token) {
    if (!_disabledReasonLogged) {
      console.warn(
        "[ratelimit] using local fallback: Upstash is not configured"
      );
      _disabledReasonLogged = true;
    }
    return null;
  }

  if (_ipLimiter && _workspaceLimiter) {
    return { ipLimiter: _ipLimiter, workspaceLimiter: _workspaceLimiter };
  }

  const redis = new Redis({ url, token });

  _ipLimiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(20, "1 m"),
    prefix: "ae:ip",
  });

  _workspaceLimiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(100, "1 m"),
    prefix: "ae:ws",
  });

  return { ipLimiter: _ipLimiter, workspaceLimiter: _workspaceLimiter };
}

const fallbackMinuteMs = 60_000;
// Fixed-size buckets bound memory even if the fallback receives many distinct keys.
const fallbackIpBuckets = new Uint32Array(4096);
const fallbackWorkspaceBuckets = new Uint32Array(4096);
let fallbackWindow = -1;

function bucketFor(value: string, length: number) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  return (hash >>> 0) % length;
}

function checkFallbackLimit(ip: string, workspaceId: string) {
  const window = Math.floor(Date.now() / fallbackMinuteMs);
  if (window !== fallbackWindow) {
    fallbackWindow = window;
    fallbackIpBuckets.fill(0);
    fallbackWorkspaceBuckets.fill(0);
  }

  const ipBucket = bucketFor(ip, fallbackIpBuckets.length);
  const workspaceBucket = bucketFor(workspaceId, fallbackWorkspaceBuckets.length);
  if (fallbackIpBuckets[ipBucket] >= 20 || fallbackWorkspaceBuckets[workspaceBucket] >= 100) {
    return { allowed: false, reason: "Local rate limit exceeded" };
  }
  fallbackIpBuckets[ipBucket]++;
  fallbackWorkspaceBuckets[workspaceBucket]++;
  return { allowed: true };
}

export function rateLimitClientIp(headers: Headers) {
  const header = process.env.VERCEL === "1" ? "x-vercel-forwarded-for" : process.env.TRUSTED_CLIENT_IP_HEADER;
  const value = header ? headers.get(header)?.trim() : undefined;
  return value && isIP(value) ? value : "unknown";
}

type LimiterResult = { success: boolean; reason?: string };

export function distributedLimitDecision(
  ip: PromiseSettledResult<LimiterResult>,
  workspace: PromiseSettledResult<LimiterResult>,
): { allowed: boolean; reason?: string } | null {
  const ipKnown = ip.status === "fulfilled" && ip.value.reason !== "timeout";
  const workspaceKnown = workspace.status === "fulfilled" && workspace.value.reason !== "timeout";
  if (ipKnown && !ip.value.success) return { allowed: false, reason: "IP rate limit exceeded" };
  if (workspaceKnown && !workspace.value.success) return { allowed: false, reason: "Workspace rate limit exceeded" };
  return ipKnown && workspaceKnown ? { allowed: true } : null;
}

function warnDegradedLimits() {
  const now = Date.now();
  if (now - lastDegradedWarning >= fallbackMinuteMs) {
    lastDegradedWarning = now;
    console.warn("[ratelimit] Using local fallback after a distributed limit became unavailable");
  }
}

export async function checkRateLimit(
  req: { headers: Headers },
  workspaceId: string
): Promise<{ allowed: boolean; reason?: string }> {
  const ip = rateLimitClientIp(req.headers);

  let limiters: ReturnType<typeof getLimiters>;
  try {
    limiters = getLimiters();
  } catch {
    warnDegradedLimits();
    return checkFallbackLimit(ip, workspaceId);
  }
  if (!limiters) return checkFallbackLimit(ip, workspaceId);
  const [ipResult, workspaceResult] = await Promise.allSettled([
    Promise.resolve().then(() => limiters.ipLimiter.limit(ip)),
    Promise.resolve().then(() => limiters.workspaceLimiter.limit(workspaceId)),
  ]);
  const decision = distributedLimitDecision(ipResult, workspaceResult);
  if (decision) return decision;
  warnDegradedLimits();
  return checkFallbackLimit(ip, workspaceId);
}
