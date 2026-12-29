export const emailSignInEnabled = process.env.ENABLE_EMAIL_SIGN_IN === "true"
  && Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL);
