import { Resend } from "resend";
import { render } from "@react-email/components";
import { WorkspaceWarningEmail } from "@/emails/workspace-warning";

const FROM = process.env.RESEND_FROM_EMAIL ?? "SSO Toolkit <noreply@atomicentra.com>";

export class WarningEmailSubmissionError extends Error {
  constructor() {
    super("Warning email submission was not accepted");
    this.name = "WarningEmailSubmissionError";
  }
}

export async function sendWorkspaceWarningEmail({
  toEmail,
  userName,
  workspaceName,
  deletionDate,
  loginUrl,
}: {
  toEmail: string;
  userName: string;
  workspaceName: string;
  deletionDate: string;
  loginUrl: string;
}) {
  const resend = new Resend(process.env.RESEND_API_KEY);
  const html = await render(
    WorkspaceWarningEmail({ userName, workspaceName, deletionDate, loginUrl })
  );

  const { data, error } = await resend.emails.send({
    from: FROM,
    to: toEmail,
    subject: `Your workspace "${workspaceName}" will be deleted on ${deletionDate}`,
    html,
  });
  if (error || !data?.id) throw new WarningEmailSubmissionError();
}
