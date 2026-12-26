# FieldNexus Backend — B2B Field Service Management Platform

FieldNexus is a **B2B multi-vendor field service management platform** that sits between an enterprise and a network of independent subcontractor vendors and technicians. It manages the lifecycle of a field-service job — from a customer's service request, through admin approval and technician assignment, to completion, feedback, and bKash payment/refund — with email notifications, SLA tracking, and vendor performance dashboards.

In plain words: instead of a company manually juggling hundreds of technicians with phone calls and paper, FieldNexus provides a single hub where jobs are created, assigned, tracked, completed, and paid — end to end.

> The backend exposes a REST API. Use the included Postman collection and API testing guideline to explore it.

---

## Technologies Used

| Category | Technology |
|----------|------------|
| Language / Runtime | Node.js, TypeScript, Bun |
| Web Framework | Express.js 5 |
| Database & ORM | PostgreSQL + Prisma 7 (`@prisma/adapter-pg`) |
| Linting & Formatting | Biome |
| Validation | Zod |
| Caching / Temporary Store | Redis |
| Authentication / Authorization | JWT (Access + Refresh Tokens), bcrypt, Google OAuth 2.0 |
| Payment Gateway | bKash (tokenized checkout — payment + refund) |
| Email | Nodemailer (Gmail SMTP), EJS templates |
| File Storage | Cloudinary & Multer |
| PDF Generation | PDFKit (payment invoices) |
| Logging / Security | Winston, Helmet, Express rate limiting |
| AI / Vector dependencies | LangChain, OpenAI, pgvector (chat routes are currently disabled) |
| Deployment | Vercel configuration included |

---

## Main Features

**Authentication & Users**
- Customer registration with email OTP verification and resend-OTP support
- Login with password or Google OAuth, refresh tokens, and httpOnly cookies
- Forgot / reset password flows with resend-OTP support
- Logout / session end
- Role-based access control: **Super Admin**, **Admin**, **Technician**, **Customer**
- Profile management and Cloudinary profile-picture upload

**Vendors & Technicians**
- Vendor management (create, update, soft delete, restore, approve/suspend)
- Vendor teams — add / remove / restore technician members
- Technician self-application flow (resume upload and email notifications on apply/approve/reject)
- Vendor performance analytics

**Work Orders (Core Business Flow)**
- Create work orders with auto-generated `WO-YYYYMMDD-NNNN` numbers
- Full status state machine: `PENDING → APPROVED → ASSIGNED → ACCEPTED → EN_ROUTE → IN_PROGRESS → COMPLETED`, plus `CANCELLED`, `REASSIGNED`, and `FAILED`
- SLA deadline auto-calculated by priority
- Technician assignment with schedule-conflict detection
- Service reports (description, parts used, hours worked)
- Customer feedback (rating 1–5 + comment)
- **Optimistic locking** (`version` field) to prevent lost updates
- Soft delete & restore

**Payments (bKash)**
- Initiate tokenized checkout for completed work orders
- Payment callback handling (success / failure / cancel)
- Payment receipt email with **PDF invoice** attachment
- **Payment cancel** and **refund** flows
- Refund confirmation and work-order cancellation emails

**Notifications & Administration**
- In-app notifications (unread / read / read-all)
- Admin dashboard statistics (users, vendors, work orders, revenue)
- User management (block / delete / restore) and audit logs
- Super Admin tools to create and manage Admins (list, get by id, block/delete/restore, force password reset, change email)

**Service Categories**
- Nested service categories with create / update / delete / restore

---

## Dependencies

### Runtime Dependencies

| Package | Purpose |
|---------|---------|
| `express` | Web framework / HTTP routing |
| `@prisma/client` + `@prisma/adapter-pg` + `pg` | PostgreSQL access through Prisma's PostgreSQL adapter |
| `zod` | Request validation schemas |
| `jsonwebtoken` | JWT access & refresh token generation/verification |
| `bcryptjs` | Password hashing |
| `cookie-parser`, `cors`, `helmet` | HTTP cookies, CORS, security headers |
| `express-rate-limit` | Rate limiting |
| `redis` | Cache and temporary store (OTPs, bKash tokens) |
| `nodemailer`, `ejs` | Email delivery and template rendering |
| `pdfkit` | PDF invoice generation |
| `cloudinary`, `multer` | Cloud file storage and upload parsing |
| `google-auth-library` | Google ID-token verification |
| `node-cron` | Scheduled cleanup jobs |
| `date-fns`, `http-status` | Date and HTTP status utilities |
| `@langchain/core`, `@langchain/openai`, `@langchain/pgvector` | AI and vector-search dependencies; chat routes are not currently mounted |
| `winston` | Application logging |

### Development Dependencies

| Package | Purpose |
|---------|---------|
| `prisma` | Prisma CLI (migrations, schema management) |
| `tsup` | Bundle the app to `dist/` for production (`bun run build`) |
| `tsx` | Run TypeScript directly in development |
| `typescript` | Type checking & compilation |
| `@biomejs/biome` | Linting + formatting |
| `@types/*` | TypeScript type definitions |

