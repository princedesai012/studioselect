# StudioSelect

Photo selection, album approvals, and client proofing for photography studios.

## Tech Stack
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons
- **Backend:** Supabase (Auth, PostgreSQL with RLS, Storage, Edge Functions)

## Local Development

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure `.env.local` with your Supabase project credentials:
   ```env
   VITE_SUPABASE_URL=your_supabase_url
   VITE_SUPABASE_PUBLISHABLE_KEY=your_supabase_publishable_key
   ```
3. Start the dev server:
   ```bash
   npm run dev
   ```

## Scripts
- `npm run dev` — Start Vite dev server
- `npm run build` — Type-check (`tsc -b`) and build for production
- `npm run lint` — Run Oxlint

## Supabase Schema & Edge Functions
Database migrations and Edge Functions are tracked under `supabase/`:
- `supabase/migrations/` — PostgreSQL schema & gallery link security columns
- `supabase/functions/generate-gallery-link/` — Generates private gallery tokens (with optional password & expiry)
- `supabase/functions/client-gallery/` — Serves private client galleries & thumbnail signed URLs
- `supabase/functions/manage-client-selection/` — Saves draft selections and locks final submissions
