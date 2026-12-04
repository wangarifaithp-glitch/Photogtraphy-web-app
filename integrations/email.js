"use strict";

const { IntegrationError } = require("./errors");

const REQUIRED_ENV = ["RESEND_API_KEY", "AUTH_EMAIL_FROM"];

function isConfigured() {
  return Boolean(process.env.RESEND_API_KEY && process.env.AUTH_EMAIL_FROM);
}

function getStatus() {
  const configured = isConfigured();
  const development = process.env.NODE_ENV !== "production";
  return {
    id: "email",
    name: "Transactional email",
    category: "communications",
    provider: configured ? "Resend" : "Not configured",
    status: configured ? "active" : development ? "development-log" : "needs-configuration",
    mode: configured ? "provider" : development ? "development" : "unavailable",
    configured,
    operational: configured,
    requiredEnv: REQUIRED_ENV,
    message: configured
      ? "Resend delivery is configured for account, booking, and client messages."
      : development
        ? "Email links are logged locally; messages are not delivered."
        : "Configure the listed environment variables to enable email delivery."
  };
}

async function sendEmail({ to, subject, text }) {
  if (!to || !subject || !text) throw new TypeError("Email recipient, subject, and message are required.");
  if (!isConfigured()) {
    if (process.env.NODE_ENV === "production") {
      throw new IntegrationError("EMAIL_NOT_CONFIGURED", "Transactional email is not configured.", 503);
    }
    console.info(`Development email to ${to}: ${subject}\n${text}`);
    return false;
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.AUTH_EMAIL_FROM, to: [to], subject, text }),
    signal: AbortSignal.timeout(10_000)
  });
  if (!response.ok) throw new Error(`Resend returned ${response.status}: ${(await response.text()).slice(0, 500)}`);
  return true;
}

function accountUrl(baseUrl, parameter, token) {
  const defaultBaseUrl = process.env.PUBLIC_BASE_URL || `http://${process.env.HOST || "127.0.0.1"}:${process.env.PORT || 3000}`;
  const url = new URL("/account.html", baseUrl || defaultBaseUrl);
  url.searchParams.set(parameter, token);
  return url.toString();
}

function sendVerificationEmail(to, { name, token, baseUrl }) {
  const url = accountUrl(baseUrl, "verify", token);
  return sendEmail({
    to,
    subject: "Your photography studio account",
    text: `Hello ${name},\n\nVerify your email and choose a password within 24 hours:\n\n${url}\n\nIf you did not request a client account, you can ignore this message.`
  });
}

function sendPasswordResetEmail(to, { token, baseUrl }) {
  const url = accountUrl(baseUrl, "reset", token);
  return sendEmail({
    to,
    subject: "Reset your photography studio password",
    text: `Use this link to set a new password within 30 minutes:\n\n${url}\n\nIf you did not request a reset, ignore this message.`
  });
}

function sendBookingReceipt(to, { name, service, date, time, baseUrl }) {
  return sendEmail({
    to,
    subject: "We received your photography request",
    text: `Hello ${name},\n\nWe received your ${service} photography request for ${date} at ${time}. The studio will follow up to confirm availability.\n\n${baseUrl || process.env.PUBLIC_BASE_URL || `http://${process.env.HOST || "127.0.0.1"}:${process.env.PORT || 3000}`}`
  });
}

function sendBookingUpdate(to, { name, service, status, date, time }) {
  return sendEmail({
    to,
    subject: "An update to your photography request",
    text: `Hello ${name},\n\nThere is an update to your ${service} request. Current status: ${status}. Preferred date and time: ${date} at ${time}.\n\nPlease contact the studio if you have any questions.`
  });
}

function sendClientNotification(to, { subject, message }) {
  return sendEmail({ to, subject, text: message });
}

module.exports = {
  getStatus,
  isConfigured,
  sendEmail,
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendBookingReceipt,
  sendBookingUpdate,
  sendClientNotification
};
