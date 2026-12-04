"use strict";

function getStatus() {
  const configured = Boolean(process.env.GOOGLE_MAPS_API_KEY);
  return {
    id: "maps",
    name: "Maps",
    category: "location",
    provider: "Google Maps",
    status: configured ? "adapter-pending" : "search-link",
    mode: "search-link",
    configured,
    operational: true,
    requiredEnv: ["GOOGLE_MAPS_API_KEY"],
    message: configured
      ? "Google Maps search links work now; API-backed maps are not implemented."
      : "Address-based Google Maps search links work without an API key. API-backed maps are optional."
  };
}

function buildMapsSearchUrl(location) {
  const url = new URL("https://maps.google.com/");
  url.searchParams.set("q", String(location || ""));
  return url.toString();
}

module.exports = { getStatus, buildMapsSearchUrl };
