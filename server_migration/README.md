# Private Self-Hosted Database Migration Kit

Optional standalone PostgreSQL + Node/Express REST adapter compatible with `guild-core.js` (`adapter: "custom_rest"`).

## Setup
1. Provision a PostgreSQL database and execute `schema.sql`:
   ```bash
   psql "$DATABASE_URL" -f schema.sql
   ```
2. Install dependencies and start the API service with environment variables:
   ```bash
   npm install
   DATABASE_URL="postgres://..." GUILD_WRITE_KEY="your-secret-write-key" ALLOWED_ORIGIN="https://your-site.example" npm start
   ```
3. To switch a client session or deployment privately to this backend, set `window.GUILD_DB_CONFIG` before loading `guild-core.js`:
   ```html
   <script>
     window.GUILD_DB_CONFIG = {
       adapter: "custom_rest",
       customBaseUrl: "https://your-private-api-host.example"
     };
   </script>
   ```
