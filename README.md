# GDirect

Turns Google Drive share links into links that start the download directly. The website, the panel for clients and admin, and the database all run in one container.

## Deploy

Build from the `Dockerfile`, expose port `3000`, and **mount a persistent volume at `/data`**. Without the volume, every link and account is lost on redeploy.

Set these in your host's environment tab:

| Variable | Needed | What it does |
|---|---|---|
| `ADMIN_USERNAME` | Yes | Admin login, entered on the normal `/login` page |
| `ADMIN_PASSWORD` | Yes | Admin password. Use a long one. |
| `BASE_URL` | Yes, for search | `https://gdirectlink.com`. Used in links, the sitemap and canonical addresses. |
| `TRUST_PROXY` | If not 1 | Number of proxies in front of the container. `2` behind Cloudflare plus your host's proxy, `0` with none. If this is wrong, recorded IP addresses are wrong, and blocking one can block everyone. |

Or with Docker Compose: copy `.env.example` to `.env`, fill it in, and run `docker compose up -d --build`.

Run one container only: the database is a SQLite file and rate limits are kept in memory.

## Develop

Needs Node 24.

    npm install
    npm run dev     # reads .env, serves http://localhost:3000
    npm test

## How it works

- `/d/CODE` asks Google for one byte of the file. If that works, the visitor is sent to Google's own download address. File traffic never passes through this server.
- With a redirect, `/d/CODE` shows a short page that starts the download and then opens the chosen page.
- If Google cannot be reached to check, the visitor is sent to the file anyway and it counts as started.
- "Started" means the browser was handed the file. No website can see a download finish when the file comes from Google.
- Opens by chat-app previews and search engines are not counted.

## Panel

Everyone logs in at `/login`. Clients see their own links and analytics. The admin also gets all links, clients, blocked items, and **Ads and tags**. Clients can sign up, or the admin adds them and can give them existing links.

## Ads and tags

- Ads come from ViteNest. Paste its line under **Ads and tags**, then manage ads in ViteNest. Its key only works on the domain registered there, so no ads show on localhost.
- ViteNest finds its standard places by itself. Extra places are listed under **Ads and tags** with their keys. They stay invisible while empty.
- Ads and Tag Manager load on the home page, guides and download pages. They never load on login, policy, error or panel pages.
- Pages with ads use a looser Content-Security-Policy, because ad networks load from many hosts. All other pages keep the strict one.

## Search

- Converter and guide pages live in `src/guides.js`. Add an entry and the page, sitemap, schema, footer link and `llms.txt` follow.
- The home page registers a WebMCP tool, `create_direct_download_link`, for browsers that support it.

## Admin

| Action | Effect |
|---|---|
| Disable | Link stops working, record stays, can be enabled again |
| Delete | Link and its analytics are gone for good |
| Block this file | Every link to the file stops, and no new ones can be made |
| Block this IP | Its guest links stop, and it cannot make links or accounts |
| Block user | User is logged out and all their links stop |
| Reset password | Shows a new password once. No email is sent by this app. |
