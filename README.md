# CPRED Netrunner LoD Map

Edytor mapy taktycznej oraz Architektury Sieciowej (Netrunning) dla Mistrza Gry w Cyberpunk RED.

## Uruchomienie (produkcja, Docker)

```
docker compose up -d --build
```

Aplikacja działa pod adresem http://localhost:8080, a z innych urządzeń w sieci pod `http://<IP komputera>:8080` (IP: `ipconfig`, pole „IPv4 Address”). Jeden kontener Node serwuje aplikację i przekaźnik WebSocket (`/ws`) dla widoku graczy. Zatrzymanie: `docker compose down`.

Linki dla graczy (panel Prezentacja) używają adresu serwera w sieci lokalnej. W Dockerze kontener nie widzi IP hosta, więc podaj go zmienną `LAN_URL` (po przecinku, patrz zakomentowany przykład w `docker-compose.yml`), np. `LAN_URL=http://192.168.1.20:8080`. Bez Dockera adresy są wykrywane automatycznie.

Bez Dockera: `npm run build`, potem `npm run serve` (port 8080, zmienna `PORT`).

### Publiczny adres (Cloudflare quick tunnel)

```
docker compose --profile tunnel up -d
```

Kontener `tunnel` (cloudflared) wystawia aplikację pod losowym adresem `https://<nazwa>.trycloudflare.com`, który serwer podaje w `GET /api/info` (`tunnelUrl`). Adres jest publiczny: dostęp do pokoju chroni tylko tajny kod pokoju, a każda wiadomość jest walidowana i limitowana. Adres zmienia się przy każdym uruchomieniu tunelu.

## Development

```
npm install
npm run dev      # Vite, http://localhost:5173
npm run relay    # przekaźnik WebSocket + /api/info na porcie 8797 (Vite proxuje /ws i /api)
npm test
npm run lint
npm run typecheck
npm run build
```

Aby widok graczy działał w trakcie developmentu, uruchom równolegle `npm run dev` i `npm run relay`.

## Dostęp z innych urządzeń w sieci

Telefon lub laptop w tej samej sieci Wi-Fi otwiera `http://<IP>:8080` (Docker / `npm run serve`) albo `http://<IP>:5173` (`npm run dev`). Zapora Windows może blokować połączenia przychodzące. Zezwól na port tylko w sieci lokalnej (PowerShell jako administrator):

```
New-NetFirewallRule -DisplayName "CPRED Netrunner" -Direction Inbound -Protocol TCP -LocalPort 8080 -RemoteAddress LocalSubnet -Action Allow -Profile Any
```

W trybie developerskim wystarczy port 5173 (`-LocalPort 5173`) – Vite przekazuje `/ws` i `/api` do przekaźnika lokalnie.

## Przekaźnik WebSocket

Protokół i limity opisuje `src/shared/relayProtocol.ts` (wspólny dla serwera i klienta). Serwer nie przechowuje stanu poza członkostwem w pokojach i nie loguje kodów pokoi ani treści wiadomości.

## Stack

React 19, TypeScript, Vite, Tailwind CSS, shadcn/ui, Vitest; serwer Node (`node:http` + `ws`) w Dockerze.

## Prawa autorskie

TreĹ›ci podrÄ™cznika Cyberpunk RED naleĹĽÄ… do R. Talsorian Games / Black Monk. Projekt jest nieoficjalny, tworzony przez fanĂłw i niezwiÄ…zany z wydawcÄ….

Kod projektu jest udostÄ™pniony na licencji MIT (plik `LICENSE`).
