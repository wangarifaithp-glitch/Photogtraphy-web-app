const loginView = document.querySelector("#login-view");
const adminApp = document.querySelector("#admin-app");
const loginForm = document.querySelector("#login-form");
const loginMessage = document.querySelector("#login-message");
const toast = document.querySelector("#admin-toast");
const dialog = document.querySelector("#record-dialog");
const dialogContent = document.querySelector("#record-dialog-content");
const dialogClose = dialog.querySelector(".dialog-close");
let csrfToken = "";
let currentUser = null;
let permissions = [];
let currentPage = "overview";
let toastTimer;
let bookingSearchTimer;
let clientSearchTimer;
let loadedBookings = [];
let loadedClients = [];
let albums = [];
let galleryClients = [];
let services = [];

const $ = (selector, root = document) => root.querySelector(selector);
const make = (tag, className, value) => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (value !== undefined) element.textContent = value;
  return element;
};
const hasPermission = (permission) => permissions.includes("*") || permissions.includes(permission);
function setMessage(element, message, isError = false) {
  if (!element) return;
  element.textContent = message;
  element.classList.toggle("is-error", isError);
}
function showToast(message, isError = false) {
  toast.textContent = message;
  toast.classList.toggle("is-error", isError);
  toast.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 4000);
}
function setSession(user, csrf, access) {
  currentUser = user;
  csrfToken = csrf;
  permissions = access || [];
  loginView.hidden = true;
  adminApp.hidden = false;
  $("#user-email").textContent = user.email;
  $("#user-role").textContent = user.role;
  $("#user-avatar").textContent = user.email.slice(0, 1).toUpperCase();
  document.querySelectorAll("[data-permission]").forEach((element) => {
    element.hidden = !hasPermission(element.dataset.permission);
  });
  document.querySelectorAll(".admin-nav-item[data-page]").forEach((element) => {
    element.hidden = element.dataset.permission ? !hasPermission(element.dataset.permission) : false;
  });
  $("#today-label").textContent = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" }).format(new Date());
  switchPage("overview");
}
function clearSession() {
  csrfToken = "";
  currentUser = null;
  permissions = [];
  adminApp.hidden = true;
  loginView.hidden = false;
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
  try { payload = await response.json(); } catch { /* Empty responses are handled as status-only results. */ }
  if (response.status === 401 && currentUser) {
    clearSession();
    setMessage(loginMessage, "Your session expired. Please sign in again.", true);
  }
  if (!response.ok) throw new Error(payload.error || `Request failed (${response.status}).`);
  return payload;
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!loginForm.reportValidity()) return;
  const button = loginForm.querySelector('button[type="submit"]');
  button.disabled = true;
  setMessage(loginMessage, "Checking your account…");
  const data = Object.fromEntries(new FormData(loginForm));
  try {
    const result = await api("/api/auth/login", { method: "POST", body: data });
    loginForm.reset();
    setMessage(loginMessage, "");
    setSession(result.user, result.csrfToken, result.permissions);
  } catch (error) {
    setMessage(loginMessage, error.message, true);
  } finally {
    button.disabled = false;
  }
});

$("#signout").addEventListener("click", async () => {
  try {
    await api("/api/auth/logout", { method: "POST", body: {} });
  } catch (error) {
    console.error("Could not close the server session cleanly.", error);
  } finally {
    clearSession();
  }
});

async function switchPage(page) {
  const pageElement = $(`#page-${page}`);
  const navItem = $(`.admin-nav-item[data-page="${page}"]`);
  if (!pageElement || (navItem?.hidden && page !== "overview")) return;
  currentPage = page;
  document.querySelectorAll(".admin-page").forEach((item) => {
    item.hidden = item.id !== `page-${page}`;
    item.classList.toggle("is-visible", item.id === `page-${page}`);
  });
  document.querySelectorAll(".admin-nav-item").forEach((item) => item.classList.toggle("is-active", item.dataset.page === page));
  $("#current-page-label").textContent = navItem?.textContent.trim() || "Overview";
  $("#admin-sidebar").classList.remove("is-open");
  $("#sidebar-toggle").setAttribute("aria-expanded", "false");
  try {
    if (page === "overview") await loadOverview();
    if (page === "bookings") await loadBookings();
    if (page === "gallery") await loadGallery();
    if (page === "services") await loadServices();
    if (page === "clients") await loadClients();
    if (page === "messages") await loadMessages();
    if (page === "testimonials") await loadTestimonials();
    if (page === "settings") await loadSettings();
  } catch (error) {
    showToast(error.message, true);
  }
}
document.querySelectorAll(".admin-nav-item").forEach((item) => item.addEventListener("click", () => switchPage(item.dataset.page)));
document.querySelectorAll("[data-go]").forEach((item) => item.addEventListener("click", () => switchPage(item.dataset.go)));
$("#sidebar-toggle").addEventListener("click", (event) => {
  const open = !$("#admin-sidebar").classList.contains("is-open");
  $("#admin-sidebar").classList.toggle("is-open", open);
  event.currentTarget.setAttribute("aria-expanded", String(open));
});

