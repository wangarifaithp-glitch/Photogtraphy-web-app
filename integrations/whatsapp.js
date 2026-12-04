"use strict";

const { IntegrationError } = require("./errors");

const REQUIRED_ENV = ["WHATSAPP_ACCESS_TOKEN", "WHATSAPP_PHONE_NUMBER_ID"];
const OPTIONAL_ENV = ["WHATSAPP_BUSINESS_ACCOUNT_ID"];

function getStatus(settings = {}) {
  const missingEnv = REQUIRED_ENV.filter((name) => !process.env[name]);
  const businessApiConfigured = missingEnv.length === 0;
  const directContactConfigured = typeof settings.whatsappUrl === "string"
    && settings.whatsappUrl !== "https://wa.me/"
    && settings.whatsappUrl !== "https://wa.me";
  return {
    id: "whatsapp",
    name: "WhatsApp",
    category: "communications",
    provider: "WhatsApp Business API",
    status: businessApiConfigured ? "adapter-pending" : directContactConfigured ? "direct-link" : "needs-configuration",
    mode: "direct-link",
    configured: businessApiConfigured || directContactConfigured,
    operational: directContactConfigured,
    requiredEnv: [...REQUIRED_ENV, ...OPTIONAL_ENV],
    message: businessApiConfigured
      ? "Direct contact links are supported. Business API messaging remains blocked until its adapter is implemented."
      : directContactConfigured
        ? "The configured direct WhatsApp contact link is active; Business API credentials are optional and not configured."
        : "Add a direct WhatsApp URL under Website settings; Business API messaging is not configured."
  };
}

function buildDirectContactUrl(phone, message = "") {
  const digits = String(phone || "").replace(/\D/g, "");
  if (!digits) return null;
  const url = new URL(`https://wa.me/${digits}`);
  if (message) url.searchParams.set("text", message);
  return url.toString();
}

async function sendBusinessMessage() {
  throw new IntegrationError(
    "WHATSAPP_ADAPTER_PENDING",
    "WhatsApp Business API messaging is not implemented. No message was sent.",
    501
  );
}

module.exports = { getStatus, buildDirectContactUrl, sendBusinessMessage };