---

## How to Run the Project Locally

### Prerequisites

- **Bun** (v1.4.2, this project's package manager) — <https://bun.sh>
- **PostgreSQL** — <https://www.postgresql.org>
- **Redis** — <https://redis.io>
- **Gmail SMTP credentials** — the server checks the email connection at startup
- **Postman** (to test the API) — <https://www.postman.com>
- Optional: bKash **sandbox** credentials, Google OAuth client ID, and Cloudinary credentials for their integrations

### Step 1 — Clone & install

```bash
git clone https://github.com/mdashraful24/fieldnexus-backend-l2b7a6.git
cd fieldnexus-backend-l2b7a6
bun install
```

### Step 2 — Configure environment

Copy `.env.example` to `.env` and replace the placeholders with local credentials:

```bash
cp .env.example .env
```

On Windows PowerShell, use `Copy-Item .env.example .env`.

`FIELD_NEXUS_API_VERSION` is set to `v1` in the example. Ensure it is present in `.env`; it controls the versioned API route prefix. Configure PostgreSQL, Redis, Gmail SMTP, JWT secrets, and seed-account values before starting the server.

### Step 3 — Create the database schema and Prisma client

```bash
bunx prisma migrate dev
bunx prisma generate
```

Prisma uses `prisma.config.ts` and the schema files under `prisma/schema/`.

### Step 4 — Start the server

```bash
bun run dev
```

The default port is `5000`. At startup the server connects to PostgreSQL, Redis, and Gmail SMTP; it also seeds a Super Admin, Admin, Tester Technician, and Tester Vendor from configured `.env` values when they do not already exist.

The health route is `GET /`. Versioned API routes use `/api/{FIELD_NEXUS_API_VERSION}`; the default frontend API base URL is `http://localhost:5000/api/v1`.

### Step 5 — Test the API

- Import [the Postman collection](<./FieldNexus_(Backend)(V1).postman_collection.json>) into Postman.
- Follow the step-by-step test order in **[GUIDELINE.md](GUIDELINE.md)**.

### Available scripts

| Command | Description |
|---------|-------------|
| `bun run dev` | Start the server in development mode (auto-reload) |
| `bun run build` | Bundle the TypeScript source to `dist/` with tsup |
| `bun start` | Run the compiled production build |
| `bun run lint:check` / `lint:fix` | Check / auto-fix code with Biome |
| `bun run format:check` / `format:fix` | Check / auto-format code with Biome |
| `bunx tsc --noEmit` | Type-check the project |
| `bunx prisma studio` | Open a visual database browser |
| `bun run test:openrouter` | Run the OpenRouter test script |
| `bun run index:chat` | Run the chat indexing script |

`bun run test` is currently a placeholder and exits with an error; it is not an automated test suite.

---

## Environment Variables

Use `.env.example` as the current template. The main variables are:

| Variable | Description |
|----------|-------------|
| `NODE_ENV`, `PORT` | Runtime mode & server port |
| `FIELD_NEXUS_API_VERSION` | API version path segment (normally `v1`) |
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN` | Token signing & expiry |
| `BCRYPT_SALT_ROUNDS` | Password hashing rounds |
| `FRONTEND_URL` | Allowed frontend origin for CORS |
| `GOOGLE_CLIENT_ID` | Google ID-token audience; use the same ID in the frontend |
| `REDIS_USER`, `REDIS_PASSWORD`, `REDIS_HOST`, `REDIS_PORT` | Redis connection |
| `SMTP_USER`, `SMTP_PASSWORD` | Gmail SMTP delivery |
| `EMAIL_SENDER` | Sender identity for application emails |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Cloudinary storage |
| `BKASH_BASE_URL`, `BKASH_USERNAME`, `BKASH_PASSWORD`, `BKASH_APP_KEY`, `BKASH_APP_SECRET`, `BKASH_CALLBACK_URL` | bKash payment gateway |
| `SUPER_ADMIN_NAME/EMAIL/PASSWORD`, `FIELD_NEXUS_ADMIN_*`, `TESTER_TECHNICIAN_*`, `TESTER_VENDOR_NAME` | Auto-seeded accounts |
| `OPENROUTER_*` | Optional AI/chat settings; currently commented out in `.env.example` and chat routes are not mounted |

Never commit `.env` or real credentials.

---

## Relevant Links

- API Testing Guideline (step-by-step): **[GUIDELINE.md](GUIDELINE.md)**
- Frontend ↔ Backend API Integration Map: **[API_INTEGRATION.md](API_INTEGRATION.md)**
- Postman Collection: **[FieldNexus_(Backend)(V1).postman_collection.json](./FieldNexus_(Backend)(V1).postman_collection.json)**
- Frontend repository: <https://github.com/mdashraful24/fieldnexus-frontend-l2b7a7>
- Live API: <https://fieldnexus-backend.vercel.app>
- API documentation: <https://documenter.getpostman.com/view/54687734/2sBYHQ1hQp>

---

## License

ISC