function formatCurrency(cents) {
  return new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format((Number(cents) || 0) / 100);
}
function formatDate(value) {
  if (!value) return "Date to come";
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.valueOf()) ? value : new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short", day: "numeric" }).format(date);
}
function statusBadge(status) {
  const badge = make("span", `status-pill ${status}`, status);
  return badge;
}
function makeCell(value, secondary) {
  const cell = document.createElement("td");
  if (secondary !== undefined) {
    cell.append(make("span", "table-primary", value), make("span", "table-secondary", secondary));
  } else {
    cell.textContent = value;
  }
  return cell;
}

async function loadOverview() {
  const [data, bookings] = await Promise.all([api("/api/dashboard/overview"), api("/api/bookings")]);
  $("#stat-total").textContent = data.bookings.total.toLocaleString();
  $("#stat-pending").textContent = data.bookings.pending.toLocaleString();
  $("#stat-confirmed").textContent = data.bookings.confirmed.toLocaleString();
  $("#stat-completed").textContent = data.bookings.completed.toLocaleString();
  $("#stat-clients").textContent = data.clients.toLocaleString();
  $("#stat-revenue").textContent = formatCurrency(data.revenueCents);
  $("#quick-pending").textContent = `${data.bookings.pending} request${data.bookings.pending === 1 ? "" : "s"} to review`;
  renderRevenueChart(data.monthly);
  renderRecentBookings(bookings.slice(0, 5));
}
function renderRecentBookings(rows) {
  const body = $("#recent-bookings");
  body.replaceChildren();
  $("#recent-empty").hidden = rows.length > 0;
  rows.forEach((booking) => {
    const row = document.createElement("tr");
    row.append(makeCell(booking.client_name, booking.client_email), makeCell(booking.service), makeCell(formatDate(booking.preferred_date)), makeCell(""));
    row.children[3].append(statusBadge(booking.status));
    const action = document.createElement("td");
    const edit = make("button", "table-action", "View ↗");
    edit.type = "button";
    edit.addEventListener("click", () => openBookingEditor(booking));
    action.append(edit);
    row.append(action);
    body.append(row);
  });
}
function renderRevenueChart(monthly) {
  const svg = $("#revenue-chart");
  const ns = "http://www.w3.org/2000/svg";
  svg.replaceChildren();
  const title = document.createElementNS(ns, "title");
  title.id = "chart-title";
  title.textContent = "Monthly booking and revenue chart";
  const desc = document.createElementNS(ns, "desc");
  desc.id = "chart-description";
  desc.textContent = "Recent bookings are shown as bars and revenue as a line.";
  svg.append(title, desc);
  const indexed = new Map(monthly.map((item) => [item.month, item]));
  const months = [];
  const cursor = new Date();
  cursor.setDate(1);
  cursor.setMonth(cursor.getMonth() - 5);
  for (let i = 0; i < 6; i += 1) {
    const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}`;
    months.push({ month: key, bookings: 0, revenue_cents: 0, ...(indexed.get(key) || {}) });
    cursor.setMonth(cursor.getMonth() + 1);
  }
  const maxBookings = Math.max(1, ...months.map((item) => item.bookings));
  const maxRevenue = Math.max(1, ...months.map((item) => item.revenue_cents));
  const left = 32; const right = 704; const top = 17; const bottom = 194;
  for (let line = 0; line < 4; line += 1) {
    const y = top + (bottom - top) * line / 3;
    const grid = document.createElementNS(ns, "line");
    grid.setAttribute("x1", String(left)); grid.setAttribute("x2", String(right));
    grid.setAttribute("y1", String(y)); grid.setAttribute("y2", String(y));
    grid.setAttribute("class", "chart-grid-line");
    svg.append(grid);
  }
  const points = [];
  months.forEach((item, index) => {
    const center = left + 49 + index * 124;
    const barHeight = (Number(item.bookings) || 0) / maxBookings * 120;
    const bar = document.createElementNS(ns, "rect");
    bar.setAttribute("x", String(center - 12)); bar.setAttribute("y", String(bottom - barHeight));
    bar.setAttribute("width", "24"); bar.setAttribute("height", String(Math.max(2, barHeight)));
    bar.setAttribute("rx", "3"); bar.setAttribute("class", "chart-booking-bar");
    svg.append(bar);
    const revenueY = bottom - (Number(item.revenue_cents) || 0) / maxRevenue * 140;
    points.push(`${center},${revenueY}`);
    const month = document.createElementNS(ns, "text");
    month.setAttribute("x", String(center)); month.setAttribute("y", "220");
    month.setAttribute("text-anchor", "middle"); month.setAttribute("class", "chart-label");
    month.textContent = new Date(`${item.month}-01T12:00:00`).toLocaleDateString(undefined, { month: "short" });
    svg.append(month);
  });
  if (points.length) {
    const line = document.createElementNS(ns, "polyline");
    line.setAttribute("points", points.join(" "));
    line.setAttribute("class", "chart-revenue-line");
    svg.append(line);
    points.forEach((point) => {
      const [cx, cy] = point.split(",");
      const circle = document.createElementNS(ns, "circle");
      circle.setAttribute("cx", cx); circle.setAttribute("cy", cy); circle.setAttribute("r", "4"); circle.setAttribute("class", "chart-point");
      svg.append(circle);
    });
  }
}

async function loadBookings() {
  const params = new URLSearchParams();
  if ($("#booking-status-filter").value) params.set("status", $("#booking-status-filter").value);
  if ($("#booking-search").value.trim()) params.set("search", $("#booking-search").value.trim());
  loadedBookings = await api(`/api/bookings?${params}`);
  renderBookings(loadedBookings);
}
function renderBookings(rows) {
  const body = $("#bookings-table");
  body.replaceChildren();
  $("#bookings-empty").hidden = rows.length > 0;
  rows.forEach((booking) => {
    const row = document.createElement("tr");
    row.append(makeCell(booking.client_name, booking.client_email), makeCell(booking.service), makeCell(formatDate(booking.preferred_date), booking.preferred_time), makeCell(formatCurrency(booking.amount_cents)));
    const status = document.createElement("td");
    status.append(statusBadge(booking.status));
    row.append(status);
    const action = document.createElement("td");
    const edit = make("button", "table-action", "Manage ↗");
    edit.type = "button";
    edit.addEventListener("click", () => openBookingEditor(booking));
    action.append(edit);
    row.append(action);
    body.append(row);
  });
}
function fieldLabel(label, input, className) {
  const wrapper = make("label", className || "");
  wrapper.append(document.createTextNode(label), input);
  return wrapper;
}
function inputField(name, type, value, options = {}) {
  const input = document.createElement(type === "textarea" ? "textarea" : "input");
  if (type !== "textarea") input.type = type || "text";
  input.name = name;
  input.value = value ?? "";
  if (options.required) input.required = true;
  if (options.maxLength) input.maxLength = options.maxLength;
  if (options.min !== undefined) input.min = String(options.min);
  if (options.step !== undefined) input.step = String(options.step);
  if (options.placeholder) input.placeholder = options.placeholder;
  return input;
}
function selectField(name, value, choices) {
  const select = document.createElement("select");
  select.name = name;
  choices.forEach(([optionValue, label]) => {
    const option = document.createElement("option");
    option.value = optionValue;
    option.textContent = label;
    select.append(option);
  });
  select.value = value;
  return select;
}
function setDialog(title, description, form) {
  dialogContent.replaceChildren();
  dialogContent.className = "record-content";
  dialogContent.append(make("p", "eyebrow", "STUDIO RECORD"));
  const heading = document.createElement("h2");
  heading.textContent = title;
  dialogContent.append(heading);
  if (description) dialogContent.append(make("p", "record-description", description));
  if (form) dialogContent.append(form);
  dialog.showModal();
  document.body.classList.add("dialog-open");
}
dialogClose.addEventListener("click", () => dialog.close());
dialog.addEventListener("close", () => document.body.classList.remove("dialog-open"));
dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
function makeForm(actionsText = "Save changes") {
  const form = make("form", "record-form");
  const actions = make("div", "record-actions");
  const cancel = make("button", "admin-button admin-button-outline", "Cancel");
  cancel.type = "button";
  cancel.addEventListener("click", () => dialog.close());
  const save = make("button", "admin-button admin-button-dark", actionsText);
  save.type = "submit";
  actions.append(cancel, save);
  form.append(actions);
  return { form, actions, save };
}
function openBookingEditor(booking) {
  const { form, actions } = makeForm("Save booking");
  const date = inputField("date", "date", booking.preferred_date, { required: true });
  const status = selectField("status", booking.status, [["pending", "Pending"], ["confirmed", "Confirmed"], ["rejected", "Rejected"], ["completed", "Completed"]]);
  const time = inputField("time", "text", booking.preferred_time, { required: true, maxLength: 80 });
  const amount = inputField("amount", "number", (booking.amount_cents / 100).toFixed(2), { min: 0, step: 0.01 });
  const notes = inputField("internal_notes", "textarea", booking.internal_notes, { maxLength: 5000, placeholder: "Private notes for your team" });
  const client = make("p", "record-description", `${booking.client_name} · ${booking.client_email}${booking.client_phone ? ` · ${booking.client_phone}` : ""}`);
  form.prepend(client);
  const pair = make("div", "form-pair");
  pair.append(fieldLabel("Request status", status), fieldLabel("Preferred date", date));
  form.insertBefore(pair, actions);
  const timePair = make("div", "form-pair");
  timePair.append(fieldLabel("Preferred time", time), fieldLabel("Agreed amount (USD)", amount));
  form.insertBefore(timePair, actions);
  form.insertBefore(fieldLabel("Internal notes", notes), actions);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      const result = await api(`/api/bookings/${booking.id}`, { method: "PATCH", body: Object.fromEntries(new FormData(form)) });
      dialog.close();
      if (result.notificationEmailFailed) showToast("Booking saved, but the client email could not be delivered.", true);
      else if (result.notificationEmailSent) showToast("Booking saved and the client was notified.");
      else if (result.clientNotified) showToast("Booking saved. No email was delivered to the client.");
      else showToast("Booking details saved.");
      await loadBookings();
    } catch (error) {
      showToast(error.message, true);
    } finally { submit.disabled = false; }
  });
  setDialog(booking.service, `${formatDate(booking.preferred_date)} · ${booking.preferred_time}`, form);
}
$("#booking-status-filter").addEventListener("change", loadBookings);
$("#refresh-bookings").addEventListener("click", loadBookings);
$("#booking-search").addEventListener("input", () => {
  clearTimeout(bookingSearchTimer);
  bookingSearchTimer = setTimeout(loadBookings, 250);
});

async function loadClients() {
  const search = encodeURIComponent($("#client-search").value.trim());
  loadedClients = await api(`/api/clients?search=${search}`);
  renderClients(loadedClients);
}
function renderClients(rows) {
  const body = $("#clients-table");
  body.replaceChildren();
  $("#client-count").textContent = `${rows.length} client${rows.length === 1 ? "" : "s"}`;
  $("#clients-empty").hidden = rows.length > 0;
  rows.forEach((client) => {
    const row = document.createElement("tr");
    row.append(makeCell(client.name, `${client.booking_count} booking${client.booking_count === 1 ? "" : "s"}`), makeCell(client.email, client.phone || "No phone on file"), makeCell(String(client.booking_count)), makeCell(formatDate(client.created_at.slice(0, 10))));
    const action = document.createElement("td");
    const editable = hasPermission("clients:update");
    const edit = make("button", "table-action", editable ? "View & edit ↗" : "View history ↗");
    edit.type = "button";
    edit.addEventListener("click", () => openClientEditor(client, editable));
    action.append(edit);
    row.append(action);
    body.append(row);
  });
}
function openClientEditor(client, editable) {
  const { form, actions } = makeForm("Save client");
  const history = make("p", "record-description", client.booking_history || "No booking history yet.");
  form.prepend(history);
  const name = inputField("name", "text", client.name, { required: true, maxLength: 120 });
  const email = inputField("email", "email", client.email, { required: true, maxLength: 254 });
  const phone = inputField("phone", "tel", client.phone, { maxLength: 40 });
  [name, email, phone].forEach((input) => { input.disabled = !editable; });
  form.insertBefore(fieldLabel("Client name", name), actions);
  form.insertBefore(fieldLabel("Email address", email), actions);
  form.insertBefore(fieldLabel("Phone", phone), actions);
  actions.hidden = !editable;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      await api(`/api/clients/${client.id}`, { method: "PATCH", body: Object.fromEntries(new FormData(form)) });
      dialog.close();
      showToast("Client details updated.");
      await loadClients();
    } catch (error) { showToast(error.message, true); }
  });
  setDialog(client.name, client.email, form);
}
$("#client-search").addEventListener("input", () => {
  clearTimeout(clientSearchTimer);
  clientSearchTimer = setTimeout(loadClients, 250);
});

async function loadMessages() {
  const messages = await api("/api/messages");
  const list = $("#message-list");
  list.replaceChildren();
  $("#messages-empty").hidden = messages.length > 0;
  messages.forEach((message) => {
    const card = make("article", "message-card");
    const head = make("div", "message-card-head");
    const who = document.createElement("div");
    who.append(make("strong", "", message.client_name), make("small", "", ` · ${message.client_email}`));
    head.append(who, make("small", "", formatDate(message.created_at.slice(0, 10))));
    card.append(head, make("p", "", message.subject), make("p", "", message.message));
    if (message.client_phone) card.append(make("small", "", message.client_phone));
    list.append(card);
  });
}
$("#refresh-messages").addEventListener("click", loadMessages);

async function loadGallery() {
  const [photoRows, albumRows, clientRows] = await Promise.all([api("/api/photos"), api("/api/albums"), api("/api/clients")]);
  albums = albumRows;
  galleryClients = clientRows;
  renderAlbumControls();
  renderAlbums();
  renderPhotos(photoRows);
}
function updateSelect(select, rows, firstLabel, selectedValue = "") {
  const previous = selectedValue || select.value;
  select.replaceChildren();
  const first = document.createElement("option");
  first.value = "";
  first.textContent = firstLabel;
  select.append(first);
  rows.forEach((row) => {
    const option = document.createElement("option");
    option.value = row.id;
    option.textContent = row.name;
    select.append(option);
  });
  if ([...select.options].some((option) => option.value === previous)) select.value = previous;
}
function renderAlbumControls() {
  updateSelect($("#upload-album"), albums, "No album");
  updateSelect($("#gallery-album-filter"), albums, "All albums");
  updateSelect($("#album-client"), galleryClients.map((client) => ({ id: client.id, name: `${client.name} · ${client.email}` })), "Public portfolio album");
}
const albumForm = $("#album-form");
const albumClientSelect = $("#album-client");
const albumDeliveredInput = $("#album-delivered");
function syncAlbumDeliveryControl() {
  albumDeliveredInput.disabled = !albumClientSelect.value;
  if (albumDeliveredInput.disabled) albumDeliveredInput.checked = false;
}
albumClientSelect.addEventListener("change", syncAlbumDeliveryControl);
albumForm.addEventListener("reset", () => setTimeout(syncAlbumDeliveryControl, 0));
syncAlbumDeliveryControl();
function renderAlbums() {
  const list = $("#album-list");
  list.replaceChildren();
  albums.forEach((album) => {
    const row = make("div", "album-row");
    const details = make("div", "album-row-details");
    const title = make("strong", "", album.name);
    const privacy = make("small", "", album.client_id ? `Private · ${album.client_name}` : "Public portfolio");
    details.append(title, make("small", "", `${album.photo_count} photograph${album.photo_count === 1 ? "" : "s"}`), privacy);
    const settings = make("div", "album-row-settings");
    const clientSelect = selectField("clientId", album.client_id || "", [["", "Public portfolio album"], ...galleryClients.map((client) => [client.id, `${client.name} · ${client.email}`])]);
    clientSelect.setAttribute("aria-label", `Client access for ${album.name}`);
    clientSelect.addEventListener("change", async () => {
      try {
        await api(`/api/albums/${album.id}`, { method: "PATCH", body: { clientId: clientSelect.value || null, delivered: clientSelect.value ? album.delivered : false } });
        await loadGallery();
        showToast(clientSelect.value ? "Client gallery access updated." : "Album is public.");
      } catch (error) {
        await loadGallery();
        showToast(error.message, true);
      }
    });
    const deliveryLabel = make("label", "album-delivery-toggle");
    const delivered = document.createElement("input");
    delivered.type = "checkbox";
    delivered.checked = album.delivered;
    delivered.disabled = !album.client_id;
    delivered.addEventListener("change", async () => {
      try {
        await api(`/api/albums/${album.id}`, { method: "PATCH", body: { delivered: delivered.checked } });
        await loadGallery();
        showToast(delivered.checked ? "Private gallery delivered." : "Private gallery access paused.");
      } catch (error) {
        await loadGallery();
        showToast(error.message, true);
      }
    });
    deliveryLabel.append(delivered, make("span", "", "Delivered"));
    settings.append(clientSelect, deliveryLabel);
    const actions = make("div");
    actions.className = "album-row-actions";
    const rename = make("button", "", "Rename");
    rename.type = "button";
    rename.addEventListener("click", async () => {
      const name = window.prompt("Album name", album.name);
      if (name === null || !name.trim()) return;
      try {
        await api(`/api/albums/${album.id}`, { method: "PATCH", body: { name: name.trim(), description: album.description } });
        await loadGallery();
        showToast("Album updated.");
      } catch (error) { showToast(error.message, true); }
    });
    const remove = make("button", "", "Delete");
    remove.type = "button";
    remove.addEventListener("click", async () => {
      if (album.client_id && album.photo_count > 0) {
        showToast("Remove the photographs from this private gallery before deleting it.", true);
        return;
      }
      if (!window.confirm(`Delete “${album.name}”? Photographs will remain in the gallery.`)) return;
      try {
        await api(`/api/albums/${album.id}`, { method: "DELETE", body: {} });
        await loadGallery();
        showToast("Album deleted; photographs were kept.");
      } catch (error) { showToast(error.message, true); }
    });
    actions.append(rename, remove);
    row.append(details, settings, actions);
    list.append(row);
  });
}
function renderPhotos(rows) {
  const grid = $("#admin-photo-grid");
  grid.replaceChildren();
  const albumFilter = $("#gallery-album-filter").value;
  const filtered = albumFilter ? rows.filter((photo) => photo.album_id === albumFilter) : rows;
  $("#gallery-empty").hidden = filtered.length > 0;
  const categories = ["Weddings", "Birthday Shoots", "Corporate Photography", "Graduation", "Personal Photography"];
  filtered.forEach((photo) => {
    const card = make("article", "admin-photo-card");
    const image = document.createElement("img");
    image.src = photo.url;
    image.alt = photo.description || `${photo.category} photograph`;
    image.loading = "lazy";
    const meta = make("div", "admin-photo-meta");
    meta.append(make("strong", "", photo.description || "Untitled photograph"), make("small", "", photo.category));
    const photoCategories = [...new Set([...categories, photo.category])];
    const category = selectField("category", photo.category, photoCategories.map((item) => [item, item]));
    category.addEventListener("change", async () => {
      try {
        await api(`/api/photos/${photo.id}`, { method: "PATCH", body: { category: category.value } });
        showToast("Photograph category updated.");
      } catch (error) { showToast(error.message, true); }
    });
    const albumSelect = selectField("albumId", photo.album_id || "", [["", "No album"], ...albums.map((item) => [item.id, item.name])]);
    albumSelect.addEventListener("change", async () => {
      try {
        await api(`/api/photos/${photo.id}`, { method: "PATCH", body: { albumId: albumSelect.value || null } });
        await loadGallery();
        showToast("Photograph album updated.");
      } catch (error) { showToast(error.message, true); }
    });
    const actions = make("div", "photo-actions");
    const edit = make("button", "", "Edit caption");
    edit.type = "button";
    edit.addEventListener("click", async () => {
      const description = window.prompt("Photograph description", photo.description);
      if (description === null) return;
      try {
        await api(`/api/photos/${photo.id}`, { method: "PATCH", body: { description } });
        await loadGallery();
        showToast("Description updated.");
      } catch (error) { showToast(error.message, true); }
    });
    const featured = make("button", "", photo.featured ? "★ Featured" : "☆ Feature");
    featured.type = "button";
    featured.addEventListener("click", async () => {
      try {
        await api(`/api/photos/${photo.id}`, { method: "PATCH", body: { featured: !photo.featured } });
        await loadGallery();
        showToast(photo.featured ? "Featured image cleared." : "Featured image selected.");
      } catch (error) { showToast(error.message, true); }
    });
    const remove = make("button", "", "Delete");
    remove.type = "button";
    remove.addEventListener("click", async () => {
      if (!window.confirm("Permanently delete this photograph?")) return;
      try {
        await api(`/api/photos/${photo.id}`, { method: "DELETE", body: {} });
        await loadGallery();
        showToast("Photograph deleted.");
      } catch (error) { showToast(error.message, true); }
    });
    actions.append(edit, featured, remove);
    meta.append(category, albumSelect, actions);
    card.append(image, meta);
    grid.append(card);
  });
}
$("#gallery-album-filter").addEventListener("change", async () => {
  try { renderPhotos(await api("/api/photos")); } catch (error) { showToast(error.message, true); }
});
$("#album-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const values = new FormData(form);
  const name = String(values.get("name") || "").trim();
  if (form.elements.namedItem("delivered").checked && !values.get("clientId")) return showToast("Choose a client before delivering a private gallery.", true);
  try {
    await api("/api/albums", { method: "POST", body: { name, clientId: values.get("clientId") || null, delivered: form.elements.namedItem("delivered").checked } });
    form.reset();
    await loadGallery();
    showToast("Album created.");
  } catch (error) { showToast(error.message, true); }
});
$("#upload-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const files = $("#photo-files").files;
  if (files.length > 10) return setMessage($("#upload-message"), "Choose up to 10 photographs per upload.", true);
  const formData = new FormData(form);
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  setMessage($("#upload-message"), "Uploading photographs securely…");
  try {
    await api("/api/gallery/uploads", { method: "POST", body: formData });
    form.reset();
    await loadGallery();
    setMessage($("#upload-message"), "Photographs uploaded.");
  } catch (error) { setMessage($("#upload-message"), error.message, true); }
  finally { button.disabled = false; }
});

async function loadServices() {
  services = await api("/api/services");
  renderServices();
}
function renderServices() {
  const list = $("#admin-service-list");
  list.replaceChildren();
  services.forEach((service) => {
    const card = make("article", "admin-service-card");
    const head = make("div", "service-card-head");
    const title = make("h2", "", service.name);
    const toggleLabel = make("label", "service-toggle");
    const toggle = document.createElement("input");
    toggle.type = "checkbox"; toggle.checked = service.active;
    toggle.setAttribute("aria-label", `Activate ${service.name}`);
    toggle.addEventListener("change", async () => {
      try {
        await api(`/api/services/${service.id}`, { method: "PATCH", body: { active: toggle.checked } });
        showToast(toggle.checked ? "Service activated." : "Service hidden from new bookings.");
      } catch (error) { toggle.checked = !toggle.checked; showToast(error.message, true); }
    });
    toggleLabel.append(toggle, document.createTextNode(service.active ? "Active" : "Hidden"));
    head.append(title, toggleLabel);
    const fields = make("div", "service-card-fields");
    const name = inputField("name", "text", service.name, { required: true, maxLength: 120 });
    const price = inputField("price", "number", service.price.toFixed(2), { required: true, min: 0, step: 0.01 });
    const description = inputField("description", "textarea", service.description, { required: true, maxLength: 1000 });
    const deliverables = inputField("deliverables", "textarea", service.deliverables.join("\n"), { required: true });
    fields.append(fieldLabel("Service name", name), fieldLabel("Price (USD)", price), fieldLabel("Description", description), fieldLabel("Deliverables (one per line)", deliverables));
    const actions = make("div", "service-card-actions");
    const save = make("button", "admin-button admin-button-outline", "Save changes");
    save.type = "button";
    if (!hasPermission("services:manage")) {
      [toggle, name, price, description, deliverables, save].forEach((control) => { control.disabled = true; });
    }
    save.addEventListener("click", async () => {
      const normalizedDeliverables = deliverables.value.split("\n").map((item) => item.trim()).filter(Boolean);
      if (!name.value.trim() || !description.value.trim() || !normalizedDeliverables.length || !Number.isFinite(Number(price.value)) || Number(price.value) < 0) return showToast("Check the service name, price, description, and deliverables.", true);
      save.disabled = true;
      try {
        await api(`/api/services/${service.id}`, { method: "PATCH", body: { name: name.value, price: Number(price.value), description: description.value, deliverables: normalizedDeliverables } });
        await loadServices();
        showToast("Service details updated.");
      } catch (error) { showToast(error.message, true); }
      finally { save.disabled = false; }
    });
    actions.append(save);
    card.append(head, fields, actions);
    list.append(card);
  });
}
$("#add-service").addEventListener("click", () => {
  const { form, actions } = makeForm("Create service");
  const name = inputField("name", "text", "", { required: true, maxLength: 120, placeholder: "Portrait session" });
  const category = inputField("category", "text", "", { required: true, maxLength: 60, placeholder: "Portraits" });
  const price = inputField("price", "number", "0", { required: true, min: 0, step: 0.01 });
  const description = inputField("description", "textarea", "", { required: true, maxLength: 1000 });
  const deliverables = inputField("deliverables", "textarea", "", { required: true, placeholder: "One deliverable per line" });
  form.insertBefore(fieldLabel("Service name", name), actions);
  const pair = make("div", "form-pair");
  pair.append(fieldLabel("Category", category), fieldLabel("Starting price (USD)", price));
  form.insertBefore(pair, actions);
  form.insertBefore(fieldLabel("Description", description), actions);
  form.insertBefore(fieldLabel("Deliverables (one per line)", deliverables), actions);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      await api("/api/services", { method: "POST", body: { name: name.value, category: category.value, price: Number(price.value), description: description.value, deliverables: deliverables.value.split("\n").map((item) => item.trim()).filter(Boolean) } });
      dialog.close();
      await loadServices();
      showToast("Service created.");
    } catch (error) { showToast(error.message, true); }
  });
  setDialog("Create a service", "Add a new photography collection and starting price.", form);
});

async function loadTestimonials() {
  const status = encodeURIComponent($("#testimonial-filter").value);
  const rows = await api(`/api/testimonials?status=${status}`);
  renderTestimonials(rows);
}
function renderTestimonials(rows) {
  const list = $("#admin-testimonial-list");
  list.replaceChildren();
  $("#testimonials-empty").hidden = rows.length > 0;
  rows.forEach((item) => {
    const card = make("article", "admin-testimonial-card");
    const head = make("div", "testimonial-card-head");
    const author = document.createElement("div");
    author.append(make("strong", "", item.author), make("small", "", ` · ${item.context || "Client testimonial"}`));
    head.append(author, statusBadge(item.status));
    const quote = document.createElement("blockquote");
    quote.textContent = `“${item.quote}”`;
    const rating = make("small", "admin-testimonial-rating", `${"★".repeat(item.rating)}${"☆".repeat(5 - item.rating)}`);
    const actions = make("div", "testimonial-actions");
    [["publish", "Publish"], ["hide", "Hide"], ["pending", "Needs review"]].forEach(([status, label]) => {
      const button = make("button", "", label);
      button.type = "button";
      button.dataset.action = status === "publish" ? "publish" : status;
      button.addEventListener("click", async () => {
        try {
          await api(`/api/testimonials/${item.id}`, { method: "PATCH", body: { status: status === "publish" ? "published" : status } });
          await loadTestimonials();
          showToast(`Testimonial ${status === "publish" ? "published" : status === "pending" ? "returned to review" : "hidden"}.`);
        } catch (error) { showToast(error.message, true); }
      });
      actions.append(button);
    });
    const remove = make("button", "", "Delete");
    remove.type = "button"; remove.dataset.action = "delete";
    remove.addEventListener("click", async () => {
      if (!window.confirm("Permanently delete this testimonial?")) return;
      try {
        await api(`/api/testimonials/${item.id}`, { method: "DELETE", body: {} });
        await loadTestimonials();
        showToast("Testimonial deleted.");
      } catch (error) { showToast(error.message, true); }
    });
    actions.append(remove);
    card.append(head, quote, rating, actions);
    list.append(card);
  });
}
$("#testimonial-filter").addEventListener("change", loadTestimonials);
$("#add-testimonial").addEventListener("click", () => {
  const { form, actions } = makeForm("Add for review");
  const author = inputField("author", "text", "", { required: true, maxLength: 120 });
  const context = inputField("context", "text", "", { maxLength: 160, placeholder: "Wedding · Hudson Valley" });
  const quote = inputField("quote", "textarea", "", { required: true, maxLength: 1200 });
  const rating = selectField("rating", "5", [["5", "5 stars"], ["4", "4 stars"], ["3", "3 stars"], ["2", "2 stars"], ["1", "1 star"]]);
  form.insertBefore(fieldLabel("Client name", author), actions);
  form.insertBefore(fieldLabel("Session", context), actions);
  form.insertBefore(fieldLabel("Testimonial", quote), actions);
  form.insertBefore(fieldLabel("Rating", rating), actions);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      await api("/api/testimonials", { method: "POST", body: { author: author.value, context: context.value, quote: quote.value, rating: Number(rating.value) } });
      dialog.close();
      await loadTestimonials();
      showToast("Testimonial added to the review queue.");
    } catch (error) { showToast(error.message, true); }
  });
  setDialog("Add a client testimonial", "New reviews are private until an administrator publishes them.", form);
});

function integrationStatusLabel(status) {
  const labels = {
    active: "Active",
    "development-log": "Development log only",
    disabled: "Disabled",
    "needs-configuration": "Needs configuration",
    "adapter-pending": "Adapter pending — blocked",
    "invalid-configuration": "Invalid configuration",
    "unsupported-provider": "Unsupported provider",
    "direct-link": "Direct contact link",
    "search-link": "Search links active"
  };
  return labels[status] || "Unavailable";
}
function renderIntegrationStatuses(rows) {
  const grid = $("#integration-status-grid");
  grid.replaceChildren();
  rows.forEach((integration) => {
    const card = make("article", "integration-card");
    const heading = make("div", "integration-card-heading");
    heading.append(make("h3", "", integration.name));
    const badge = make("span", `integration-badge ${integration.status}`, integrationStatusLabel(integration.status));
    heading.append(badge);
    card.append(heading);
    if (integration.mode) {
      const modeLabel = integration.mode === "sandbox"
        ? "SANDBOX · TEST MODE"
        : integration.mode === "live"
          ? "LIVE · REAL PAYMENTS"
          : integration.mode.toUpperCase();
      card.append(make("p", "integration-mode", modeLabel));
    }
    card.append(make("p", "integration-description", integration.message));
    if (integration.optimization) card.append(make("p", "integration-description", integration.optimization));
    if (integration.requiredEnv.length) {
      const variables = make("div", "integration-env-list");
      variables.append(make("span", "", "Environment variables"));
      integration.requiredEnv.forEach((name) => variables.append(make("code", "", name)));
      card.append(variables);
    }
    grid.append(card);
  });
  if (!rows.length) grid.append(make("p", "empty-state", "No integration providers are available."));
}
function renderPaymentTransactions(rows) {
  const body = $("#payment-transactions");
  body.replaceChildren();
  $("#payments-empty").hidden = rows.length > 0;
  rows.forEach((transaction) => {
    const row = document.createElement("tr");
    row.append(makeCell(transaction.provider), makeCell(transaction.environment.toUpperCase()), makeCell(transaction.reference, transaction.provider_reference), makeCell(
      new Intl.NumberFormat(undefined, { style: "currency", currency: transaction.currency }).format(transaction.amount_cents / 100)
    ));
    row.append(makeCell(transaction.status));
    row.append(makeCell(new Date(transaction.updated_at).toLocaleString()));
    body.append(row);
  });
}
async function loadIntegrationSettings() {
  const [integrationStatuses, transactions] = await Promise.all([
    api("/api/integrations"),
    api("/api/payment-transactions")
  ]);
  renderIntegrationStatuses(integrationStatuses);
  renderPaymentTransactions(transactions);
}
$("#refresh-integrations").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    await loadIntegrationSettings();
    showToast("Integration status refreshed.");
  } catch (error) {
    showToast(error.message, true);
  } finally {
    button.disabled = false;
  }
});
async function loadSettings() {
  const settings = await api("/api/settings");
  const form = $("#settings-form");
  const brandName = settings.brandName === "Your Studio"
    ? (window.STUDIO_CONFIG?.brandName || settings.brandName)
    : settings.brandName;
  Object.entries({ ...settings, brandName }).forEach(([key, value]) => {
    if (form.elements.namedItem(key)) form.elements.namedItem(key).value = value;
  });
  setMessage($("#settings-message"), "");
  await loadIntegrationSettings();
}
$("#settings-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  setMessage($("#settings-message"), "Saving your settings…");
  try {
    const values = Object.fromEntries(new FormData(form));
    await api("/api/settings", { method: "PUT", body: values });
    setMessage($("#settings-message"), "Settings saved. Your public website will reflect the changes on its next visit.");
  } catch (error) { setMessage($("#settings-message"), error.message, true); }
  finally { button.disabled = false; }
});

async function checkExistingSession() {
  try {
    const session = await api("/api/auth/me");
    if (session.authenticated) setSession(session.user, session.csrfToken, session.permissions);
  } catch (error) {
    if (!error.message.includes("Sign in") && !error.message.includes("expired")) {
      setMessage(loginMessage, error.message, true);
    }
  }
}
checkExistingSession();
