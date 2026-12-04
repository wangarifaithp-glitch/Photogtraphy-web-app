"use strict";

const crypto = require("node:crypto");
const { IntegrationError } = require("../errors");

const REQUIRED_ENV = ["PAYPAL_CLIENT_ID", "PAYPAL_CLIENT_SECRET", "PAYPAL_WEBHOOK_ID"];
const VALID_MODES = ["disabled", "sandbox", "live"];

function getStatus() {
  const mode = process.env.PAYPAL_MODE || "disabled";
  const missingEnv = REQUIRED_ENV.filter((name) => !process.env[name]);
  const validMode = VALID_MODES.includes(mode);
  const configured = validMode && mode !== "disabled" && missingEnv.length === 0;
  let status = "disabled";
  let message = "PayPal requests are disabled. No payment is simulated or recorded.";
  if (!validMode) {
    status = "invalid-configuration";
    message = "PAYPAL_MODE must be disabled, sandbox, or live.";
  } else if (mode !== "disabled" && missingEnv.length) {
    status = "needs-configuration";
    message = `Set the required environment variables: ${missingEnv.join(", ")}.`;
  } else if (configured) {
    status = "adapter-pending";
    message = `Credentials are present for ${mode} mode, but Orders API calls, capture, and webhook verification are not implemented. Payment actions remain blocked.`;
  }
  return {
    id: "paypal",
    name: "PayPal",
    category: "payments",
    provider: "PayPal Orders API",
    status,
    mode: validMode ? mode : "invalid",
    configured,
    operational: false,
    requiredEnv: ["PAYPAL_MODE", ...REQUIRED_ENV],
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
    `PayPal ${operation} is not available: the Orders API adapter and signed webhook verification are not implemented. No request was sent and no payment was recorded.`,
    501
  );
}

function createTransactionReference() {
  return `PAYPAL-${crypto.randomUUID()}`;
}

async function createCheckout() {
  blockUntilImplemented("checkout");
}

async function capturePayment() {
  blockUntilImplemented("payment capture");
}

async function verifyPaymentConfirmation() {
  blockUntilImplemented("payment confirmation");
}

async function getTransactionHistory() {
  blockUntilImplemented("transaction history");
}

module.exports = {
  getStatus,
  createTransactionReference,
  createCheckout,
  capturePayment,
  verifyPaymentConfirmation,
  getTransactionHistory
};
