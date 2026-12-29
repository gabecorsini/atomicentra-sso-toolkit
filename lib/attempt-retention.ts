import type { authAttempts } from "@/db/schema";

type Attempt = typeof authAttempts.$inferSelect;

export const ATTEMPT_SUMMARY_MS = 7 * 24 * 60 * 60 * 1000;
export const ATTEMPT_DETAIL_MS = 30 * 60 * 1000;
export const SAVED_ATTEMPT_DETAIL_MS = 24 * 60 * 60 * 1000;

export function attemptSummaryCutoff(now = Date.now()) {
  return new Date(now - ATTEMPT_SUMMARY_MS);
}

export function canSaveAttemptDetails(attempt: Attempt, now = Date.now()) {
  return attempt.flow === "test" && !attempt.detailsSaved && Boolean(attempt.configSnapshotJson) && attempt.createdAt.getTime() > now - ATTEMPT_DETAIL_MS
    && ["verified", "rejected"].includes(attempt.validationStatus);
}

export function canDeleteAttempt(attempt: Attempt, now = Date.now()) {
  return !["pending", "processing"].includes(attempt.validationStatus) || attempt.createdAt.getTime() <= now - ATTEMPT_DETAIL_MS;
}

export function visibleAttempt(attempt: Attempt, now = Date.now()) {
  const expires = attempt.createdAt.getTime() + (attempt.detailsSaved ? SAVED_ATTEMPT_DETAIL_MS : ATTEMPT_DETAIL_MS);
  if (attempt.flow === "test" && now < expires) {
    return { ...attempt, detailExpiresAt: new Date(expires).toISOString() };
  }

  let summary: string | null = null;
  try {
    const diagnostics = JSON.parse(attempt.diagnosticsJson ?? "null");
    if (diagnostics && typeof diagnostics === "object") {
      const { stage, category, summary: message, correction, providerCode, access } = diagnostics;
      summary = JSON.stringify({ stage, category, summary: message, correction, providerCode, access: access && {
        allowed: access.allowed, admin: access.admin, owner: access.owner, requiredClaimsPassed: access.requiredClaimsPassed,
      } });
    }
  } catch {
    // Older records can lack readable structured diagnostics.
  }
  return {
    ...attempt,
    detailExpiresAt: null,
    claimsJson: "{}",
    rulesResultsJson: "[]",
    configSnapshotJson: null,
    requestOptionsJson: null,
    samlMetaJson: null,
    rawSamlResponse: null,
    sourceIp: null,
    diagnosticsJson: summary,
  };
}
