# CPRED Netrunner LoD Map

Edytor mapy taktycznej oraz Architektury Sieciowej (Netrunning) dla Mistrza Gry w Cyberpunk RED.

## Uruchomienie (produkcja, Docker)

```
docker compose up -d --build
```

Aplikacja dzia³a pod adresem http://localhost:8080, a z innych urz¹dzeñ w sieci pod `http://<IP komputera>:8080` (IP: `ipconfig`, pole „IPv4 Address”). Jeden kontener Node serwuje aplikacjê i przekaŸnik WebSocket (`/ws`) dla widoku graczy. Zatrzymanie: `docker compose down`.

Bez Dockera: `npm run build`, potem `npm run serve` (port 8080, zmienna `PORT`).

### Publiczny adres (Cloudflare quick tunnel)

```
docker compose --profile tunnel up -d
```

Kontener `tunnel` (cloudflared) wystawia aplikacjê pod losowym adresem `https://<nazwa>.trycloudflare.com`, który serwer podaje w `GET /api/info` (`tunnelUrl`). Adres jest publiczny: dostêp do pokoju chroni tylko tajny kod pokoju, a ka¿da wiadomoœæ jest walidowana i limitowana. Adres zmienia siê przy ka¿dym uruchomieniu tunelu.

## Development

```
npm install
npm run dev      # Vite, http://localhost:5173
npm run relay    # przekaŸnik WebSocket + /api/info na porcie 8787 (Vite proxuje /ws i /api)
npm test
npm run lint
npm run typecheck
npm run build
```

Aby widok graczy dzia³a³ w trakcie developmentu, uruchom równolegle `npm run dev` i `npm run relay`.

## Dostêp z innych urz¹dzeñ w sieci

Telefon lub laptop w tej samej sieci Wi-Fi otwiera `http://<IP>:8080` (Docker / `npm run serve`) albo `http://<IP>:5173` (`npm run dev`). Zapora Windows mo¿e blokowaæ po³¹czenia przychodz¹ce. Zezwól na port tylko w sieci lokalnej (PowerShell jako administrator):

```
New-NetFirewallRule -DisplayName "CPRED Netrunner" -Direction Inbound -Protocol TCP -LocalPort 8080 -RemoteAddress LocalSubnet -Action Allow -Profile Any
```

W trybie developerskim dodaj analogicznie porty 5173 i 8787 (`-LocalPort 5173,8787`).

## PrzekaŸnik WebSocket

Protokó³ i limity opisuje `src/shared/relayProtocol.ts` (wspólny dla serwera i klienta). Serwer nie przechowuje stanu poza cz³onkostwem w pokojach i nie loguje kodów pokoi ani treœci wiadomoœci.

## Stack

React 19, TypeScript, Vite, Tailwind CSS, shadcn/ui, Vitest; serwer Node (`node:http` + `ws`) w Dockerze.

## Prawa autorskie

TreÅ›ci podrÄ™cznika Cyberpunk RED naleÅ¼Ä… do R. Talsorian Games / Black Monk. Projekt jest nieoficjalny, tworzony przez fanÃ³w i niezwiÄ…zany z wydawcÄ….

Kod projektu jest udostÄ™pniony na licencji MIT (plik `LICENSE`).
