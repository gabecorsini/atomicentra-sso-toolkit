export function attemptVerdict({ validationStatus, overallPass, accessAllowed }: {
  validationStatus: string;
  overallPass: boolean | null;
  accessAllowed?: boolean;
}) {
  switch (validationStatus) {
    case "pending": return { label: "Awaiting provider", tone: "caution" };
    case "processing": return { label: "Verifying", tone: "caution" };
    case "rejected": return { label: "Verification failed", tone: "fail" };
    case "verified":
      if (accessAllowed === false) return { label: "Access denied", tone: "fail" };
      if (overallPass === false) return { label: "Claim checks failed", tone: "caution" };
      return { label: "Verified", tone: "pass" };
    default: return { label: "Legacy result", tone: "caution" };
  }
}
