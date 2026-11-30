# Plan: our own map server (Protomaps)

Status: **draft, 30 November 2026.** Not approved, nothing built.
Goes with [MAP_APP_PLAN.md](MAP_APP_PLAN.md), which makes the app use this server.

## 1. The idea in one paragraph

Today the Family Circle map comes from Google (Android) and Apple (iPhone). With this plan, **our server sends the
map** instead. The map data is OpenStreetMap, free for anyone to use. Protomaps packs it into **one file**
(`.pmtiles`). We download only our area, put the file on the server, and a small program sends each phone the small
pieces (tiles) it is looking at. We pay no map company. We pay only for our own disk and traffic.

```
 Phones (MapLibre in the app)
        │ HTTPS  maps.ems-iot.com
        ▼
 Cloudflare (caches tiles)
        ▼
 Server ── nginx
        ├─ /tiles/   ──▶ go-pmtiles (Docker)  ──reads──▶ /srv/parklane/maps/tiles/parklane.pmtiles
        └─ /assets/  ──▶ files on disk: fonts and icons for map labels
```

## 2. Decisions to take before starting

| # | Question | Suggestion |
|---|---|---|
| S1 | Which area does the map cover? | The whole country the residents live and travel in. Outside it the map is empty, only the pins show. |
| S2 | Web address | `maps.ems-iot.com` (the `*.ems-iot.com` Cloudflare origin certificate already covers it) |
| S3 | How it runs | A new service `maps` in `backend/compose.yaml`, behind a profile, like the relay. One command starts everything |
| S4 | How often the map is updated | Once a month, by a script (step 9) |
| S5 | Who may use the tiles | Anyone can technically, like any public map. Cloudflare caching and an nginx rate limit keep the cost low |

## 3. What the server needs

- **Disk:** the size of the area's file, twice (new + previous, for going back). Step 3 prints the size before
  anything is downloaded.
- **Memory and CPU:** very little. go-pmtiles only reads pieces of one file.
- **Nothing new in the backend.** The backend does not change and does not talk to the map server.
- **Licence:** OpenStreetMap data (ODbL). The app must show "© OpenStreetMap" on the map. The app plan does this.

## 4. Steps (on the server)

Run them in order. I (Claude) have no access to the server, so these are for the person who runs it.
The repo on the server is in `/home/ems-server/EMS/repo/Park-Lane_Mobile_app` (docs/on_server.md).

### Step 1. DNS

In Cloudflare, add `maps.ems-iot.com` pointing at the server, **proxied** (orange cloud), like `cube-relay`.

Add a Cloudflare **Cache Rule** for `maps.ems-iot.com`: "Eligible for cache". Cloudflare does not cache `.mvt` and
`.pbf` files by default, and without the rule every tile request reaches the server.

### Step 2. Folders

```bash
sudo mkdir -p /srv/parklane/maps/tiles /srv/parklane/maps/assets
sudo chown -R "$(id -un)": /srv/parklane/maps
```

### Step 3. Choose the build and check the size (downloads nothing)

Protomaps makes a new world map every day and keeps the last week: see <https://maps.protomaps.com/builds>.
Take a date from that page, for example `20261129`.

The area is a box: `west,south,east,north` in degrees. Example for Egypt: `24.7,22.0,37.0,31.7`.
**Confirm the real area first (decision S1).**

```bash
docker run --rm protomaps/go-pmtiles extract \
  https://build.protomaps.com/20261129.pmtiles /tmp/x.pmtiles \
  --bbox=24.7,22.0,37.0,31.7 --maxzoom=15 --dry-run
```

It prints how big the file will be. `--maxzoom=15` keeps every street and building. If the file is too big, try 14.

### Step 4. Download the area

