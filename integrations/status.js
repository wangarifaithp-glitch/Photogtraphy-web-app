"use strict";

const email = require("./email");
const mpesa = require("./payments/mpesa");
const paypal = require("./payments/paypal");
const whatsapp = require("./whatsapp");
const maps = require("./maps");

function getIntegrationStatuses(settings, storageStatus) {
  return [
    email.getStatus(),
    mpesa.getStatus(),
    paypal.getStatus(),
    storageStatus,
    whatsapp.getStatus(settings),
    maps.getStatus()
  ];
}

module.exports = { getIntegrationStatuses };
