"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createImageStorage } = require("../integrations/image-storage");
const email = require("../integrations/email");
const maps = require("../integrations/maps");
const mpesa = require("../integrations/payments/mpesa");
const paypal = require("../integrations/payments/paypal");
const whatsapp = require("../integrations/whatsapp");

function withEnvironment(values, callback) {
  const previous = new Map();
  for (const [name, value] of Object.entries(values)) {
    previous.set(name, process.env[name]);
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  return Promise.resolve()
    .then(callback)
    .finally(() => {
      for (const [name, value] of previous) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    });
}

test("M-Pesa distinguishes sandbox from live and never reports a stub payment as successful", async () => {
  const required = {
    MPESA_CONSUMER_KEY: "test-placeholder",
    MPESA_CONSUMER_SECRET: "test-placeholder",
    MPESA_SHORTCODE: "000000",
    MPESA_PASSKEY: "test-placeholder",
    MPESA_CALLBACK_URL: "https://example.test/callback"
  };
  await withEnvironment({ ...required, MPESA_MODE: "disabled" }, async () => {
    assert.equal(mpesa.getStatus().status, "disabled");
    await assert.rejects(mpesa.initiateStkPush({}), { code: "PAYMENT_DISABLED" });
  });
  await withEnvironment({ ...required, MPESA_MODE: "sandbox" }, async () => {
    assert.equal(mpesa.getStatus().mode, "sandbox");
    assert.equal(mpesa.getStatus().status, "adapter-pending");
    await assert.rejects(mpesa.initiateStkPush({}), { code: "PAYMENT_ADAPTER_PENDING" });
    await assert.rejects(mpesa.handlePaymentConfirmation({}), { code: "PAYMENT_ADAPTER_PENDING" });
    await assert.rejects(mpesa.verifyPaymentStatus({}), { code: "PAYMENT_ADAPTER_PENDING" });
  });
  await withEnvironment({ ...required, MPESA_MODE: "live" }, async () => {
    assert.equal(mpesa.getStatus().mode, "live");
    assert.equal(mpesa.getStatus().status, "adapter-pending");
    await assert.rejects(mpesa.initiateStkPush({}), { code: "PAYMENT_ADAPTER_PENDING" });
  });
});

test("PayPal checkout, confirmation, and history fail closed without an adapter", async () => {
  await withEnvironment({
    PAYPAL_MODE: "sandbox",
    PAYPAL_CLIENT_ID: "test-placeholder",
    PAYPAL_CLIENT_SECRET: "test-placeholder",
    PAYPAL_WEBHOOK_ID: "test-placeholder"
  }, async () => {
    assert.equal(paypal.getStatus().status, "adapter-pending");
    await assert.rejects(paypal.createCheckout({}), { code: "PAYMENT_ADAPTER_PENDING" });
    await assert.rejects(paypal.capturePayment({}), { code: "PAYMENT_ADAPTER_PENDING" });
    await assert.rejects(paypal.verifyPaymentConfirmation({}), { code: "PAYMENT_ADAPTER_PENDING" });
    await assert.rejects(paypal.getTransactionHistory({}), { code: "PAYMENT_ADAPTER_PENDING" });
    assert.notEqual(paypal.createTransactionReference(), paypal.createTransactionReference());
  });
});

test("unconfigured development email logs instead of pretending delivery succeeded", async () => {
  await withEnvironment({ NODE_ENV: "development", RESEND_API_KEY: undefined, AUTH_EMAIL_FROM: undefined }, async () => {
    const originalInfo = console.info;
    let logged = false;
    console.info = () => { logged = true; };
    try {
      assert.equal(await email.sendClientNotification("client@example.test", { subject: "Test", message: "Local-only test." }), false);
      assert.equal(logged, true);
      assert.equal(email.getStatus().status, "development-log");
    } finally {
      console.info = originalInfo;
    }
  });
});

test("remote image storage fails closed while local delivery and direct links remain available", async () => {
  const directory = require("node:path").join(require("node:os").tmpdir(), "photweb-integration-test");
  await withEnvironment({ IMAGE_STORAGE_PROVIDER: "local" }, async () => {
    const storage = createImageStorage({ directory });
    assert.equal(storage.getStatus().operational, true);
    assert.equal(storage.prepareImage(Buffer.from("original")).status, "original-preserved");
  });
  await withEnvironment({
    IMAGE_STORAGE_PROVIDER: "s3",
    IMAGE_S3_BUCKET: undefined,
    IMAGE_S3_REGION: undefined,
    IMAGE_S3_ACCESS_KEY_ID: undefined,
    IMAGE_S3_SECRET_ACCESS_KEY: undefined
  }, async () => {
    const storage = createImageStorage({ directory });
    assert.equal(storage.getStatus().status, "needs-configuration");
    assert.throws(() => storage.ensureOperational(), { code: "STORAGE_NOT_CONFIGURED" });
  });
  assert.equal(whatsapp.buildDirectContactUrl("+1 (555) 010-0200"), "https://wa.me/15550100200");
  assert.match(maps.buildMapsSearchUrl("Brooklyn, NY"), /maps\.google\.com\/\?q=Brooklyn%2C\+NY/);
});
