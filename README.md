# Momo Corner OMS

A token-based ordering site for Chicken Momo (₹79) and Paneer Momo (₹69).

## Set up Supabase

1. Create or open a Supabase project.
2. Open **SQL Editor** and run [`supabase/schema.sql`](supabase/schema.sql).
3. Copy the project URL and the server-only **secret key** (`sb_secret_...`) from Supabase project settings.
4. Put them in your local `.env` or in your hosting provider's environment variables.

The secret key is server-only. Never place it in frontend JavaScript, commit it to Git, or expose it as a browser environment variable. The app also supports the older `service_role` key through `SUPABASE_SERVICE_ROLE_KEY` if needed.

## Run it locally

1. Install Node.js 18 or newer.
2. In this folder, run `npm install` once.
3. Set an admin PIN and public address (optional for local testing):

   **PowerShell**
   ```powershell
   $env:ADMIN_PIN="your-private-pin"
   $env:ADMIN_SESSION_SECRET="use-a-long-random-secret"
   $env:PUBLIC_URL="https://your-live-site.example"
   $env:SUPABASE_URL="https://your-project-ref.supabase.co"
   $env:SUPABASE_SERVICE_ROLE_KEY="your-service-role-key"
   npm start
   ```

4. Open `http://localhost:3000` to place an order. Open `http://localhost:3000/admin` for the staff dashboard.

If `ADMIN_PIN` is not set, the temporary development PIN is `momo-admin`. Do not use that default on a live site.

## Publish it for customers

Deploy this folder to Vercel or any Node.js host. Configure these environment variables in the host's dashboard:

- `ADMIN_PIN`: a private PIN for staff
- `ADMIN_SESSION_SECRET`: a long random secret for signing staff sessions
- `PUBLIC_URL`: the exact public HTTPS address of the deployed site, such as `https://momo-corner.onrender.com`
- `SUPABASE_URL`: your Supabase project URL
- `SUPABASE_SECRET_KEY`: your Supabase server-only secret key

After deploying, visit `/admin`, sign in, and download the **Customer ordering QR**. It will take customers directly to the public ordering page. Keep `/admin` for staff; it is intentionally not linked from the customer page.

Orders are saved in the Supabase `public.orders` table, so they persist across Vercel deployments and function instances.
