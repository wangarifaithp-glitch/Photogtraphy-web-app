# Photography studio website

## Run locally

Requires Node.js 24 or newer. Copy `.env.example` to `.env`, replace every sample password and `SESSION_SECRET` with unique, private values, then start the server:

```powershell
Copy-Item .env.example .env
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
npm start
```

Put the generated random value in `SESSION_SECRET`. Set each account password to a unique value with at least 14 characters. Never commit `.env`. The server refuses to start without a valid session secret and at least one configured account.

Open `http://127.0.0.1:3000/admin.html` and sign in with an account from `ADMIN_USERS_JSON`. Use the `admin` role for full access or `editor` for the limited role. Account roles and passwords are provisioned from the server environment; they are not editable in the browser.

## Independent FastAPI backend

The Python API lives in `backend/` and runs independently from the existing Node.js application. It uses FastAPI, SQLAlchemy, Pydantic, Alembic, and PostgreSQL; no frontend framework is used.

From PowerShell:

```powershell
Set-Location backend
Copy-Item .env.example .env
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

Create a PostgreSQL database and user, then edit `backend/.env` with its `DATABASE_URL`. Replace `SECRET_KEY` with a unique random value of at least 32 characters (for example, generate one with `python -c "import secrets; print(secrets.token_urlsafe(48))"`). Never commit `.env` or share its values.

Initialize the schema, create the first administrator interactively, and start the API:

```powershell
alembic upgrade head
python -m app.cli create-admin
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

The development API documentation is available at `http://127.0.0.1:8000/docs`. Run the backend tests from `backend/` with `pytest`; they use an in-memory SQLite database and do not require PostgreSQL. The application itself is configured for PostgreSQL and does not create tables automatically; apply changes through Alembic migrations.

The initial migration creates administrator, enquiry, enquiry status-history, gallery-category, and photograph tables, then seeds the five standard categories as unpublished. Re-run `python -m app.cli seed-gallery-categories` to add any missing categories without duplicating existing ones. Create an administrator with `python -m app.cli create-admin`.

The public endpoint `POST /api/enquiries` accepts website enquiries and returns an enquiry reference ID; the previous `POST /api/public/inquiries` path remains as a compatibility alias. Admin bearer tokens are issued at `POST /api/auth/token`. Authorized administrators and editors can filter/paginate with `GET /api/admin/enquiries`, retrieve one record with `GET /api/admin/enquiries/{id}`, and update its status with `PATCH /api/admin/enquiries/{id}`. Only the `admin` role can permanently delete a record with `DELETE /api/admin/enquiries/{id}`. Supported statuses are `new`, `reviewing`, `awaiting_client_response`, `quotation_sent`, `confirmed`, `completed`, and `cancelled`. Enquiry submissions and administrative status changes are recorded in the status history table. Gallery photographs reference HTTPS URLs, S3 object URIs, or relative private-storage paths and require descriptive alternative text; no image binaries are stored in PostgreSQL and image upload/storage is not implemented here. A newly submitted request starts as `new` and is not a confirmed booking.

The browser form still posts to the existing Node route by default. To point it at this API, change `bookingEndpoint` in `config.js` to `http://127.0.0.1:8000/api/enquiries` and configure `CORS_ORIGINS` for the frontend origin. This optional switch is not applied automatically; until then the Node service remains the active enquiry store.

## Automatic GitHub publishing

When this project is open in VS Code, the automatic publishing task watches for file changes. After a file has been quiet for two seconds, it commits that file and pushes the commit to `origin` on the current branch. GitHub authentication must already be configured for Git. The task only stages paths that changed while it was running; it does not include unrelated pre-existing changes. `.env` and `data/` remain ignored by Git.

Automatic publishing sends saved changes to GitHub without review. Stop the **Auto-publish changes** task from VS Code's task controls to pause it, or run `npm run auto-publish` to start it manually.

## Deploying on Render

The `render.yaml` Blueprint targets the existing `Photogtraphy-web-app` Node service in Ohio on Render's free plan. It pins Node.js 24.20.0 and uses `/healthz` for health checks. Configure `ADMIN_USERS_JSON`, `RESEND_API_KEY`, and `AUTH_EMAIL_FROM` in the Render Dashboard. Use a unique admin password of at least 14 characters and a verified Resend sender address. Render generates `SESSION_SECRET`; the app uses Render's HTTPS service URL for verification and reset links. Do not put secret values in Git or chat.

Production intentionally refuses to start without configured Resend email delivery, which is required for account verification and password recovery. The free plan has ephemeral storage and no persistent disks, so SQLite bookings and uploaded photographs may be lost after a restart or redeploy; use this deployment only as a demo.

## Client accounts

Clients can register from the **Client portal** link in the site footer. Registration verifies ownership of the email address before the client chooses a password or can see bookings. Verified clients can sign in, update their name and phone number, review booking statuses and confirmed appointments, and open delivered private galleries.

For local development, verification and reset links are written to the Node server console. For production, configure `PUBLIC_BASE_URL` as the public HTTPS origin and set both `RESEND_API_KEY` and `AUTH_EMAIL_FROM` in the server environment. The sender must be verified with Resend. Production startup refuses to run without HTTPS and email delivery configuration so password recovery is available. The same mail integration sends booking-request receipts; a receipt confirms the request was received, not that the date is booked.

To deliver a private gallery, open **Admin → Gallery**, create an album, assign it to the client’s email, and select **Make available to the client now** (or toggle **Delivered** on an existing album). Upload the client’s photographs into that album. Private albums are omitted from the public portfolio; their images require the owning client’s active session or an administrator/editor session. Empty the album before deleting it or changing its assigned client.

