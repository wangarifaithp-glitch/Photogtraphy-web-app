const authSection = document.querySelector("#account-auth");
const dashboard = document.querySelector("#client-dashboard");
const authPanels = [...document.querySelectorAll("[data-auth-panel]")];
const authTabs = [...document.querySelectorAll("[data-auth-view]")];
const dashboardMessage = document.querySelector("#dashboard-message");
let csrfToken = "";
let clientUser = null;
let verificationToken = new URLSearchParams(window.location.search).get("verify") || "";
let resetToken = new URLSearchParams(window.location.search).get("reset") || "";
if (verificationToken || resetToken) history.replaceState(null, "", window.location.pathname);

const $ = (selector, root = document) => root.querySelector(selector);
const make = (tag, className, value) => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (value !== undefined) element.textContent = value;
  return element;
};
function setMessage(element, message, isError = false) {
  element.textContent = message;
  element.classList.toggle("is-error", isError);
}
async function applyAccountBrand() {
  try {
    const settings = await api("/api/public/settings");
    const brandName = settings.brandName === "Your Studio"
      ? (window.STUDIO_CONFIG?.brandName || settings.brandName)
      : settings.brandName;
    document.querySelectorAll(".account-wordmark").forEach((wordmark) => {
      wordmark.textContent = brandName;
    });
    document.title = `Client Account — ${brandName}`;
  } catch (error) {
    console.error("Could not load the studio name for the client portal.", error);
  }
}
function showAuthPanel(name) {
  authPanels.forEach((panel) => { panel.hidden = panel.dataset.authPanel !== name; });
  authTabs.forEach((tab) => tab.setAttribute("aria-pressed", String(tab.dataset.authView === name)));
}
async function api(url, options = {}) {
  const method = options.method || "GET";
  const headers = new Headers(options.headers || {});
  const bodyIsForm = options.body instanceof FormData;
  if (options.body && !bodyIsForm && typeof options.body !== "string") {
    headers.set("Content-Type", "application/json");
    options.body = JSON.stringify(options.body);
  }
  if (!["GET", "HEAD"].includes(method) && csrfToken) headers.set("X-CSRF-Token", csrfToken);
  const response = await fetch(url, { ...options, method, headers, credentials: "same-origin", cache: "no-store" });
  let payload = {};
  try { payload = await response.json(); } catch { /* The response can be empty for non-JSON errors. */ }
  if (!response.ok) throw new Error(payload.error || `Request failed (${response.status}).`);
  return payload;
}
function setClientSession(user, csrf) {
  clientUser = user;
  csrfToken = csrf;
  authSection.hidden = true;
  dashboard.hidden = false;
  $("#client-name-heading").textContent = user.name || "friend.";
  $("#client-dashboard-title").focus?.();
  loadDashboard();
}
function clearClientSession() {
  clientUser = null;
  csrfToken = "";
  dashboard.hidden = true;
  authSection.hidden = false;
  showAuthPanel("login");
}
function formatDate(value) {
  if (!value) return "Date to come";
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.valueOf()) ? value : new Intl.DateTimeFormat(undefined, { year: "numeric", month: "long", day: "numeric" }).format(date);
}
function renderBooking(booking) {
  const card = make("article", "client-booking-card");
  const head = make("div", "client-booking-head");
  head.append(make("h4", "", booking.service), make("span", `client-status ${booking.status}`, booking.status));
  const details = make("div", "client-booking-meta");
  details.append(make("span", "", `${formatDate(booking.preferred_date)} · ${booking.preferred_time}`));
  if (booking.location) details.append(make("span", "", booking.location));
  if (["confirmed", "completed"].includes(booking.status) && booking.amount_cents > 0) {
    details.append(make("span", "", `Session investment: ${new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" }).format(booking.amount_cents / 100)}`));
  }
  card.append(head, details);
  if (booking.requirements) card.append(make("p", "client-booking-requirements", booking.requirements));
  return card;
}
function renderBookings(bookings) {
  const confirmed = bookings.filter((booking) => booking.status === "confirmed");
  const confirmedList = $("#confirmed-bookings");
  const historyList = $("#booking-history");
  confirmedList.replaceChildren(...confirmed.map(renderBooking));
  historyList.replaceChildren(...bookings.map(renderBooking));
  $("#confirmed-empty").hidden = confirmed.length > 0;
  $("#history-empty").hidden = bookings.length > 0;
}
async function loadProfile() {
  const profile = await api("/api/client/profile");
  const form = $("#client-profile-form");
  form.elements.namedItem("name").value = profile.name;
  form.elements.namedItem("email").value = profile.email;
  form.elements.namedItem("phone").value = profile.phone;
  clientUser = { ...clientUser, ...profile };
  $("#client-name-heading").textContent = profile.name || "friend.";
}
async function loadBookings() {
  renderBookings(await api("/api/client/bookings"));
}
function renderGallery(album, photos) {
  const card = make("article", "client-gallery-card");
  card.append(make("h4", "", album.name));
  if (album.description) card.append(make("p", "", album.description));
  const images = make("div", "client-gallery-photos");
  photos.forEach((photo) => {
    const link = document.createElement("a");
    link.href = photo.url;
    link.target = "_blank";
    link.rel = "noreferrer";
    link.setAttribute("aria-label", `Open ${photo.description || photo.category} photograph`);
    const image = document.createElement("img");
    image.src = photo.url;
    image.alt = photo.description || `${photo.category} photograph`;
    image.loading = "lazy";
    link.append(image);
    images.append(link);
  });
  card.append(images);
  return card;
}
async function loadGalleries() {
  const list = $("#client-galleries");
  const albums = await api("/api/client/galleries");
  const galleries = await Promise.all(albums.map(async (album) => ({
    album,
    photos: await api(`/api/client/galleries/${album.id}/photos`)
  })));
  list.replaceChildren(...galleries.map(({ album, photos }) => renderGallery(album, photos)));
  $("#galleries-empty").hidden = galleries.length > 0;
}
async function loadDashboard() {
  setMessage(dashboardMessage, "");
  const results = await Promise.allSettled([loadProfile(), loadBookings(), loadGalleries()]);
  const failures = results.filter((result) => result.status === "rejected");
  if (failures.length) setMessage(dashboardMessage, failures.map((result) => result.reason.message).join(" "), true);
}
async function submitForm(form, button, action) {
  if (!form.reportValidity()) return;
  button.disabled = true;
  try {
    await action(Object.fromEntries(new FormData(form)));
  } catch (error) {
    const message = form.querySelector(".account-message");
    if (message) setMessage(message, error.message, true);
  } finally {
    button.disabled = false;
  }
}

