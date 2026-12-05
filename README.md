# NL BizFlow

Service business management platform — a multi-tenant SaaS where small service
businesses get a public website (`/b/[businessSlug]`) and manage operations
through an owner dashboard (`/owner`). Platform oversight lives at
`/platform-admin`; the marketing site lives at `/`.

## Stack

- Next.js 15 (App Router) + React 19, TypeScript (strict)
- Tailwind CSS v4
- ESLint 9 (flat config, `next/core-web-vitals` + `next/typescript`)
- Firebase (planned: Auth — Google-only customers + email/password or Google owners, Firestore, Storage, Admin SDK)

## Getting started

```bash
npm install
cp .env.example .env.local   # fill in values; never commit .env.local
npm run dev                  # http://localhost:3000
```

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run start` | Serve production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript strict check |

## Structure

```
src/
  app/               # App Router routes (/, /b/[businessSlug], /owner, /platform-admin)
  components/        # ui/ | layout/ | shared/
  features/          # feature modules (added in later phases)
  lib/               # shared utilities; lib/firebase/{client,admin}.ts
  config/            # app-level constants (routes, naming)
  types/             # shared TypeScript types
  styles/            # global styling entry point
public/
  images/
  icons/
```

## Environment & security boundaries

- `NEXT_PUBLIC_*` variables are browser-safe (Firebase web config only).
- `FIREBASE_SERVICE_ACCOUNT_JSON` and `SETUP_BOOTSTRAP_SECRET` are server-only.
  `src/lib/firebase/admin.ts` must never be imported from client code — it
  guards against it at runtime.
- See `.env.example` for the full variable list (placeholders only).

## Email verification action handler

Verification emails continue to `/email-action`, which validates and applies
Firebase action codes before sending the user to `/email-verified`. To have
links open this handler directly (rather than Firebase's hosted action page),
configure the Firebase Authentication email-verification template's action URL
to the deployed `/email-action` URL and authorize the app domain in Firebase
Authentication. This Firebase Console setting is not managed by `firebase.json`.
If the hosted action page remains configured, it may show its own Continue
button before redirecting to the app.

## Identity & data-isolation model

- One shared codebase serves many businesses; each business has a unique public slug.
- **Global identity:** one Firebase Auth project for everyone. Customers sign in
  with Google only and keep the same UID across all business websites. Business
  owners sign in at project level with email/password or Google. One person may
  hold several application roles (customer and/or owner and/or platform admin) —
  roles are application-level and independent of the Firebase identity.
- **Business-level data isolation (mandatory):** every business-owned record
  carries a business identifier. Customer–business relationships are
  business-specific even though identity is global.
- Owner permissions, business ownership and administrator privileges are
  verified server-side; client-supplied IDs/roles are never trusted.
- Tenant isolation is enforced server-side in later phases (Firestore rules +
  trusted server code). No Firebase Authentication Identity Platform
  multi-tenancy is used — data isolation is application/Firestore-level, which
  is distinct from Auth tenancy.
