import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Preview,
  Section,
  Text,
} from "@react-email/components";

interface WorkspaceWarningEmailProps {
  userName: string;
  workspaceName: string;
  deletionDate: string; // e.g. "June 12, 2025"
  loginUrl: string;
}

export function WorkspaceWarningEmail({
  userName,
  workspaceName,
  deletionDate,
  loginUrl,
}: WorkspaceWarningEmailProps) {
  return (
    <Html>
      <Head />
      <Preview>Your SSO Toolkit workspace will be deleted on {deletionDate} due to inactivity</Preview>
      <Body style={main}>
        <Container style={container}>
          <Heading style={heading}>Workspace Deletion Notice</Heading>
          <Text style={text}>Hi {userName},</Text>
          <Text style={text}>
            Your SSO Toolkit workspace <strong>{workspaceName}</strong> has been inactive for 30
            days. It will be permanently deleted on <strong>{deletionDate}</strong> unless you sign
            in before then.
          </Text>
          <Text style={text}>
            Deletion is permanent — your SAML/OIDC configurations, keys, and test history will be
            removed. Sign in now to keep your workspace.
          </Text>
          <Section style={buttonSection}>
            <Button style={button} href={loginUrl}>
              Keep My Workspace
            </Button>
          </Section>
          <Hr style={hr} />
          <Text style={footer}>
            If you no longer need this workspace, no action is required. SSO Toolkit by{" "}
            <a href="https://atomicentra.com" style={link}>
              AtomicEntra
            </a>
            .
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

const main = {
  backgroundColor: "#f6f9fc",
  fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
};

const container = {
  backgroundColor: "#ffffff",
  margin: "0 auto",
  padding: "32px",
  borderRadius: "8px",
  maxWidth: "560px",
};

const heading = {
  fontSize: "24px",
  fontWeight: "600",
  color: "#111827",
  marginBottom: "24px",
};

const text = {
  fontSize: "15px",
  lineHeight: "24px",
  color: "#374151",
  marginBottom: "16px",
};

const buttonSection = {
  textAlign: "center" as const,
  margin: "32px 0",
};

const button = {
  backgroundColor: "#111827",
  color: "#ffffff",
  fontSize: "15px",
  fontWeight: "600",
  padding: "12px 24px",
  borderRadius: "6px",
  textDecoration: "none",
};

const hr = {
  borderColor: "#e5e7eb",
  margin: "24px 0",
};

const footer = {
  fontSize: "13px",
  color: "#9ca3af",
};

const link = {
  color: "#6b7280",
};
