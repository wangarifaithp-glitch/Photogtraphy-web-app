const http = require("node:http");
const path = require("node:path");
const fs = require("node:fs");
const crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const emailIntegration = require("./integrations/email");
const { getIntegrationStatuses } = require("./integrations/status");
const { createImageStorage } = require("./integrations/image-storage");
const mpesaIntegration = require("./integrations/payments/mpesa");
const paypalIntegration = require("./integrations/payments/paypal");

const ROOT = __dirname;
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, "data"));
const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
const DB_PATH = path.join(DATA_DIR, "studio.sqlite");
const STUDIO_INQUIRY_EMAIL = "Underscorephotos@gmail.com";
const HOST = process.env.HOST || (process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1");
const PORT = Number(process.env.PORT || 3000);
const SESSION_SECRET = process.env.SESSION_SECRET || "";
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const COOKIE_NAME = "studio_session";
const CLIENT_COOKIE_NAME = "studio_client_session";
const PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL || process.env.RENDER_EXTERNAL_URL || `http://${HOST}:${PORT}`;
const MAX_JSON_BYTES = 64 * 1024;
const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
const roles = {
  admin: ["*"],
  editor: ["session:read", "bookings:read", "bookings:update", "clients:read", "gallery:manage", "services:read", "testimonials:moderate"]
};
const publicSettings = {
  brandName: "Your Studio",
  businessEmail: "Underscorephotos@gmail.com",
  businessPhone: "+254 726 709 449",
  businessLocation: "Nairobi, Kenya",
  instagramUrl: "https://www.instagram.com/mng_underscore?evlk=MXYwMmRxd3F2eXB1cw==",
  facebookUrl: "https://www.facebook.com/manasses.nganga.9",
  whatsappUrl: "https://wa.me/254726709449",
  announcement: "Now booking a limited number of 2026 celebrations",
  heroHeadline: "A life, beautifully in focus.",
  heroSubheading: "The kind of photographs that feel like you—only somehow, even more so."
};

function assertEnvironment() {
  if (SESSION_SECRET.length < 32 || /replace|change.?me/i.test(SESSION_SECRET)) throw new Error("Set SESSION_SECRET to a private random value of at least 32 characters.");
  if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) throw new Error("PORT must be a valid TCP port.");
  if (Boolean(process.env.RESEND_API_KEY) !== Boolean(process.env.AUTH_EMAIL_FROM)) throw new Error("Set both RESEND_API_KEY and AUTH_EMAIL_FROM to enable email delivery.");
  let publicUrl;
  try {
    publicUrl = new URL(PUBLIC_BASE_URL);
    if (!["http:", "https:"].includes(publicUrl.protocol) || publicUrl.pathname !== "/" || publicUrl.username || publicUrl.password || publicUrl.search || publicUrl.hash) throw new Error("Invalid public URL.");
  } catch {
    throw new Error("PUBLIC_BASE_URL must be an absolute HTTP or HTTPS origin.");
  }
  if (process.env.NODE_ENV === "production" && (publicUrl.protocol !== "https:" || !emailIntegration.isConfigured())) {
    throw new Error("Production requires HTTPS PUBLIC_BASE_URL, RESEND_API_KEY, and AUTH_EMAIL_FROM.");
  }
  let users;
  try {
    users = JSON.parse(process.env.ADMIN_USERS_JSON || "[]");
  } catch {
    throw new Error("ADMIN_USERS_JSON must be a JSON array of administrator accounts.");
  }
  if (!Array.isArray(users) || users.length === 0) throw new Error("Configure at least one account in ADMIN_USERS_JSON before starting the server.");
  const seen = new Set();
  for (const user of users) {
    if (!user || typeof user.email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email)) throw new Error("Every configured admin user must have a valid email address.");
    if (typeof user.password !== "string" || user.password.length < 14 || /replace-with|change-me/i.test(user.password)) throw new Error(`Use a unique password of at least 14 characters for ${user.email}.`);
    if (!Object.hasOwn(roles, user.role)) throw new Error(`Unsupported role for ${user.email}. Choose admin or editor.`);
    const email = user.email.trim().toLowerCase();
    if (seen.has(email)) throw new Error(`ADMIN_USERS_JSON contains duplicate account ${email}.`);
    seen.add(email);
  }
  return users;
}

const configuredUsers = assertEnvironment();
fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
fs.mkdirSync(UPLOAD_DIR, { recursive: true, mode: 0o700 });
try {
  fs.chmodSync(DATA_DIR, 0o700);
  fs.chmodSync(UPLOAD_DIR, 0o700);
} catch (error) {
  if (process.platform !== "win32") throw error;
}
const imageStorage = createImageStorage({ directory: UPLOAD_DIR });

