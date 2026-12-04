"use strict";

const crypto = require("node:crypto");
const { IntegrationError } = require("../errors");

const REQUIRED_ENV = [
  "MPESA_CONSUMER_KEY",
  "MPESA_CONSUMER_SECRET",
  "MPESA_SHORTCODE",
  "MPESA_PASSKEY",
  "MPESA_CALLBACK_URL"
];
const VALID_MODES = ["disabled", "sandbox", "live"];

function getStatus() {
  const mode = process.env.MPESA_MODE || "disabled";
  const missingEnv = REQUIRED_ENV.filter((name) => !process.env[name]);
  const validMode = VALID_MODES.includes(mode);
  const configured = validMode && mode !== "disabled" && missingEnv.length === 0;
  let status = "disabled";
  let message = "M-Pesa requests are disabled. No payment is simulated or recorded.";
  if (!validMode) {
    status = "invalid-configuration";
    message = "MPESA_MODE must be disabled, sandbox, or live.";
  } else if (mode !== "disabled" && missingEnv.length) {
    status = "needs-configuration";
    message = `Set the required environment variables: ${missingEnv.join(", ")}.`;
  } else if (configured) {
    status = "adapter-pending";
    message = `Credentials are present for ${mode} mode, but Daraja calls and callback verification are not implemented. Payment actions remain blocked.`;
  }
  return {
    id: "mpesa-daraja",
    name: "M-Pesa Daraja",
    category: "payments",
    provider: "Safaricom Daraja",
    status,
    mode: validMode ? mode : "invalid",
    configured,
    operational: false,
    requiredEnv: ["MPESA_MODE", ...REQUIRED_ENV],
    message
  };
}

function blockUntilImplemented(operation) {
  const status = getStatus();
  if (status.status === "invalid-configuration") {
    throw new IntegrationError("INVALID_CONFIGURATION", status.message, 503);
  }
  if (status.status === "needs-configuration") {
    throw new IntegrationError("PAYMENT_NOT_CONFIGURED", status.message, 503);
  }
  if (status.status === "disabled") {
    throw new IntegrationError("PAYMENT_DISABLED", status.message, 503);
  }
  throw new IntegrationError(
    "PAYMENT_ADAPTER_PENDING",
    `M-Pesa ${operation} is not available: the Daraja adapter and signed callback verification are not implemented. No request was sent and no payment was recorded.`,
    501
  );
}

function createTransactionReference() {
  return `MPESA-${crypto.randomUUID()}`;
}

async function initiateStkPush() {
  blockUntilImplemented("STK Push");
}

async function handlePaymentConfirmation() {
  blockUntilImplemented("payment confirmation");
}

async function verifyPaymentStatus() {
  blockUntilImplemented("payment status verification");
}

module.exports = {
  getStatus,
  createTransactionReference,
  initiateStkPush,
  handlePaymentConfirmation,
  verifyPaymentStatus
};
