import nodemailer from "nodemailer";
import { pushDevEmail } from "./dev-mailbox";

type EmailOptions = {
  to: string;
  subject: string;
  html: string;
  text?: string;
};

async function getTransporter() {
  if (process.env.EMAIL_PROVIDER === "console") {
    return null;
  }

  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!host || !user || !pass) {
    return null;
  }

  const port = parseInt(process.env.SMTP_PORT || "587", 10);
  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });
}

export async function sendEmail(options: EmailOptions): Promise<void> {
  const transporter = await getTransporter();

  if (!transporter) {
    const plainText = options.text || options.html.replace(/<[^>]+>/g, "");
    pushDevEmail({
      to: options.to,
      subject: options.subject,
      html: options.html,
      text: plainText,
    });
    console.log("\n========== DEV EMAIL ==========");
    console.log(`TO: ${options.to}`);
    console.log(`SUBJECT: ${options.subject}`);
    console.log(plainText);
    console.log("================================\n");
    return;
  }

  await transporter.sendMail({
    from: process.env.SMTP_FROM || `NEXUS Match <${process.env.SMTP_USER}>`,
    ...options,
  });
  console.log(`[Email] Sent "${options.subject}" to ${options.to} via ${process.env.SMTP_HOST}`);
}

export function emailVerificationTemplate(name: string, verifyUrl: string): EmailOptions["html"] {
  return `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h1 style="color: #6366f1;">Welcome to NEXUS Match</h1>
      <p>Hi ${name},</p>
      <p>Please verify your email address to complete your registration.</p>
      <a href="${verifyUrl}" style="display: inline-block; padding: 12px 24px; background: #6366f1; color: white; border-radius: 8px; text-decoration: none;">
        Verify Email
      </a>
      <p style="color: #6b7280; font-size: 14px;">This link expires in 24 hours. If you did not create an account, ignore this email.</p>
      <p style="color: #6b7280; font-size: 12px;">Link: ${verifyUrl}</p>
    </div>
  `;
}

export function passwordResetTemplate(name: string, resetUrl: string): EmailOptions["html"] {
  return `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h1 style="color: #6366f1;">Reset Your Password</h1>
      <p>Hi ${name},</p>
      <p>We received a request to reset your NEXUS Match password.</p>
      <a href="${resetUrl}" style="display: inline-block; padding: 12px 24px; background: #6366f1; color: white; border-radius: 8px; text-decoration: none;">
        Reset Password
      </a>
      <p style="color: #6b7280; font-size: 14px;">This link expires in 30 minutes. If you did not request a reset, ignore this email.</p>
      <p style="color: #6b7280; font-size: 12px;">Link: ${resetUrl}</p>
    </div>
  `;
}

export function sanitizeRelativeRedirect(nextPath?: string | null): string | null {
  if (!nextPath) return null;
  if (!nextPath.startsWith("/") || nextPath.startsWith("//")) return null;
  return nextPath;
}

export async function sendVerificationEmail(
  to: string,
  name: string,
  token: string,
  nextPath?: string | null
): Promise<void> {
  const baseUrl = process.env.APP_URL || "http://localhost:3000";
  const safeNext = sanitizeRelativeRedirect(nextPath);
  const nextQuery = safeNext ? `&next=${encodeURIComponent(safeNext)}` : "";
  const verifyUrl = `${baseUrl}/auth/verify-email?token=${token}${nextQuery}`;
  await sendEmail({
    to,
    subject: "Verify your NEXUS Match email",
    html: emailVerificationTemplate(name, verifyUrl),
    text: `Verify your email: ${verifyUrl}`,
  });
}

export async function sendPasswordResetEmail(to: string, name: string, token: string): Promise<void> {
  const resetUrl = `${process.env.APP_URL || "http://localhost:3000"}/auth/reset-password?token=${token}`;
  await sendEmail({
    to,
    subject: "Reset your NEXUS Match password",
    html: passwordResetTemplate(name, resetUrl),
    text: `Reset your password: ${resetUrl}`,
  });
}