authTabs.forEach((tab) => tab.addEventListener("click", () => showAuthPanel(tab.dataset.authView)));
$("#client-login-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  const message = $("#login-message");
  setMessage(message, "");
  submitForm(form, button, async (values) => {
    const result = await api("/api/client/auth/login", { method: "POST", body: values });
    form.reset();
    setClientSession(result.user, result.csrfToken);
  });
});
$("#client-register-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  const message = $("#register-message");
  setMessage(message, "");
  submitForm(form, button, async (values) => {
    const result = await api("/api/client/auth/register", { method: "POST", body: values });
    form.reset();
    setMessage(message, result.message);
  });
});
$("#client-forgot-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  const message = $("#forgot-message");
  setMessage(message, "");
  submitForm(form, button, async (values) => {
    const result = await api("/api/client/auth/forgot-password", { method: "POST", body: values });
    setMessage(message, result.message);
  });
});
$("#client-verify-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  const message = $("#verify-message");
  setMessage(message, "");
  submitForm(form, button, async (values) => {
    if (values.password !== values.confirmPassword) throw new Error("The passwords do not match.");
    const result = await api("/api/client/auth/verify", { method: "POST", body: { token: verificationToken, password: values.password } });
    history.replaceState(null, "", window.location.pathname);
    verificationToken = "";
    setClientSession(result.user, result.csrfToken);
  });
});
$("#client-reset-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  const message = $("#reset-message");
  setMessage(message, "");
  submitForm(form, button, async (values) => {
    if (values.password !== values.confirmPassword) throw new Error("The passwords do not match.");
    const result = await api("/api/client/auth/reset-password", { method: "POST", body: { token: resetToken, password: values.password } });
    if (!result.passwordReset) throw new Error("The password could not be changed.");
    history.replaceState(null, "", window.location.pathname);
    resetToken = "";
    showAuthPanel("login");
    setMessage($("#login-message"), "Your password was changed. Sign in with your new password.");
  });
});
$("#client-profile-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  const message = $("#profile-message");
  setMessage(message, "");
  submitForm(form, button, async (values) => {
    const profile = await api("/api/client/profile", { method: "PATCH", body: { name: values.name, phone: values.phone } });
    clientUser = { ...clientUser, ...profile };
    $("#client-name-heading").textContent = profile.name || "friend.";
    setMessage(message, "Your details have been saved.");
  });
});
$("#client-signout").addEventListener("click", async () => {
  try {
    await api("/api/client/auth/logout", { method: "POST", body: {} });
    clearClientSession();
  } catch (error) {
    setMessage(dashboardMessage, error.message, true);
  }
});

async function restoreClientSession() {
  try {
    const session = await api("/api/client/auth/me");
    if (session.authenticated) {
      setClientSession(session.user, session.csrfToken);
      return;
    }
    if (verificationToken) showAuthPanel("verify");
    else if (resetToken) showAuthPanel("reset");
    else showAuthPanel("login");
  } catch (error) {
    const expiredSession = /session has expired|sign in to continue/i.test(error.message);
    if (verificationToken) {
      showAuthPanel("verify");
      setMessage($("#verify-message"), expiredSession ? "" : error.message, !expiredSession);
    } else if (resetToken) {
      showAuthPanel("reset");
      setMessage($("#reset-message"), expiredSession ? "" : error.message, !expiredSession);
    } else {
      showAuthPanel("login");
      setMessage($("#login-message"), error.message, true);
    }
  }
}
restoreClientSession();
applyAccountBrand();