```bash
docker run --rm -v /srv/parklane/maps/tiles:/data protomaps/go-pmtiles extract \
  https://build.protomaps.com/20261129.pmtiles /data/parklane-new.pmtiles \
  --bbox=24.7,22.0,37.0,31.7 --maxzoom=15
docker run --rm -v /srv/parklane/maps/tiles:/data protomaps/go-pmtiles show /data/parklane-new.pmtiles
mv /srv/parklane/maps/tiles/parklane-new.pmtiles /srv/parklane/maps/tiles/parklane.pmtiles
```

`show` must print the box and zoom levels you asked for. Only then rename the file.

### Step 5. Fonts and icons for the labels

The map needs fonts (street names) and small icons. Protomaps gives them in the
[basemaps-assets](https://github.com/protomaps/basemaps-assets) repository.

```bash
cd /tmp && curl -fsSL -o assets.zip https://github.com/protomaps/basemaps-assets/archive/refs/heads/main.zip
unzip -q assets.zip
cp -r basemaps-assets-main/fonts basemaps-assets-main/sprites /srv/parklane/maps/assets/
ls /srv/parklane/maps/assets/sprites      # note the version folder, for example v4
```

### Step 6. The `maps` service (a repo change, made on the Mac first)

The developer adds this to `backend/compose.yaml`, commits it, and the server gets it with `git pull`:

```yaml
  # Our own map (docs/plans/MAP_SERVER_PLAN.md): sends map tiles from one .pmtiles file. Off unless
  # backend/.env has `maps` in COMPOSE_PROFILES. nginx in front serves https://maps.ems-iot.com/tiles/.
  maps:
    profiles: [maps]
    image: ${MAPS_IMAGE:-protomaps/go-pmtiles:<pinned version>}
    container_name: parklane-maps
    command: ["serve", "/data", "--public-url=https://maps.ems-iot.com/tiles"]
    restart: unless-stopped
    ports:
      - "127.0.0.1:${MAPS_PORT:-8090}:8080"
    volumes:
      - ${MAPS_TILES_DIR:-/srv/parklane/maps/tiles}:/data:ro
```

- Pin a real version from the Docker Hub tags page, like the relay's `RELAY_IMAGE`. Never `:latest`.
- `--public-url` must be the public address, or the TileJSON file (step 8) is empty.
- If the web app gets a map too (app plan, phase 3), add `--cors=https://<the web app's address>`.
- Same change in `backend/.env.example`: `MAPS_IMAGE`, `MAPS_PORT`, `MAPS_TILES_DIR`, and `maps` in the
  `COMPOSE_PROFILES` example.

On the server:

```bash
cd /home/ems-server/EMS/repo/Park-Lane_Mobile_app
git pull
# in backend/.env: COMPOSE_PROFILES=relay,maps  (keep relay if it is there)
cd backend && docker compose up -d maps
curl -s http://127.0.0.1:8090/parklane.json | head -c 300; echo
```

The last command must print JSON with `"tiles"` and `https://maps.ems-iot.com/tiles/parklane/{z}/{x}/{y}.mvt`.

### Step 7. nginx

New file `/etc/nginx/conf.d/maps.conf`, like `cube-relay.conf` (same Cloudflare origin certificate):

```nginx
limit_req_zone $http_cf_connecting_ip zone=maps:10m rate=50r/s;

server {
    listen 443 ssl;
    server_name maps.ems-iot.com;
    ssl_certificate     /etc/nginx/ssl/cube/cert.pem;   # Cloudflare origin certificate for *.ems-iot.com
    ssl_certificate_key /etc/nginx/ssl/cube/key.pem;

    limit_except GET HEAD { deny all; }
    limit_req zone=maps burst=200 nodelay;

    # Tiles and the TileJSON file, from the maps container
    location /tiles/ {
        proxy_pass http://127.0.0.1:8090/;
        proxy_hide_header Cache-Control;
        add_header Cache-Control "public, max-age=86400" always;
    }

    # Fonts and icons for the labels
    location /assets/ {
        alias /srv/parklane/maps/assets/;
        add_header Cache-Control "public, max-age=604800" always;
    }

    location / { return 404; }
}
```

```bash
sudo nginx -t && sudo systemctl reload nginx
```

Note: docs/production.md describes Caddy, but this server runs nginx (docs/CUBE_GATEWAY.md). The plan uses nginx.

### Step 8. Check it from outside

From any computer:

```bash
curl -s https://maps.ems-iot.com/tiles/parklane.json | head -c 300; echo          # JSON with "tiles"
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' \
  "https://maps.ems-iot.com/tiles/parklane/10/<x>/<y>.mvt"                       # 200 for a tile in the area
curl -s -o /dev/null -w '%{http_code}\n' \
  "https://maps.ems-iot.com/assets/fonts/Noto%20Sans%20Regular/0-255.pbf"        # 200
curl -s -o /dev/null -w '%{http_code}\n' https://maps.ems-iot.com/assets/sprites/v4/light.json   # 200
```

Fill in `<x>` and `<y>` for a place inside the area at zoom 10, for example from any "tile number" calculator. A tile
outside the area answers 204 or 404, which is normal.

### Step 9. Monthly update (a repo change)

A new command, `./scripts/dev.sh maps-update`, so the update is one line, like the other server commands:

1. Take yesterday's build date (the builds page keeps one week).
2. Extract the same box to `parklane-new.pmtiles`.
3. Check it with `show`. If it fails, stop and keep the old file.
4. Rename `parklane.pmtiles` to `parklane-prev.pmtiles`, then `parklane-new.pmtiles` to `parklane.pmtiles`.
5. `docker compose restart maps`. go-pmtiles keeps the file's index in memory, so it needs a restart to see the new file.
6. Check `http://127.0.0.1:8090/parklane.json` answers.

The box and zoom are settings in `backend/.env` (`MAPS_BBOX`, `MAPS_MAXZOOM`), so the script and step 4 always
agree. Run it once a month from cron:

```
0 4 1 * *  cd /home/ems-server/EMS/repo/Park-Lane_Mobile_app && ./scripts/dev.sh maps-update >> /var/log/parklane-maps.log 2>&1
```

**Going back:** rename `parklane-prev.pmtiles` to `parklane.pmtiles` and `docker compose restart maps`.

**Backups:** not needed. The file can always be downloaded again.

## 5. Repo changes this plan makes

| File | Change |
|---|---|
| `backend/compose.yaml` | The `maps` service (step 6) |
| `backend/.env.example` | `MAPS_IMAGE`, `MAPS_PORT`, `MAPS_TILES_DIR`, `MAPS_BBOX`, `MAPS_MAXZOOM` |
| `scripts/dev.sh` | `maps-update` (step 9) |
| `docs/production.md`, `docs/on_server.md` | The setup steps above, once they have worked on the server |

No backend code changes, no new top-level folder.

## 6. What is not covered

- **Address search** ("type an address") and **directions**: not part of Protomaps. Family Circle uses neither today.
- **Satellite photos**: not included.
- **Places outside the area**: the map is empty there, but pins still show. If people travel abroad often, a
  second, low-detail world file can be added later (check its size with `--dry-run` first).

## 7. Order of work

1. Owner decides S1 and S2.
2. Steps 1–5 on the server (DNS, folders, download, fonts). About an hour, most of it the download.
3. Developer makes the repo changes (steps 6 and 9), commits, merges.
4. Steps 6–8 on the server.
5. The app plan's phase 1 points at `https://maps.ems-iot.com`.

## 8. Sources

- Daily builds and their one-week retention: <https://docs.protomaps.com/basemaps/downloads>
- `pmtiles` CLI (`extract`, `show`, `serve`, `--public-url`, `--cors`): <https://docs.protomaps.com/pmtiles/cli>
- Fonts and icons: <https://docs.protomaps.com/basemaps/maplibre>, <https://github.com/protomaps/basemaps-assets>