## Public photography portfolio

The public portfolio has Weddings, Birthday Shoots, Corporate Photography, Graduation, and Personal Photography galleries. Upload approved images in **Admin → Gallery**, use one of those category names (the upload field offers them as suggestions), and leave the album set to **Public portfolio album**. Client-assigned albums remain private and are not counted or displayed publicly. Published gallery counts update from the photo API; each category can hold at least 30 photos, and the current public-photo API returns up to 300.

Each category opens as a distinct `portfolio.html?category=<category>` view. Galleries contain only published uploaded photos; empty galleries are not filled with fabricated images. The five landing-page cover samples are explicitly labeled and can be replaced in `portfolio.html`. Pic-Time links are configured in `config.js` to the client gallery URL. Public client feedback excludes placeholder records with `seed-` IDs; publish only feedback the client has approved for sharing.

## Company pages

The public **About**, **Services**, and **Our Approach** pages explain the company's organizational photography and film capabilities, project workflow, and working-together expectations. Services are presented without assumed package prices or fixed delivery promises; project scope, usage, payment terms, and deliverables are discussed and agreed for each assignment.

The project enquiry form validates details in the browser and submits to `/api/public/inquiries` as an enquiry, not a confirmed booking. By default, the existing Node service receives it and stores it in SQLite. The independent FastAPI/PostgreSQL API is available under `backend/`; the frontend has not been switched to it, so PostgreSQL is not yet the website's system of record.

## Third-party integration scaffolds

No payment, storage, WhatsApp Business, or Maps API credentials are required for local development. Copy the optional, blank variables in `.env.example` only when you are ready to configure a provider. The administrator can review sanitized readiness and required variable names under **Admin → Website settings → Integrations**. Secret values are read only from the server environment, are never returned by the status API, and are not saved in SQLite. Restart the server after changing environment variables.

| Integration | Module and current behavior | Optional environment variables |
| --- | --- | --- |
| M-Pesa Daraja | `integrations/payments/mpesa.js` defines STK Push, confirmation, transaction-reference, and status-verification boundaries. All payment operations currently fail closed; callbacks cannot change payment state. | `MPESA_MODE=disabled`, `sandbox`, or `live`; `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET`, `MPESA_SHORTCODE`, `MPESA_PASSKEY`, `MPESA_CALLBACK_URL` |
| PayPal | `integrations/payments/paypal.js` defines checkout, capture/confirmation, webhook verification, transaction references, and history boundaries. Provider calls are not implemented. | `PAYPAL_MODE=disabled`, `sandbox`, or `live`; `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_WEBHOOK_ID` |
| Email | `integrations/email.js` sends verification, password-reset, booking-receipt, booking-update, and client-notification emails through Resend when configured. Without credentials in development, messages are logged locally, not delivered. | `RESEND_API_KEY`, `AUTH_EMAIL_FROM` |
| Image storage | `integrations/image-storage.js` keeps the existing private local uploads and protected delivery. Cloudinary/S3 configuration is recognized, but remote storage, optimization, and delivery adapters are not implemented; choosing a remote provider blocks upload rather than silently falling back to local storage. | `IMAGE_STORAGE_PROVIDER=local`, `cloudinary`, or `s3`; Cloudinary: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`; S3: `IMAGE_S3_BUCKET`, `IMAGE_S3_REGION`, `IMAGE_S3_ACCESS_KEY_ID`, `IMAGE_S3_SECRET_ACCESS_KEY` |
| WhatsApp | Direct contact links remain available in website settings. `integrations/whatsapp.js` provides link formatting; Business API message sending remains blocked until implemented. | `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`; optional `WHATSAPP_BUSINESS_ACCOUNT_ID` |
| Maps | `integrations/maps.js` builds ordinary Google Maps search links without a key. API-backed maps are optional and not implemented. | `GOOGLE_MAPS_API_KEY` |

Payment mode is always explicit: `sandbox` is a provider test environment and `live` may move real money. Supplying credentials or selecting either mode does **not** enable payments: Daraja/PayPal API calls and signed confirmation verification are unfinished, and their modules return an error instead of reporting success. The transaction table and admin history view are ready for future verified records; no sample or simulated transactions are inserted.

## Security and deployment

- Authorization is checked on every API request. `admin` can manage all records and settings; `editor` can manage the gallery, update bookings, review testimonials, and view clients and services.
- Passwords are stored as salted scrypt hashes. Session IDs are random, stored hashed in SQLite, expire after eight hours, and use `HttpOnly` and `SameSite=Strict` cookies. Production cookies are marked `Secure`.
- Client email-verification and password-reset links use single-use random tokens stored only as hashes; verification expires after 24 hours and reset links after 30 minutes. Password changes revoke all client sessions.
- State-changing dashboard requests require a same-origin check and a session-bound CSRF token. Public booking/contact requests are rate limited and also restricted to same-origin requests.
- SQLite and uploaded photographs are stored in the private `data/` directory, which the static-file server will not serve. Set `DATA_DIR` to a persistent path outside the public web root for deployment and protect backups the same way.
- The server binds to `127.0.0.1` by default. For production, terminate HTTPS at a trusted reverse proxy, keep the Node listener private, set `NODE_ENV=production`, and use secure secret management. Do not expose the database, uploads, environment file, or Node process directly to the public internet.
- Uploaded images are limited to JPEG, PNG, and WebP, checked by file signature, assigned generated filenames, and size-limited.

The public booking endpoint stores requests in SQLite. Booking receipts are sent only when the mail provider is configured and delivery succeeds. Dashboard revenue reflects amounts entered on confirmed or completed bookings.