const db = new DatabaseSync(DB_PATH);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'editor')),
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS clients (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    phone TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS client_accounts (
    client_id TEXT PRIMARY KEY REFERENCES clients(id) ON DELETE CASCADE,
    password_hash TEXT NOT NULL,
    email_verified_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS client_sessions (
    token_hash TEXT PRIMARY KEY,
    client_id TEXT NOT NULL REFERENCES client_accounts(client_id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS client_registration_tokens (
    token_hash TEXT PRIMARY KEY,
    email TEXT NOT NULL COLLATE NOCASE,
    name TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS client_reset_tokens (
    token_hash TEXT PRIMARY KEY,
    client_id TEXT NOT NULL REFERENCES client_accounts(client_id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS bookings (
    id TEXT PRIMARY KEY,
    client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
    service TEXT NOT NULL,
    preferred_date TEXT NOT NULL,
    preferred_time TEXT NOT NULL,
    location TEXT NOT NULL DEFAULT '',
    requirements TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'rejected', 'completed')),
    internal_notes TEXT NOT NULL DEFAULT '',
    amount_cents INTEGER NOT NULL DEFAULT 0 CHECK (amount_cents >= 0),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS payment_transactions (
    id TEXT PRIMARY KEY,
    provider TEXT NOT NULL CHECK (provider IN ('mpesa', 'paypal')),
    reference TEXT NOT NULL UNIQUE,
    provider_reference TEXT NOT NULL DEFAULT '',
    booking_id TEXT REFERENCES bookings(id) ON DELETE SET NULL,
    client_id TEXT REFERENCES clients(id) ON DELETE SET NULL,
    amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
    currency TEXT NOT NULL CHECK (currency GLOB '[A-Z][A-Z][A-Z]'),
    environment TEXT NOT NULL CHECK (environment IN ('sandbox', 'live')),
    status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'failed', 'cancelled', 'refunded')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS albums (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    client_id TEXT REFERENCES clients(id) ON DELETE SET NULL,
    delivered INTEGER NOT NULL DEFAULT 0 CHECK (delivered IN (0, 1)),
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS photos (
    id TEXT PRIMARY KEY,
    file_name TEXT NOT NULL UNIQUE,
    mime_type TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL,
    album_id TEXT REFERENCES albums(id) ON DELETE SET NULL,
    featured INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0, 1)),
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS services (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    description TEXT NOT NULL,
    price_cents INTEGER NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
    deliverables TEXT NOT NULL DEFAULT '[]',
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS testimonials (
    id TEXT PRIMARY KEY,
    author TEXT NOT NULL,
    quote TEXT NOT NULL,
    context TEXT NOT NULL DEFAULT '',
    rating INTEGER NOT NULL DEFAULT 5 CHECK (rating BETWEEN 1 AND 5),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'published', 'hidden')),
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    values_json TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS bookings_status_date ON bookings(status, preferred_date);
  CREATE INDEX IF NOT EXISTS bookings_client ON bookings(client_id);
  CREATE INDEX IF NOT EXISTS payment_transactions_created ON payment_transactions(created_at DESC);
  CREATE INDEX IF NOT EXISTS payment_transactions_booking ON payment_transactions(booking_id);
  CREATE INDEX IF NOT EXISTS photos_album ON photos(album_id);
  CREATE INDEX IF NOT EXISTS client_sessions_expiry ON client_sessions(expires_at);
  CREATE INDEX IF NOT EXISTS client_registration_email ON client_registration_tokens(email);
`);
const albumColumns = new Set(db.prepare("PRAGMA table_info(albums)").all().map((column) => column.name));
if (!albumColumns.has("client_id")) db.exec("ALTER TABLE albums ADD COLUMN client_id TEXT REFERENCES clients(id) ON DELETE SET NULL");
if (!albumColumns.has("delivered")) db.exec("ALTER TABLE albums ADD COLUMN delivered INTEGER NOT NULL DEFAULT 0 CHECK (delivered IN (0, 1))");
try {
  fs.chmodSync(DB_PATH, 0o600);
} catch (error) {
  if (process.platform !== "win32") throw error;
}

const nowISO = () => new Date().toISOString();
const uuid = () => crypto.randomUUID();
const sha256 = (value) => crypto.createHash("sha256").update(value).digest("hex");
const randomToken = () => crypto.randomBytes(32).toString("base64url");
const csrfFor = (token) => crypto.createHmac("sha256", SESSION_SECRET).update(`csrf:${token}`).digest("base64url");
const passwordHash = (password) => {
  const salt = crypto.randomBytes(16);
  return `scrypt$${salt.toString("hex")}$${crypto.scryptSync(password, salt, 64).toString("hex")}`;
};
function passwordMatches(password, storedHash) {
  const [algorithm, saltHex, hashHex] = storedHash.split("$");
  if (algorithm !== "scrypt" || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, "hex"), expected.length);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}
function validPassword(password) {
  return typeof password === "string" && password.length >= 14 && password.length <= 128;
}
const dummyPasswordHash = passwordHash(crypto.randomBytes(24).toString("hex"));

const userByEmail = db.prepare("SELECT id FROM users WHERE email = ?");
const insertUser = db.prepare("INSERT INTO users (id, email, password_hash, role, active, created_at) VALUES (?, ?, ?, ?, 1, ?)");
const updateUser = db.prepare("UPDATE users SET password_hash = ?, role = ?, active = 1 WHERE email = ?");
for (const configured of configuredUsers) {
  const email = configured.email.trim().toLowerCase();
  const existing = userByEmail.get(email);
  if (existing) updateUser.run(passwordHash(configured.password), configured.role, email);
  else insertUser.run(uuid(), email, passwordHash(configured.password), configured.role, nowISO());
}
const configuredEmails = configuredUsers.map((user) => user.email.trim().toLowerCase());
const deactivateUser = db.prepare("UPDATE users SET active = 0 WHERE email = ?");
for (const user of db.prepare("SELECT email FROM users").all()) {
  if (!configuredEmails.includes(user.email.toLowerCase())) deactivateUser.run(user.email);
}
db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(Date.now());
db.prepare("DELETE FROM client_sessions WHERE expires_at <= ?").run(Date.now());
db.prepare("DELETE FROM client_registration_tokens WHERE expires_at <= ?").run(Date.now());
db.prepare("DELETE FROM client_reset_tokens WHERE expires_at <= ?").run(Date.now());

const seedServices = [
  ["wedding", "The Wedding Story", "Weddings", "A thoughtful record of the people, feeling, and small moments of your day.", 480000, ["Up to 8 hours of coverage", "Two photographers", "600+ hand-edited images", "Private online gallery", "Planning & timeline call"]],
  ["portrait", "The Portrait Session", "Portraits", "A relaxed session for the people, the place, and the season you’re in.", 65000, ["Up to 90 minutes", "Location & outfit guidance", "60+ edited images", "Private online gallery"]],
  ["fashion", "Fashion & Editorial", "Fashion", "Artful image-making for thoughtful fashion stories and creative teams.", 180000, ["Creative direction", "Pre-session call", "Edited high-resolution images", "Usage license"]],
  ["events", "Gatherings & Events", "Events", "The energy, detail, and in-between moments of a celebration.", 125000, ["Up to 4 hours", "Edited high-resolution images", "Private online gallery"]],
  ["nature", "Nature & Landscapes", "Nature", "A considered collection of place, light, and natural detail.", 90000, ["Half-day coverage", "Fine-art edited images", "Private online gallery"]],
  ["lifestyle", "Everyday & Lifestyle", "Lifestyle", "Honest, unhurried images of the life you’re making together.", 85000, ["Up to 2 hours", "Location planning", "Edited high-resolution images"]],
  ["commercial", "The Creative Commission", "Commercial", "Custom image-making for small businesses, thoughtful brands, and good ideas.", 180000, ["Pre-production planning", "Creative direction", "Commercial license", "Private online gallery"]],
  ["graduation", "Graduation Portraits", "Graduation", "Mark the end of one chapter and the beginning of the next.", 47500, ["Up to 60 minutes", "One location", "35+ edited portraits", "Private online gallery"]]
];
const serviceInsert = db.prepare("INSERT OR IGNORE INTO services (id, name, category, description, price_cents, deliverables, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)");
for (const [id, name, category, description, price, deliverables] of seedServices) serviceInsert.run(id, name, category, description, price, JSON.stringify(deliverables), nowISO(), nowISO());
db.prepare("INSERT OR IGNORE INTO settings (id, values_json) VALUES (1, ?)").run(JSON.stringify(publicSettings));
const seedTestimonials = [
  ["seed-emma-daniel", "Emma & Daniel", "Looking at our gallery felt like stepping back into the day. Jules caught all the little things we didn’t even realize were happening.", "Wedding · Hudson Valley"],
  ["seed-maya", "Maya R.", "I was so nervous about being in front of the camera. By the end, it felt like spending a really lovely afternoon with a friend.", "Portrait session · Brooklyn"],
  ["seed-olivia-james", "Olivia & James", "From our first call to the album on our coffee table, every detail felt personal. These are photographs we’ll hand down.", "Wedding · Brooklyn"],
  ["seed-rae", "Rae & Co.", "We needed a photographer who could understand our little brand and make the process easy. Jules got it immediately.", "Commercial · New York City"],
  ["seed-parkers", "The Parkers", "We invited Jules to our family home for an afternoon. The pictures are ordinary in the way the best things are: completely ours.", "Family · Catskills"],
  ["seed-camille", "Camille T.", "The whole day was so much fun. We got gorgeous portraits, but my favorite images are the ones where we’re laughing between shots.", "Graduation · New York City"]
];
const seedTestimonial = db.prepare("INSERT OR IGNORE INTO testimonials (id, author, quote, context, rating, status, created_at) VALUES (?, ?, ?, ?, 5, 'published', ?)");
for (const [id, author, quote, context] of seedTestimonials) seedTestimonial.run(id, author, quote, context, nowISO());

const rateLimits = new Map();
function rateLimit(key, limit, windowMs) {
  const currentTime = Date.now();
  let item = rateLimits.get(key);
  if (!item || item.resetAt <= currentTime) item = { count: 0, resetAt: currentTime + windowMs };
  item.count += 1;
  rateLimits.set(key, item);
  if (rateLimits.size > 10000) {
    for (const [entryKey, entry] of rateLimits) if (entry.resetAt <= currentTime) rateLimits.delete(entryKey);
  }
  return item.count <= limit;
}

function sendJSON(response, status, value, headers = {}) {
  const body = JSON.stringify(value);
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Content-Length": Buffer.byteLength(body), "Cache-Control": "no-store", ...headers });
  response.end(body);
}
function sendError(response, status, message) {
  sendJSON(response, status, { error: message });
}
function readBody(request, limit = MAX_JSON_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error("Request body is too large."), { status: 413 }));
        request.resume();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks)));
    request.on("error", reject);
  });
}
async function readJSON(request, limit = MAX_JSON_BYTES) {
  const body = await readBody(request, limit);
  try {
    const parsed = JSON.parse(body.toString("utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Expected a JSON object.");
    return parsed;
  } catch {
    throw Object.assign(new Error("Send a valid JSON object."), { status: 400 });
  }
}
function requestCookies(request) {
  const cookies = new Map();
  for (const part of (request.headers.cookie || "").split(";")) {
    const divider = part.indexOf("=");
    if (divider > 0) cookies.set(part.slice(0, divider).trim(), part.slice(divider + 1).trim());
  }
  return cookies;
}
function sameOrigin(request) {
  const origin = request.headers.origin;
  if (!origin || !request.headers.host) return false;
  try {
    const requestOrigin = new URL(origin);
    const publicOrigin = new URL(PUBLIC_BASE_URL);
    return requestOrigin.origin === publicOrigin.origin && request.headers.host.toLowerCase() === publicOrigin.host.toLowerCase();
  } catch {
    return false;
  }
}
function setSessionCookie(response, token, clear = false, cookieName = COOKIE_NAME) {
  const attributes = [`${cookieName}=${clear ? "" : token}`, "Path=/", "HttpOnly", "SameSite=Strict"];
  if (process.env.NODE_ENV === "production") attributes.push("Secure");
  if (clear) attributes.push("Max-Age=0");
  else attributes.push(`Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`);
  response.setHeader("Set-Cookie", attributes.join("; "));
}
function requirePermission(request, response, permission) {
  const token = requestCookies(request).get(COOKIE_NAME);
  if (!token || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) {
    sendError(response, 401, "Sign in to continue.");
    return null;
  }
  const session = db.prepare(`
    SELECT users.id, users.email, users.role
    FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ? AND sessions.expires_at > ? AND users.active = 1
  `).get(sha256(token), Date.now());
  if (!session) {
    sendError(response, 401, "Your session has expired. Sign in again.");
    return null;
  }
  const allowed = roles[session.role]?.includes("*") || roles[session.role]?.includes(permission);
  if (!allowed) {
    sendError(response, 403, "Your account does not have permission for this action.");
    return null;
  }
  return { ...session, token, csrf: csrfFor(token) };
}
function createClientSession(response, clientId) {
  const token = randomToken();
  const expires = Date.now() + SESSION_TTL_MS;
  db.prepare("INSERT INTO client_sessions (token_hash, client_id, expires_at) VALUES (?, ?, ?)").run(sha256(token), clientId, expires);
  setSessionCookie(response, token, false, CLIENT_COOKIE_NAME);
  return csrfFor(token);
}
function requireClientSession(request, response) {
  const token = requestCookies(request).get(CLIENT_COOKIE_NAME);
  if (!token || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) {
    sendError(response, 401, "Sign in to continue.");
    return null;
  }
  const session = db.prepare(`
    SELECT clients.id, clients.email, clients.name, clients.phone
    FROM client_sessions
    JOIN clients ON clients.id = client_sessions.client_id
    JOIN client_accounts ON client_accounts.client_id = clients.id
    WHERE client_sessions.token_hash = ? AND client_sessions.expires_at > ?
      AND client_accounts.email_verified_at IS NOT NULL
  `).get(sha256(token), Date.now());
  if (!session) {
    sendError(response, 401, "Your client session has expired. Sign in again.");
    return null;
  }
  return { ...session, token, csrf: csrfFor(token) };
}
function requireCSRF(request, response, session) {
  if (!sameOrigin(request)) {
    sendError(response, 403, "This request must come from the studio website.");
    return false;
  }
  const supplied = request.headers["x-csrf-token"] || "";
  const expected = Buffer.from(session.csrf);
  const actual = Buffer.from(supplied);
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
    sendError(response, 403, "The security token is invalid. Refresh the dashboard and try again.");
    return false;
  }
  return true;
}
function requirePublicOrigin(request, response) {
  if (!sameOrigin(request)) {
    sendError(response, 403, "This request must come from the studio website.");
    return false;
  }
  return true;
}
function validEmail(value) {
  return typeof value === "string" && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
function text(value, maxLength, fallback = "") {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : fallback;
}
function validDate(value, allowPast = false) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== value) return false;
  return allowPast || value >= new Date().toISOString().slice(0, 10);
}
function requireFields(fields, response, label = "Fields") {
  if (fields.some((value) => !value)) {
    sendError(response, 400, `${label} are required.`);
    return false;
  }
  return true;
}
function currentSettings() {
  const row = db.prepare("SELECT values_json FROM settings WHERE id = 1").get();
  try {
    return { ...publicSettings, ...JSON.parse(row.values_json) };
  } catch (error) {
    console.error("Could not read website settings.", error);
    throw new Error("Website settings could not be loaded.");
  }
}
function upsertClient(name, email, phone) {
  const clientEmail = email.toLowerCase();
  const current = db.prepare("SELECT id FROM clients WHERE email = ?").get(clientEmail);
  if (current) {
    db.prepare("UPDATE clients SET name = ?, phone = ?, updated_at = ? WHERE id = ?").run(name, phone, nowISO(), current.id);
    return current.id;
  }
  const id = uuid();
  db.prepare("INSERT INTO clients (id, name, email, phone, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)").run(id, name, clientEmail, phone, nowISO(), nowISO());
  return id;
}
function mimeFromUpload(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return { mime: "image/jpeg", extension: "jpg" };
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return { mime: "image/png", extension: "png" };
  if (buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") return { mime: "image/webp", extension: "webp" };
  return null;
}
function safeJSON(row, field, fallback = []) {
  try {
    const parsed = JSON.parse(row[field]);
    return parsed;
  } catch {
    return fallback;
  }
}
const sendService = (row) => ({ ...row, price: row.price_cents / 100, price_cents: undefined, active: Boolean(row.active), deliverables: safeJSON(row, "deliverables") });
const sendPhoto = (row) => ({ ...row, featured: Boolean(row.featured), url: `/media/${encodeURIComponent(row.file_name)}` });

async function handlePublicInquiry(request, response) {
  const address = request.socket.remoteAddress || "unknown";
  if (!rateLimit(`public:${address}`, 12, 60 * 60 * 1000)) return sendError(response, 429, "Too many requests. Please try again later.");
  if (!requirePublicOrigin(request, response)) return;
  const body = await readJSON(request);
  const name = text(body.name, 120);
  const email = text(body.email, 254).toLowerCase();
  const phone = text(body.phone, 40);
  const message = text(body.message, 5000);
  const otherCategoryDescription = text(body.otherCategoryDescription, 1000);
  const kind = body.type === "contact" ? "contact" : "booking";
  if (!name || !validEmail(email) || !message) return sendError(response, 400, "Provide your name, a valid email address, and a message.");
  if (kind === "contact") {
    const clientId = upsertClient(name, email, phone);
    const service = text(body.session, 140) || "General inquiry";
    const subject = text(body.subject, 140) || service;
    const fullMessage = otherCategoryDescription
      ? `${message}\n\nOther category description: ${otherCategoryDescription}`
      : message;
    db.prepare("INSERT INTO messages (id, client_id, subject, message, created_at) VALUES (?, ?, ?, ?, ?)").run(uuid(), clientId, subject, fullMessage, nowISO());
    let studioEmailSent = false;
    let studioEmailFailed = false;
    try {
      studioEmailSent = await emailIntegration.sendEmail({
        to: STUDIO_INQUIRY_EMAIL,
        subject: `New website enquiry: ${subject}`,
        text: `Name: ${name}\nEmail: ${email}\nPhone: ${phone || "Not provided"}\nService: ${service}\nPreferred date: ${text(body.date, 10) || "Not specified"}\n\n${fullMessage}`
      });
    } catch (error) {
      studioEmailFailed = true;
      console.error("Studio enquiry email notification failed:", error.message);
    }
    return sendJSON(response, 201, { received: true, confirmationEmailSent: false, studioEmailSent, studioEmailFailed });
  }
  const service = text(body.session, 140);
  const preferredDate = text(body.date, 10);
  const preferredTime = text(body.time, 80);
  if (!service || !validDate(preferredDate) || !preferredTime) return sendError(response, 400, "Choose a service, a future preferred date, and a preferred time.");
  const activeService = db.prepare("SELECT name FROM services WHERE active = 1 AND (id = ? OR name = ?)").get(service, service);
  if (!activeService) return sendError(response, 400, "Choose an active photography service.");
  const location = text(body.location, 240);
  const clientId = upsertClient(name, email, phone);
  const id = uuid();
  const timestamp = nowISO();
  db.prepare("INSERT INTO bookings (id, client_id, service, preferred_date, preferred_time, location, requirements, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(id, clientId, activeService.name, preferredDate, preferredTime, location, message, timestamp, timestamp);
  let confirmationEmailSent = false;
  let confirmationEmailFailed = false;
  try {
    confirmationEmailSent = await emailIntegration.sendBookingReceipt(email, {
      name, service: activeService.name, date: preferredDate, time: preferredTime, baseUrl: PUBLIC_BASE_URL
    });
  } catch (error) {
    confirmationEmailFailed = true;
    console.error("Booking request confirmation email delivery failed:", error.message);
  }
  sendJSON(response, 201, { received: true, bookingId: id, confirmationEmailSent, confirmationEmailFailed });
}

function parseUploadForm(request, buffer) {
  const contentType = request.headers["content-type"] || "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data;")) throw Object.assign(new Error("Send photographs as multipart form data."), { status: 415 });
  return new Request("http://localhost/upload", { method: "POST", headers: { "content-type": contentType }, body: buffer }).formData();
}

async function handleUpload(request, response, session) {
  if (!requireCSRF(request, response, session)) return;
  imageStorage.ensureOperational();
  const body = await readBody(request, MAX_UPLOAD_BYTES + 128 * 1024);
  const form = await parseUploadForm(request, body);
  const files = form.getAll("photos").filter((file) => file && typeof file.arrayBuffer === "function" && file.size > 0);
  if (!files.length) return sendError(response, 400, "Choose at least one image to upload.");
  if (files.length > 10) return sendError(response, 400, "Upload up to 10 photographs at a time.");
  const description = text(form.get("description"), 300);
  const category = text(form.get("category"), 60);
  const albumId = text(form.get("albumId"), 80) || null;
  if (!requireFields([category], response, "Choose a category")) return;
  if (albumId && !db.prepare("SELECT id FROM albums WHERE id = ?").get(albumId)) return sendError(response, 400, "Choose a valid album.");
  const stored = [];
  for (const file of files) {
    if (file.size > MAX_UPLOAD_BYTES) return sendError(response, 413, "Each photograph must be 12 MB or smaller.");
    const buffer = Buffer.from(await file.arrayBuffer());
    const detected = mimeFromUpload(buffer);
    if (!detected || (file.type && !["image/jpeg", "image/png", "image/webp"].includes(file.type))) return sendError(response, 415, "Only genuine JPEG, PNG, and WebP images are accepted.");
    const fileName = `${uuid()}.${detected.extension}`;
    const preparedImage = imageStorage.prepareImage(buffer);
    imageStorage.store(fileName, preparedImage.bytes);
    const id = uuid();
    db.prepare("INSERT INTO photos (id, file_name, mime_type, description, category, album_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(id, fileName, detected.mime, description, category, albumId, nowISO());
    stored.push({ id, url: `/media/${fileName}`, description, category, album_id: albumId, optimization: preparedImage.status });
  }
  sendJSON(response, 201, { photos: stored });
}

async function routeAPI(request, response, url) {
  const { pathname, searchParams } = url;
  const method = request.method;

  if (pathname === "/api/client/auth/register" && method === "POST") {
    if (!requirePublicOrigin(request, response)) return;
    const address = request.socket.remoteAddress || "unknown";
    if (!rateLimit(`client-register:${address}`, 6, 60 * 60 * 1000)) return sendError(response, 429, "Too many registration requests. Try again later.");
    const body = await readJSON(request);
    const email = text(body.email, 254).toLowerCase();
    const name = text(body.name, 120);
    const phone = text(body.phone, 40);
    if (!name || !validEmail(email)) return sendError(response, 400, "Provide your name and a valid email address.");
    if (!rateLimit(`client-register-email:${email}`, 3, 60 * 60 * 1000)) return sendError(response, 429, "Too many registration requests for this email. Try again later.");
    db.prepare("DELETE FROM client_registration_tokens WHERE expires_at <= ?").run(Date.now());

    const account = db.prepare(`
      SELECT client_accounts.client_id
      FROM client_accounts JOIN clients ON clients.id = client_accounts.client_id
      WHERE clients.email = ? AND client_accounts.email_verified_at IS NOT NULL
    `).get(email);
    let emailText = "If you already have a client account, sign in at this page. If you requested a new account, follow the verification email already sent to this address.";
    let token = "";
    if (!account) {
      token = randomToken();
      db.prepare("DELETE FROM client_registration_tokens WHERE email = ?").run(email);
      db.prepare("INSERT INTO client_registration_tokens (token_hash, email, name, phone, expires_at) VALUES (?, ?, ?, ?, ?)").run(sha256(token), email, name, phone, Date.now() + 24 * 60 * 60 * 1000);
    }
    try {
      if (token) await emailIntegration.sendVerificationEmail(email, { name, token, baseUrl: PUBLIC_BASE_URL });
      else await emailIntegration.sendEmail({ to: email, subject: "Your photography studio account", text: emailText });
    } catch (error) {
      if (token) db.prepare("DELETE FROM client_registration_tokens WHERE token_hash = ?").run(sha256(token));
      console.error("Client registration email delivery failed:", error.message);
      return sendError(response, 503, "Verification email could not be sent. Please try again later.");
    }
    return sendJSON(response, 202, { message: "If an account can be created for this address, a verification email will be sent." });
  }
  if (pathname === "/api/client/auth/verify" && method === "POST") {
    if (!requirePublicOrigin(request, response)) return;
    const body = await readJSON(request);
    const token = text(body.token, 100);
    const password = body.password;
    if (!/^[A-Za-z0-9_-]{40,60}$/.test(token) || !validPassword(password)) return sendError(response, 400, "Use a valid email link and a password of at least 14 characters.");
    const pending = db.prepare("SELECT email, name, phone FROM client_registration_tokens WHERE token_hash = ? AND expires_at > ?").get(sha256(token), Date.now());
    if (!pending) return sendError(response, 400, "That verification link is invalid or has expired. Request a new one.");
    const existing = db.prepare("SELECT client_id FROM client_accounts JOIN clients ON clients.id = client_accounts.client_id WHERE clients.email = ?").get(pending.email);
    if (existing) {
      db.prepare("DELETE FROM client_registration_tokens WHERE email = ?").run(pending.email);
      return sendError(response, 409, "A verified client account already exists. Sign in or reset its password.");
    }
    let client = db.prepare("SELECT id FROM clients WHERE email = ?").get(pending.email);
    if (!client) {
      const clientId = uuid();
      const timestamp = nowISO();
      db.prepare("INSERT INTO clients (id, name, email, phone, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)").run(clientId, pending.name, pending.email, pending.phone, timestamp, timestamp);
      client = { id: clientId };
    }
    const timestamp = nowISO();
    db.prepare("INSERT INTO client_accounts (client_id, password_hash, email_verified_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?)").run(client.id, passwordHash(password), timestamp, timestamp, timestamp);
    db.prepare("DELETE FROM client_registration_tokens WHERE email = ?").run(pending.email);
    const csrfToken = createClientSession(response, client.id);
    const user = db.prepare("SELECT id, name, email, phone FROM clients WHERE id = ?").get(client.id);
    return sendJSON(response, 201, { user, csrfToken });
  }
  if (pathname === "/api/client/auth/login" && method === "POST") {
    if (!requirePublicOrigin(request, response)) return;
    const address = request.socket.remoteAddress || "unknown";
    const body = await readJSON(request);
    const email = text(body.email, 254).toLowerCase();
    const password = typeof body.password === "string" ? body.password : "";
    const key = `client-login:${address}:${email}`;
    if (!rateLimit(key, 8, 15 * 60 * 1000)) return sendError(response, 429, "Too many sign-in attempts. Try again in 15 minutes.");
    const account = db.prepare(`
      SELECT clients.id, clients.email, clients.name, clients.phone, client_accounts.password_hash
      FROM client_accounts JOIN clients ON clients.id = client_accounts.client_id
      WHERE clients.email = ? AND client_accounts.email_verified_at IS NOT NULL
    `).get(email);
    const matches = password.length <= 1024 && passwordMatches(password, account?.password_hash || dummyPasswordHash);
    if (!account || !matches) return sendError(response, 401, "Email or password is incorrect.");
    rateLimits.delete(key);
    const csrfToken = createClientSession(response, account.id);
    return sendJSON(response, 200, { user: { id: account.id, name: account.name, email: account.email, phone: account.phone }, csrfToken });
  }
  if (pathname === "/api/client/auth/me" && method === "GET") {
    const token = requestCookies(request).get(CLIENT_COOKIE_NAME);
    if (!token || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) return sendJSON(response, 200, { authenticated: false });
    const session = requireClientSession(request, response);
    if (!session) return;
    return sendJSON(response, 200, { authenticated: true, user: { id: session.id, name: session.name, email: session.email, phone: session.phone }, csrfToken: session.csrf });
  }
  if (pathname === "/api/client/auth/logout" && method === "POST") {
    const session = requireClientSession(request, response);
    if (!session || !requireCSRF(request, response, session)) return;
    db.prepare("DELETE FROM client_sessions WHERE token_hash = ?").run(sha256(session.token));
    setSessionCookie(response, "", true, CLIENT_COOKIE_NAME);
    return sendJSON(response, 200, { signedOut: true });
  }
  if (pathname === "/api/client/auth/forgot-password" && method === "POST") {
    if (!requirePublicOrigin(request, response)) return;
    const address = request.socket.remoteAddress || "unknown";
    if (!rateLimit(`client-reset:${address}`, 10, 60 * 60 * 1000)) return sendError(response, 429, "Too many reset requests. Try again later.");
    const body = await readJSON(request);
    const email = text(body.email, 254).toLowerCase();
    if (!validEmail(email)) return sendError(response, 400, "Provide a valid email address.");
    if (!rateLimit(`client-reset-email:${email}`, 3, 60 * 60 * 1000)) return sendError(response, 429, "Too many reset requests for this email. Try again later.");
    db.prepare("DELETE FROM client_reset_tokens WHERE expires_at <= ?").run(Date.now());
    const account = db.prepare(`
      SELECT clients.id FROM client_accounts JOIN clients ON clients.id = client_accounts.client_id
      WHERE clients.email = ? AND client_accounts.email_verified_at IS NOT NULL
    `).get(email);
    const resetText = "If this email has a client account, sign in or request another password reset from the account page. If not, no action is needed.";
    let token = "";
    if (account) {
      token = randomToken();
      db.prepare("DELETE FROM client_reset_tokens WHERE client_id = ?").run(account.id);
      db.prepare("INSERT INTO client_reset_tokens (token_hash, client_id, expires_at) VALUES (?, ?, ?)").run(sha256(token), account.id, Date.now() + 30 * 60 * 1000);
    }
    try {
      if (token) await emailIntegration.sendPasswordResetEmail(email, { token, baseUrl: PUBLIC_BASE_URL });
      else await emailIntegration.sendEmail({ to: email, subject: "Reset your photography studio password", text: resetText });
    } catch (error) {
      if (token) db.prepare("DELETE FROM client_reset_tokens WHERE token_hash = ?").run(sha256(token));
      console.error("Client password reset email delivery failed:", error.message);
      return sendError(response, 503, "Reset email could not be sent. Please try again later.");
    }
    return sendJSON(response, 202, { message: "If a client account matches that email, password reset instructions will be sent." });
  }
  if (pathname === "/api/client/auth/reset-password" && method === "POST") {
    if (!requirePublicOrigin(request, response)) return;
    const body = await readJSON(request);
    const token = text(body.token, 100);
    const password = body.password;
    if (!/^[A-Za-z0-9_-]{40,60}$/.test(token) || !validPassword(password)) return sendError(response, 400, "Use a valid reset link and a password of at least 14 characters.");
    const reset = db.prepare("SELECT client_id FROM client_reset_tokens WHERE token_hash = ? AND expires_at > ?").get(sha256(token), Date.now());
    if (!reset) return sendError(response, 400, "That reset link is invalid or has expired. Request a new one.");
    db.prepare("UPDATE client_accounts SET password_hash = ?, updated_at = ? WHERE client_id = ?").run(passwordHash(password), nowISO(), reset.client_id);
    db.prepare("DELETE FROM client_reset_tokens WHERE client_id = ?").run(reset.client_id);
    db.prepare("DELETE FROM client_sessions WHERE client_id = ?").run(reset.client_id);
    setSessionCookie(response, "", true, CLIENT_COOKIE_NAME);
    return sendJSON(response, 200, { passwordReset: true });
  }
  if (pathname === "/api/client/profile" && method === "GET") {
    const session = requireClientSession(request, response);
    if (!session) return;
    return sendJSON(response, 200, { name: session.name, email: session.email, phone: session.phone });
  }
  if (pathname === "/api/client/profile" && method === "PATCH") {
    const session = requireClientSession(request, response);
    if (!session || !requireCSRF(request, response, session)) return;
    const body = await readJSON(request);
    const name = text(body.name, 120);
    const phone = text(body.phone, 40);
    if (!name) return sendError(response, 400, "Your name is required.");
    db.prepare("UPDATE clients SET name = ?, phone = ?, updated_at = ? WHERE id = ?").run(name, phone, nowISO(), session.id);
    return sendJSON(response, 200, { name, email: session.email, phone });
  }
  if (pathname === "/api/client/bookings" && method === "GET") {
    const session = requireClientSession(request, response);
    if (!session) return;
    return sendJSON(response, 200, db.prepare(`
      SELECT id, service, preferred_date, preferred_time, location, requirements, status, amount_cents, created_at
      FROM bookings WHERE client_id = ? ORDER BY preferred_date DESC, created_at DESC
    `).all(session.id));
  }
  const paymentIntentMatch = pathname.match(/^\/api\/client\/bookings\/([0-9a-f-]{36})\/payments\/(mpesa-stk-push|paypal-checkout)$/);
  if (paymentIntentMatch && method === "POST") {
    const session = requireClientSession(request, response);
    if (!session || !requireCSRF(request, response, session)) return;
    const booking = db.prepare(`
      SELECT id, service, preferred_date, preferred_time, amount_cents, status
      FROM bookings WHERE id = ? AND client_id = ?
    `).get(paymentIntentMatch[1], session.id);
    if (!booking) return sendError(response, 404, "Booking not found.");
    if (booking.status !== "confirmed") return sendError(response, 409, "Payments are only available for confirmed appointments.");
    if (booking.amount_cents <= 0) return sendError(response, 400, "The studio has not set an amount for this appointment.");
    const body = await readJSON(request);
    const paymentRequest = {
      booking,
      client: { id: session.id, name: session.name, email: session.email },
      phone: text(body.phone || session.phone, 40)
    };
    if (paymentIntentMatch[2] === "mpesa-stk-push") {
      const result = await mpesaIntegration.initiateStkPush(paymentRequest);
      return sendJSON(response, 201, result);
    }
    const result = await paypalIntegration.createCheckout(paymentRequest);
    return sendJSON(response, 201, result);
  }
  if (pathname === "/api/client/payment-transactions" && method === "GET") {
    const session = requireClientSession(request, response);
    if (!session) return;
    return sendJSON(response, 200, db.prepare(`
      SELECT provider, reference, provider_reference, booking_id, amount_cents, currency, environment, status, created_at, updated_at
      FROM payment_transactions WHERE client_id = ?
      ORDER BY created_at DESC LIMIT 200
    `).all(session.id));
  }
  if (pathname === "/api/client/galleries" && method === "GET") {
    const session = requireClientSession(request, response);
    if (!session) return;
    return sendJSON(response, 200, db.prepare(`
      SELECT albums.id, albums.name, albums.description, albums.created_at, COUNT(photos.id) AS photo_count
      FROM albums LEFT JOIN photos ON photos.album_id = albums.id
      WHERE albums.client_id = ? AND albums.delivered = 1
      GROUP BY albums.id ORDER BY albums.created_at DESC
    `).all(session.id));
  }
  const clientGalleryMatch = pathname.match(/^\/api\/client\/galleries\/([0-9a-f-]{36})\/photos$/);
  if (clientGalleryMatch && method === "GET") {
    const session = requireClientSession(request, response);
    if (!session) return;
    const album = db.prepare("SELECT id FROM albums WHERE id = ? AND client_id = ? AND delivered = 1").get(clientGalleryMatch[1], session.id);
    if (!album) return sendError(response, 404, "Gallery not found.");
    const photos = db.prepare("SELECT id, file_name, description, category, mime_type FROM photos WHERE album_id = ? ORDER BY created_at").all(album.id);
    return sendJSON(response, 200, photos.map((photo) => ({ id: photo.id, description: photo.description, category: photo.category, mime_type: photo.mime_type, url: `/media/${encodeURIComponent(photo.file_name)}` })));
  }

  if (pathname === "/api/auth/login" && method === "POST") {
    if (!sameOrigin(request)) return sendError(response, 403, "Sign in from the studio website.");
    const address = request.socket.remoteAddress || "unknown";
    const body = await readJSON(request);
    const email = text(body.email, 254).toLowerCase();
    const password = typeof body.password === "string" ? body.password : "";
    const key = `login:${address}:${email}`;
    if (!rateLimit(key, 8, 15 * 60 * 1000)) return sendError(response, 429, "Too many sign-in attempts. Try again in 15 minutes.");
    const account = db.prepare("SELECT id, email, password_hash, role, active FROM users WHERE email = ?").get(email);
    const hash = account ? account.password_hash : dummyPasswordHash;
    const matches = password.length <= 1024 && passwordMatches(password, hash);
    if (!account || !account.active || !matches) return sendError(response, 401, "Email or password is incorrect.");
    rateLimits.delete(key);
    const token = randomToken();
    const expires = Date.now() + SESSION_TTL_MS;
    db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(sha256(token), account.id, expires);
    setSessionCookie(response, token);
    return sendJSON(response, 200, { user: { email: account.email, role: account.role }, csrfToken: csrfFor(token), permissions: roles[account.role] });
  }
  if (pathname === "/api/auth/me" && method === "GET") {
    const token = requestCookies(request).get(COOKIE_NAME);
    if (!token || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) return sendJSON(response, 200, { authenticated: false });
    const session = requirePermission(request, response, "session:read");
    if (!session) return;
    return sendJSON(response, 200, { authenticated: true, user: { email: session.email, role: session.role }, csrfToken: session.csrf, permissions: roles[session.role] });
  }
  if (pathname === "/api/auth/logout" && method === "POST") {
    const session = requirePermission(request, response, "session:read");
    if (!session || !requireCSRF(request, response, session)) return;
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256(session.token));
    setSessionCookie(response, "", true);
    return sendJSON(response, 200, { signedOut: true });
  }
  if (pathname === "/api/public/inquiries" && method === "POST") return handlePublicInquiry(request, response);
  if (pathname === "/api/public/settings" && method === "GET") return sendJSON(response, 200, currentSettings());
  if (pathname === "/api/public/services" && method === "GET") {
    return sendJSON(response, 200, db.prepare("SELECT id, name, category, description, price_cents, deliverables FROM services WHERE active = 1 ORDER BY category, name").all().map(sendService));
  }
  if (pathname === "/api/public/photos" && method === "GET") {
    const photos = db.prepare("SELECT photos.id, photos.mime_type, photos.description, photos.category, photos.featured, photos.file_name FROM photos LEFT JOIN albums ON albums.id = photos.album_id WHERE albums.client_id IS NULL ORDER BY photos.featured DESC, photos.created_at DESC LIMIT 300").all();
    return sendJSON(response, 200, photos.map((photo) => ({ id: photo.id, alt: photo.description || `${photo.category} photograph`, title: photo.description || photo.category, category: photo.category, featured: Boolean(photo.featured), url: `/media/${encodeURIComponent(photo.file_name)}` })));
  }
  if (pathname === "/api/public/testimonials" && method === "GET") {
    return sendJSON(response, 200, db.prepare("SELECT id, author, quote, context, rating FROM testimonials WHERE status = 'published' ORDER BY created_at DESC LIMIT 50").all());
  }

  const overviewMatch = pathname === "/api/dashboard/overview" && method === "GET";
  if (overviewMatch) {
    const session = requirePermission(request, response, "bookings:read");
    if (!session) return;
    const counts = db.prepare(`
      SELECT COUNT(*) AS total,
        SUM(status = 'pending') AS pending,
        SUM(status = 'confirmed') AS confirmed,
        SUM(status = 'completed') AS completed
      FROM bookings
    `).get();
    const clients = db.prepare("SELECT COUNT(*) AS total FROM clients").get().total;
    const revenue = db.prepare("SELECT COALESCE(SUM(amount_cents), 0) AS total FROM bookings WHERE status IN ('confirmed', 'completed')").get().total;
    const monthly = db.prepare(`
      SELECT substr(preferred_date, 1, 7) AS month, COUNT(*) AS bookings,
        COALESCE(SUM(CASE WHEN status IN ('confirmed', 'completed') THEN amount_cents ELSE 0 END), 0) AS revenue_cents
      FROM bookings
      WHERE preferred_date >= date('now', 'start of month', '-5 months')
      GROUP BY month ORDER BY month
    `).all();
    return sendJSON(response, 200, { bookings: { total: counts.total, pending: counts.pending || 0, confirmed: counts.confirmed || 0, completed: counts.completed || 0 }, clients, revenueCents: revenue, monthly });
  }

  if (pathname === "/api/bookings" && method === "GET") {
    const session = requirePermission(request, response, "bookings:read");
    if (!session) return;
    const status = text(searchParams.get("status"), 20);
    const search = `%${text(searchParams.get("search"), 120).replace(/[%_]/g, "\\$&")}%`;
    const rows = db.prepare(`
      SELECT bookings.id, bookings.service, bookings.preferred_date, bookings.preferred_time,
        bookings.location, bookings.requirements, bookings.status, bookings.internal_notes,
        bookings.amount_cents, bookings.created_at, bookings.updated_at,
        clients.id AS client_id, clients.name AS client_name, clients.email AS client_email, clients.phone AS client_phone
      FROM bookings JOIN clients ON clients.id = bookings.client_id
      WHERE (? = '' OR bookings.status = ?)
        AND (clients.name LIKE ? ESCAPE '\\' OR clients.email LIKE ? ESCAPE '\\' OR bookings.service LIKE ? ESCAPE '\\')
      ORDER BY CASE bookings.status WHEN 'pending' THEN 0 WHEN 'confirmed' THEN 1 ELSE 2 END, bookings.preferred_date DESC
      LIMIT 500
    `).all(status, status, search, search, search);
    return sendJSON(response, 200, rows);
  }
  const bookingMatch = pathname.match(/^\/api\/bookings\/([0-9a-f-]{36})$/);
  if (bookingMatch && method === "PATCH") {
    const session = requirePermission(request, response, "bookings:update");
    if (!session || !requireCSRF(request, response, session)) return;
    const existing = db.prepare(`
      SELECT bookings.id, bookings.service, bookings.status, bookings.preferred_date,
        bookings.preferred_time, clients.name AS client_name, clients.email AS client_email
      FROM bookings JOIN clients ON clients.id = bookings.client_id
      WHERE bookings.id = ?
    `).get(bookingMatch[1]);
    if (!existing) return sendError(response, 404, "Booking not found.");
    const body = await readJSON(request);
    const updates = [];
    const values = [];
    if (body.status !== undefined) {
      if (!["pending", "confirmed", "rejected", "completed"].includes(body.status)) return sendError(response, 400, "Choose a valid booking status.");
      updates.push("status = ?");
      values.push(body.status);
    }
    if (body.date !== undefined) {
      if (!validDate(body.date, body.status === "completed")) return sendError(response, 400, "Choose a valid future date.");
      updates.push("preferred_date = ?");
      values.push(body.date);
    }
    if (body.time !== undefined) {
      const time = text(body.time, 80);
      if (!time) return sendError(response, 400, "Choose a preferred time.");
      updates.push("preferred_time = ?");
      values.push(time);
    }
    if (body.internal_notes !== undefined) {
      updates.push("internal_notes = ?");
      values.push(text(body.internal_notes, 5000));
    }
    if (body.amount !== undefined) {
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount < 0 || amount > 10000000) return sendError(response, 400, "Enter a valid non-negative amount.");
      updates.push("amount_cents = ?");
      values.push(Math.round(amount * 100));
    }
    if (!updates.length) return sendError(response, 400, "Provide at least one booking update.");
    updates.push("updated_at = ?");
    values.push(nowISO(), bookingMatch[1]);
    db.prepare(`UPDATE bookings SET ${updates.join(", ")} WHERE id = ?`).run(...values);
    const nextStatus = body.status === undefined ? existing.status : body.status;
    const nextDate = body.date === undefined ? existing.preferred_date : body.date;
    const nextTime = body.time === undefined ? existing.preferred_time : text(body.time, 80);
    const clientNotified = nextStatus !== existing.status || nextDate !== existing.preferred_date || nextTime !== existing.preferred_time;
    let notificationEmailSent = false;
    let notificationEmailFailed = false;
    if (clientNotified) {
      try {
        notificationEmailSent = await emailIntegration.sendBookingUpdate(existing.client_email, {
          name: existing.client_name,
          service: existing.service,
          status: nextStatus,
          date: nextDate,
          time: nextTime
        });
      } catch (error) {
        notificationEmailFailed = true;
        console.error("Booking update email delivery failed:", error.message);
      }
    }
    return sendJSON(response, 200, { updated: true, clientNotified, notificationEmailSent, notificationEmailFailed });
  }

  if (pathname === "/api/clients" && method === "GET") {
    const session = requirePermission(request, response, "clients:read");
    if (!session) return;
    const search = `%${text(searchParams.get("search"), 120)}%`;
    const rows = db.prepare(`
      SELECT clients.id, clients.name, clients.email, clients.phone, clients.created_at,
        COUNT(bookings.id) AS booking_count,
        GROUP_CONCAT(bookings.service || ' · ' || bookings.preferred_date, char(10)) AS booking_history
      FROM clients LEFT JOIN bookings ON bookings.client_id = clients.id
      WHERE clients.name LIKE ? OR clients.email LIKE ? OR clients.phone LIKE ?
      GROUP BY clients.id ORDER BY clients.updated_at DESC LIMIT 500
    `).all(search, search, search);
    return sendJSON(response, 200, rows);
  }
  if (pathname === "/api/messages" && method === "GET") {
    const session = requirePermission(request, response, "bookings:read");
    if (!session) return;
    return sendJSON(response, 200, db.prepare(`
      SELECT messages.id, messages.subject, messages.message, messages.created_at,
        clients.name AS client_name, clients.email AS client_email, clients.phone AS client_phone
      FROM messages JOIN clients ON clients.id = messages.client_id
      ORDER BY messages.created_at DESC LIMIT 500
    `).all());
  }
  const clientMatch = pathname.match(/^\/api\/clients\/([0-9a-f-]{36})$/);
  if (clientMatch && method === "PATCH") {
    const session = requirePermission(request, response, "clients:update");
    if (!session || !requireCSRF(request, response, session)) return;
    const body = await readJSON(request);
    const name = text(body.name, 120);
    const email = text(body.email, 254).toLowerCase();
    const phone = text(body.phone, 40);
    if (!name || !validEmail(email)) return sendError(response, 400, "Provide a name and a valid email.");
    try {
      const result = db.prepare("UPDATE clients SET name = ?, email = ?, phone = ?, updated_at = ? WHERE id = ?").run(name, email, phone, nowISO(), clientMatch[1]);
      if (!result.changes) return sendError(response, 404, "Client not found.");
      return sendJSON(response, 200, { updated: true });
    } catch (error) {
      if (String(error.message).includes("UNIQUE")) return sendError(response, 409, "That email address belongs to another client.");
      throw error;
    }
  }

  if (pathname === "/api/services" && method === "GET") {
    const session = requirePermission(request, response, "services:read");
    if (!session) return;
    return sendJSON(response, 200, db.prepare("SELECT * FROM services ORDER BY category, name").all().map(sendService));
  }
  if (pathname === "/api/services" && method === "POST") {
    const session = requirePermission(request, response, "services:manage");
    if (!session || !requireCSRF(request, response, session)) return;
    const body = await readJSON(request);
    const name = text(body.name, 120);
    const category = text(body.category, 60);
    const description = text(body.description, 1000);
    const amount = Number(body.price);
    const deliverables = Array.isArray(body.deliverables) ? body.deliverables.map((item) => text(item, 180)).filter(Boolean).slice(0, 20) : [];
    if (!name || !category || !description || !Number.isFinite(amount) || amount < 0 || !deliverables.length) return sendError(response, 400, "Provide a name, category, description, valid price, and at least one deliverable.");
    const id = uuid();
    db.prepare("INSERT INTO services (id, name, category, description, price_cents, deliverables, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)").run(id, name, category, description, Math.round(amount * 100), JSON.stringify(deliverables), nowISO(), nowISO());
    return sendJSON(response, 201, { id });
  }
  const serviceMatch = pathname.match(/^\/api\/services\/([0-9a-f-]{36})$/);
  if (serviceMatch && method === "PATCH") {
    const session = requirePermission(request, response, "services:manage");
    if (!session || !requireCSRF(request, response, session)) return;
    const body = await readJSON(request);
    const columns = [];
    const values = [];
    for (const [key, column, max] of [["name", "name", 120], ["category", "category", 60], ["description", "description", 1000]]) {
      if (body[key] !== undefined) {
        const value = text(body[key], max);
        if (!value) return sendError(response, 400, `${key} cannot be blank.`);
        columns.push(`${column} = ?`);
        values.push(value);
      }
    }
    if (body.price !== undefined) {
      const amount = Number(body.price);
      if (!Number.isFinite(amount) || amount < 0 || amount > 10000000) return sendError(response, 400, "Enter a valid non-negative price.");
      columns.push("price_cents = ?");
      values.push(Math.round(amount * 100));
    }
    if (body.active !== undefined) {
      if (typeof body.active !== "boolean") return sendError(response, 400, "Active must be true or false.");
      columns.push("active = ?");
      values.push(body.active ? 1 : 0);
    }
    if (body.deliverables !== undefined) {
      if (!Array.isArray(body.deliverables) || !body.deliverables.some((item) => text(item, 180))) return sendError(response, 400, "Add at least one deliverable.");
      columns.push("deliverables = ?");
      values.push(JSON.stringify(body.deliverables.map((item) => text(item, 180)).filter(Boolean).slice(0, 20)));
    }
    if (!columns.length) return sendError(response, 400, "Provide at least one service update.");
    columns.push("updated_at = ?");
    values.push(nowISO(), serviceMatch[1]);
    const result = db.prepare(`UPDATE services SET ${columns.join(", ")} WHERE id = ?`).run(...values);
    if (!result.changes) return sendError(response, 404, "Service not found.");
    return sendJSON(response, 200, { updated: true });
  }

  if (pathname === "/api/albums" && method === "GET") {
    const session = requirePermission(request, response, "gallery:manage");
    if (!session) return;
    const albums = db.prepare(`
      SELECT albums.*, clients.name AS client_name, clients.email AS client_email, COUNT(photos.id) AS photo_count
      FROM albums LEFT JOIN photos ON photos.album_id = albums.id
      LEFT JOIN clients ON clients.id = albums.client_id
      GROUP BY albums.id ORDER BY albums.created_at DESC
    `).all();
    return sendJSON(response, 200, albums.map((album) => ({ ...album, delivered: Boolean(album.delivered) })));
  }
  if (pathname === "/api/albums" && method === "POST") {
    const session = requirePermission(request, response, "gallery:manage");
    if (!session || !requireCSRF(request, response, session)) return;
    const body = await readJSON(request);
    const name = text(body.name, 120);
    const description = text(body.description, 500);
    if (!name) return sendError(response, 400, "Album name is required.");
    if (body.clientId !== undefined && body.clientId !== null && typeof body.clientId !== "string") return sendError(response, 400, "Choose an existing client.");
    if (body.delivered !== undefined && typeof body.delivered !== "boolean") return sendError(response, 400, "Delivered must be true or false.");
    const clientId = body.clientId ? text(body.clientId, 36) : null;
    const delivered = body.delivered === true;
    if (clientId && !db.prepare("SELECT id FROM clients WHERE id = ?").get(clientId)) return sendError(response, 400, "Choose an existing client.");
    if (delivered && !clientId) return sendError(response, 400, "Assign a client before delivering a private gallery.");
    const id = uuid();
    db.prepare("INSERT INTO albums (id, name, description, client_id, delivered, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(id, name, description, clientId, delivered ? 1 : 0, nowISO());
    return sendJSON(response, 201, { id });
  }
  if (pathname === "/api/photos" && method === "GET") {
    const session = requirePermission(request, response, "gallery:manage");
    if (!session) return;
    return sendJSON(response, 200, db.prepare("SELECT * FROM photos ORDER BY featured DESC, created_at DESC LIMIT 500").all().map(sendPhoto));
  }
  if (pathname === "/api/gallery/uploads" && method === "POST") {
    const session = requirePermission(request, response, "gallery:manage");
    if (!session) return;
    return handleUpload(request, response, session);
  }
  const albumMatch = pathname.match(/^\/api\/albums\/([0-9a-f-]{36})$/);
  if (albumMatch && method === "PATCH") {
    const session = requirePermission(request, response, "gallery:manage");
    if (!session || !requireCSRF(request, response, session)) return;
    const body = await readJSON(request);
    const existing = db.prepare("SELECT id, name, description, client_id, delivered FROM albums WHERE id = ?").get(albumMatch[1]);
    if (!existing) return sendError(response, 404, "Album not found.");
    const name = body.name === undefined ? existing.name : text(body.name, 120);
    const description = body.description === undefined ? existing.description : text(body.description, 500);
    if (!name) return sendError(response, 400, "Album name is required.");
    let clientId = existing.client_id;
    if (body.clientId !== undefined) clientId = body.clientId ? text(body.clientId, 36) : null;
    if (body.clientId !== undefined && body.clientId !== null && typeof body.clientId !== "string") return sendError(response, 400, "Choose an existing client.");
    if (clientId && !db.prepare("SELECT id FROM clients WHERE id = ?").get(clientId)) return sendError(response, 400, "Choose an existing client.");
    let delivered = Boolean(existing.delivered);
    if (body.delivered !== undefined) {
      if (typeof body.delivered !== "boolean") return sendError(response, 400, "Delivered must be true or false.");
      delivered = body.delivered;
    }
    if (delivered && !clientId) return sendError(response, 400, "Assign a client before delivering a private gallery.");
    const photoCount = db.prepare("SELECT COUNT(*) AS count FROM photos WHERE album_id = ?").get(albumMatch[1]).count;
    if (existing.client_id && clientId !== existing.client_id && photoCount > 0) return sendError(response, 409, "Move or delete this private gallery’s photographs before changing its client.");
    if (existing.client_id && !clientId && photoCount > 0) return sendError(response, 409, "Move or delete this private gallery’s photographs before making it public.");
    db.prepare("UPDATE albums SET name = ?, description = ?, client_id = ?, delivered = ? WHERE id = ?").run(name, description, clientId, delivered ? 1 : 0, albumMatch[1]);
    return sendJSON(response, 200, { updated: true });
  }
  if (albumMatch && method === "DELETE") {
    const session = requirePermission(request, response, "gallery:manage");
    if (!session || !requireCSRF(request, response, session)) return;
    const album = db.prepare("SELECT client_id FROM albums WHERE id = ?").get(albumMatch[1]);
    if (!album) return sendError(response, 404, "Album not found.");
    if (album.client_id && db.prepare("SELECT id FROM photos WHERE album_id = ? LIMIT 1").get(albumMatch[1])) return sendError(response, 409, "Remove this private gallery’s photographs before deleting it.");
    const result = db.prepare("DELETE FROM albums WHERE id = ?").run(albumMatch[1]);
    if (!result.changes) return sendError(response, 404, "Album not found.");
    return sendJSON(response, 200, { deleted: true });
  }
  const photoMatch = pathname.match(/^\/api\/photos\/([0-9a-f-]{36})$/);
  if (photoMatch && method === "PATCH") {
    const session = requirePermission(request, response, "gallery:manage");
    if (!session || !requireCSRF(request, response, session)) return;
    const body = await readJSON(request);
    const fields = [];
    const values = [];
    if (body.description !== undefined) { fields.push("description = ?"); values.push(text(body.description, 300)); }
    if (body.category !== undefined) {
      const category = text(body.category, 60);
      if (!category) return sendError(response, 400, "Category cannot be blank.");
      fields.push("category = ?");
      values.push(category);
    }
    if (body.albumId !== undefined) {
      if (body.albumId !== null && typeof body.albumId !== "string") return sendError(response, 400, "Choose a valid album.");
      const currentAlbum = db.prepare("SELECT client_id FROM albums WHERE id = (SELECT album_id FROM photos WHERE id = ?)").get(photoMatch[1]);
      const nextAlbumId = body.albumId === null ? null : text(body.albumId, 36);
      const nextAlbum = nextAlbumId ? db.prepare("SELECT id, client_id FROM albums WHERE id = ?").get(nextAlbumId) : null;
      if (nextAlbumId && !nextAlbum) return sendError(response, 400, "Choose a valid album.");
      if (currentAlbum?.client_id && nextAlbum?.client_id !== currentAlbum.client_id) return sendError(response, 409, "Private photographs can only be moved between galleries assigned to the same client.");
      fields.push("album_id = ?");
      values.push(nextAlbumId);
    }
    if (body.featured !== undefined) {
      if (typeof body.featured !== "boolean") return sendError(response, 400, "Featured must be true or false.");
      if (body.featured) db.prepare("UPDATE photos SET featured = 0").run();
      fields.push("featured = ?");
      values.push(body.featured ? 1 : 0);
    }
    if (!fields.length) return sendError(response, 400, "Provide at least one photo update.");
    const result = db.prepare(`UPDATE photos SET ${fields.join(", ")} WHERE id = ?`).run(...values, photoMatch[1]);
    if (!result.changes) return sendError(response, 404, "Photograph not found.");
    return sendJSON(response, 200, { updated: true });
  }
  if (photoMatch && method === "DELETE") {
    const session = requirePermission(request, response, "gallery:manage");
    if (!session || !requireCSRF(request, response, session)) return;
    imageStorage.ensureOperational();
    const photo = db.prepare("SELECT file_name FROM photos WHERE id = ?").get(photoMatch[1]);
    if (!photo) return sendError(response, 404, "Photograph not found.");
    db.prepare("DELETE FROM photos WHERE id = ?").run(photoMatch[1]);
    imageStorage.remove(photo.file_name);
    return sendJSON(response, 200, { deleted: true });
  }

  if (pathname === "/api/testimonials" && method === "GET") {
    const session = requirePermission(request, response, "testimonials:moderate");
    if (!session) return;
    const status = text(searchParams.get("status"), 20);
    return sendJSON(response, 200, db.prepare("SELECT * FROM testimonials WHERE (? = '' OR status = ?) ORDER BY created_at DESC LIMIT 500").all(status, status));
  }
  if (pathname === "/api/testimonials" && method === "POST") {
    const session = requirePermission(request, response, "testimonials:moderate");
    if (!session || !requireCSRF(request, response, session)) return;
    const body = await readJSON(request);
    const author = text(body.author, 120);
    const quote = text(body.quote, 1200);
    const context = text(body.context, 160);
    const rating = Number(body.rating || 5);
    if (!author || !quote || !Number.isInteger(rating) || rating < 1 || rating > 5) return sendError(response, 400, "Provide an author, a quote, and a rating from 1 to 5.");
    const id = uuid();
    db.prepare("INSERT INTO testimonials (id, author, quote, context, rating, status, created_at) VALUES (?, ?, ?, ?, ?, 'pending', ?)").run(id, author, quote, context, rating, nowISO());
    return sendJSON(response, 201, { id });
  }
  const testimonialMatch = pathname.match(/^\/api\/testimonials\/([0-9a-f-]{36})$/);
  if (testimonialMatch && method === "PATCH") {
    const session = requirePermission(request, response, "testimonials:moderate");
    if (!session || !requireCSRF(request, response, session)) return;
    const body = await readJSON(request);
    if (!["pending", "published", "hidden"].includes(body.status)) return sendError(response, 400, "Choose pending, published, or hidden.");
    const result = db.prepare("UPDATE testimonials SET status = ? WHERE id = ?").run(body.status, testimonialMatch[1]);
    if (!result.changes) return sendError(response, 404, "Testimonial not found.");
    return sendJSON(response, 200, { updated: true });
  }
  if (testimonialMatch && method === "DELETE") {
    const session = requirePermission(request, response, "testimonials:moderate");
    if (!session || !requireCSRF(request, response, session)) return;
    const result = db.prepare("DELETE FROM testimonials WHERE id = ?").run(testimonialMatch[1]);
    if (!result.changes) return sendError(response, 404, "Testimonial not found.");
    return sendJSON(response, 200, { deleted: true });
  }

  if (pathname === "/api/settings" && method === "GET") {
    const session = requirePermission(request, response, "settings:manage");
    if (!session) return;
    return sendJSON(response, 200, currentSettings());
  }
  if (pathname === "/api/settings" && method === "PUT") {
    const session = requirePermission(request, response, "settings:manage");
    if (!session || !requireCSRF(request, response, session)) return;
    const body = await readJSON(request);
    const allowed = Object.keys(publicSettings);
    const updated = { ...currentSettings() };
    for (const key of allowed) if (body[key] !== undefined) updated[key] = text(body[key], key === "heroSubheading" ? 350 : 200);
    for (const key of ["businessEmail"]) if (!validEmail(updated[key])) return sendError(response, 400, "Enter a valid business email.");
    for (const key of ["instagramUrl", "facebookUrl", "whatsappUrl"]) {
      try {
        const link = new URL(updated[key]);
        if (!["https:", "http:"].includes(link.protocol)) throw new Error("Invalid URL protocol.");
      } catch {
        return sendError(response, 400, `${key} must be a valid HTTP or HTTPS URL.`);
      }
    }
    db.prepare("UPDATE settings SET values_json = ? WHERE id = 1").run(JSON.stringify(updated));
    return sendJSON(response, 200, updated);
  }
  if (pathname === "/api/integrations" && method === "GET") {
    const session = requirePermission(request, response, "settings:manage");
    if (!session) return;
    return sendJSON(response, 200, getIntegrationStatuses(currentSettings(), imageStorage.getStatus()));
  }
  if (pathname === "/api/payment-transactions" && method === "GET") {
    const session = requirePermission(request, response, "payments:read");
    if (!session) return;
    return sendJSON(response, 200, db.prepare(`
      SELECT id, provider, reference, provider_reference, booking_id, client_id,
        amount_cents, currency, environment, status, created_at, updated_at
      FROM payment_transactions
      ORDER BY created_at DESC LIMIT 500
    `).all());
  }
  if (pathname === "/api/webhooks/mpesa" && method === "POST") {
    return sendError(response, 501, "M-Pesa callback verification is not implemented. No payment state was changed.");
  }
  if (pathname === "/api/webhooks/paypal" && method === "POST") {
    return sendError(response, 501, "PayPal webhook verification is not implemented. No payment state was changed.");
  }

  return sendError(response, 404, "That API route was not found.");
}

function staticFile(request, response, url) {
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return sendError(response, 400, "Invalid URL path.");
  }
  if (pathname === "/") pathname = "/index.html";
  if (pathname.startsWith("/api/") || pathname.startsWith("/media/") || pathname.includes("\0")) return sendError(response, 404, "Not found.");
  const filePath = path.resolve(ROOT, `.${pathname}`);
  const relative = path.relative(ROOT, filePath);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative) || filePath.startsWith(DATA_DIR + path.sep)) return sendError(response, 404, "Not found.");
  const name = path.basename(filePath);
  if (name.startsWith(".") || name === "server.js" || name === "package.json" || name === "package-lock.json" || name === "node_modules") return sendError(response, 404, "Not found.");
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return sendError(response, 404, "Not found.");
  const contentTypes = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".ico": "image/x-icon" };
  const extension = path.extname(filePath).toLowerCase();
  const contentType = contentTypes[extension];
  if (!contentType) return sendError(response, 404, "Not found.");
  const cacheControl = [".html", ".css", ".js"].includes(extension) ? "no-cache" : "public, max-age=3600";
  response.writeHead(200, { "Content-Type": contentType, "Content-Length": fs.statSync(filePath).size, "Cache-Control": cacheControl, "X-Content-Type-Options": "nosniff" });
  fs.createReadStream(filePath).pipe(response);
}

function canAccessPrivatePhoto(request, clientId) {
  const adminToken = requestCookies(request).get(COOKIE_NAME);
  if (adminToken && /^[A-Za-z0-9_-]{40,60}$/.test(adminToken)) {
    const adminSession = db.prepare(`
      SELECT sessions.token_hash FROM sessions
      JOIN users ON users.id = sessions.user_id
      WHERE sessions.token_hash = ? AND sessions.expires_at > ? AND users.active = 1
    `).get(sha256(adminToken), Date.now());
    if (adminSession) return true;
  }
  const clientToken = requestCookies(request).get(CLIENT_COOKIE_NAME);
  if (!clientToken || !/^[A-Za-z0-9_-]{40,60}$/.test(clientToken)) return false;
  const clientSession = db.prepare(`
    SELECT client_sessions.client_id FROM client_sessions
    JOIN client_accounts ON client_accounts.client_id = client_sessions.client_id
    WHERE client_sessions.token_hash = ? AND client_sessions.expires_at > ?
      AND client_accounts.email_verified_at IS NOT NULL
  `).get(sha256(clientToken), Date.now());
  return clientSession?.client_id === clientId;
}

function serveMedia(request, response, url) {
  if (request.method !== "GET" && request.method !== "HEAD") return sendError(response, 405, "Method not allowed.");
  const fileName = path.basename(decodeURIComponent(url.pathname.slice("/media/".length)));
  const testimonialPortraits = new Set([
    "emmanuel-mwanik.png",
    "george-watetu.png",
    "vee-wanjiru.png",
    "gladys-jepps.png",
    "raymond-masobu.png"
  ]);
  if (testimonialPortraits.has(fileName)) {
    const portraitPath = path.join(ROOT, "media", fileName);
    if (!fs.existsSync(portraitPath)) return sendError(response, 404, "Portrait file is missing.");
    response.writeHead(200, { "Content-Type": "image/png", "Content-Length": fs.statSync(portraitPath).size, "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox" });
    if (request.method === "HEAD") return response.end();
    return fs.createReadStream(portraitPath).pipe(response);
  }
  if (!/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(fileName)) return sendError(response, 404, "Not found.");
  const storageStatus = imageStorage.getStatus();
  if (!storageStatus.operational) return sendError(response, 503, storageStatus.message);
  const photo = db.prepare(`
    SELECT photos.mime_type, albums.client_id, albums.delivered
    FROM photos LEFT JOIN albums ON albums.id = photos.album_id
    WHERE photos.file_name = ?
  `).get(fileName);
  if (!photo) return sendError(response, 404, "Not found.");
  if (photo.client_id && (!photo.delivered || !canAccessPrivatePhoto(request, photo.client_id))) return sendError(response, 404, "Not found.");
  const filePath = imageStorage.localPath(fileName);
  if (!fs.existsSync(filePath)) return sendError(response, 404, "Photograph file is missing.");
  const cacheControl = photo.client_id ? "private, no-store" : "public, max-age=300";
  response.writeHead(200, { "Content-Type": photo.mime_type, "Content-Length": fs.statSync(filePath).size, "Cache-Control": cacheControl, "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox" });
  if (request.method === "HEAD") return response.end();
  fs.createReadStream(filePath).pipe(response);
}

const server = http.createServer(async (request, response) => {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("X-Frame-Options", "DENY");
  response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  response.setHeader("Content-Security-Policy", "default-src 'self'; img-src 'self' https://images.unsplash.com data: blob:; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'self'; frame-ancestors 'none'");
  response.setHeader("X-DNS-Prefetch-Control", "off");
  if (process.env.NODE_ENV === "production") response.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  let url;
  try {
    url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
    if (url.pathname === "/healthz" && request.method === "GET") return sendJSON(response, 200, { status: "ok" });
    if (url.pathname.startsWith("/api/")) {
      response.setHeader("Cache-Control", "no-store");
      try {
        return await routeAPI(request, response, url);
      } catch (error) {
        console.error("API request failed:", error.message);
        return sendError(response, error.status || 500, error.status ? error.message : "The request could not be completed.");
      }
    }
    if (url.pathname.startsWith("/media/")) return serveMedia(request, response, url);
    if (request.method !== "GET" && request.method !== "HEAD") return sendError(response, 405, "Method not allowed.");
    return staticFile(request, response, url);
  } catch (error) {
    console.error("HTTP request failed:", error.message);
    if (!response.headersSent) return sendError(response, 500, "The request could not be completed.");
    response.destroy(error);
  }
});

server.requestTimeout = 30_000;
server.headersTimeout = 15_000;
server.keepAliveTimeout = 5_000;
server.listen(PORT, HOST, () => {
  console.log(`Photography studio site listening at http://${HOST}:${PORT}`);
  console.log(`SQLite database: ${DB_PATH}`);
  console.log(`Configured administrator accounts: ${configuredUsers.length}`);
  if (process.env.NODE_ENV !== "production") console.warn("Development mode: use HTTPS and a trusted reverse proxy before deploying to the internet.");
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
