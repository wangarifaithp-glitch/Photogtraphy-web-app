"use strict";

class IntegrationError extends Error {
  constructor(code, message, status = 503) {
    super(message);
    this.name = "IntegrationError";
    this.code = code;
    this.status = status;
  }
}

module.exports = { IntegrationError };
