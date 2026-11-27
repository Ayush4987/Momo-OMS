# Momo Corner OMS

A token-based ordering site for Chicken Momo (₹79) and Paneer Momo (₹69).

## Run it locally

1. Install Node.js 18 or newer.
2. In this folder, run `npm install` once.
3. Set an admin PIN and public address (optional for local testing):

   **PowerShell**
   ```powershell
   $env:ADMIN_PIN="your-private-pin"
   $env:PUBLIC_URL="https://your-live-site.example"
   npm start
   ```

4. Open `http://localhost:3000` to place an order. Open `http://localhost:3000/admin` for the staff dashboard.

If `ADMIN_PIN` is not set, the temporary development PIN is `momo-admin`. Do not use that default on a live site.

## Publish it for customers

Deploy this folder to any Node.js host (for example Render, Railway, or a VPS). Configure these two environment variables in the host's dashboard:

- `ADMIN_PIN`: a private PIN for staff
- `PUBLIC_URL`: the exact public HTTPS address of the deployed site, such as `https://momo-corner.onrender.com`

After deploying, visit `/admin`, sign in, and download the **Customer ordering QR**. It will take customers directly to the public ordering page. Keep `/admin` for staff; it is intentionally not linked from the customer page.

Orders are saved in `data/orders.json`. For a host that has an ephemeral filesystem, attach persistent storage to the `data` directory or replace this file store with a managed database before relying on it long-term.
