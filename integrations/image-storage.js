"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { IntegrationError } = require("./errors");

const CLOUDINARY_ENV = ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"];
const S3_ENV = ["IMAGE_S3_BUCKET", "IMAGE_S3_REGION", "IMAGE_S3_ACCESS_KEY_ID", "IMAGE_S3_SECRET_ACCESS_KEY"];

function createImageStorage({ directory }) {
  const provider = (process.env.IMAGE_STORAGE_PROVIDER || "local").toLowerCase();

  function getStatus() {
    if (provider === "local") {
      return {
        id: "image-storage",
        name: "Image storage",
        category: "media",
        provider: "Local private storage",
        status: "active",
        mode: "local",
        configured: true,
        operational: true,
        requiredEnv: ["IMAGE_STORAGE_PROVIDER"],
        optimization: "Original image bytes are preserved; automatic optimization is not active.",
        message: "Local uploads and session-protected private image delivery are active."
      };
    }
    const requiredEnv = provider === "cloudinary" ? CLOUDINARY_ENV : provider === "s3" ? S3_ENV : [];
    if (!requiredEnv.length) {
      return {
        id: "image-storage",
        name: "Image storage",
        category: "media",
        provider,
        status: "unsupported-provider",
        mode: provider,
        configured: false,
        operational: false,
        requiredEnv: ["IMAGE_STORAGE_PROVIDER", ...CLOUDINARY_ENV, ...S3_ENV],
        optimization: "Not available.",
        message: "Choose local, cloudinary, or s3 for IMAGE_STORAGE_PROVIDER."
      };
    }
    const missingEnv = requiredEnv.filter((name) => !process.env[name]);
    const configured = missingEnv.length === 0;
    return {
      id: "image-storage",
      name: "Image storage",
      category: "media",
      provider: provider === "cloudinary" ? "Cloudinary" : "AWS S3",
      status: configured ? "adapter-pending" : "needs-configuration",
      mode: provider,
      configured,
      operational: false,
      requiredEnv: ["IMAGE_STORAGE_PROVIDER", ...requiredEnv],
      optimization: "Remote image optimization is not active.",
      message: configured
        ? "Credentials are present, but remote upload, optimization, and secure delivery adapters are not implemented. Local fallback is intentionally disabled."
        : `Set the required environment variables: ${missingEnv.join(", ")}.`
    };
  }

  function ensureOperational() {
    const status = getStatus();
    if (!status.operational) {
      const code = status.status === "needs-configuration" ? "STORAGE_NOT_CONFIGURED" : "STORAGE_ADAPTER_PENDING";
      throw new IntegrationError(code, status.message, status.status === "adapter-pending" ? 501 : 503);
    }
  }

  function localPath(fileName) {
    ensureOperational();
    if (path.basename(fileName) !== fileName) throw new TypeError("Image file name is invalid.");
    return path.join(directory, fileName);
  }

  function store(fileName, bytes) {
    const target = localPath(fileName);
    fs.writeFileSync(target, bytes, { flag: "wx", mode: 0o600 });
    return target;
  }

  function remove(fileName) {
    const target = localPath(fileName);
    if (fs.existsSync(target)) fs.unlinkSync(target);
  }

  function prepareImage(bytes) {
    ensureOperational();
    return {
      bytes,
      optimized: false,
      status: "original-preserved"
    };
  }

  return { getStatus, ensureOperational, localPath, store, remove, prepareImage };
}

module.exports = { createImageStorage };
