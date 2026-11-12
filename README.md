# CPRED Netrunner LoD Map

Edytor mapy taktycznej oraz Architektury Sieciowej (Netrunning) dla Mistrza Gry w Cyberpunk RED.

## Uruchomienie w Dockerze

```
docker compose up -d --build
```

Aplikacja będzie dostępna pod adresem http://localhost:8080. Zatrzymanie: `docker compose down`.

## Development

```
npm install
npm run dev
npm test
npm run lint
npm run typecheck
npm run build
```

## Dostęp z innych urządzeń w sieci

1. Sprawdź adres IP komputera: `ipconfig`, pole „IPv4 Address” (adapter Wi-Fi/Ethernet, np. 192.168.x.x).
2. Na telefonie lub laptopie w tej samej sieci Wi-Fi otwórz `http://<IP>:8080` (Docker) albo `http://<IP>:5173` (`npm run dev`).
3. Zapora Windows Defender może blokować połączenia przychodzące. Zezwól na port tylko w sieci prywatnej (PowerShell jako administrator):

   ```
   New-NetFirewallRule -DisplayName "cpred-map 8080" -Direction Inbound -Protocol TCP -LocalPort 8080 -Profile Private -Action Allow
   ```

   Sieć Wi-Fi musi mieć w Windows profil „Prywatna”, nie „Publiczna”.

## Stack

React 19, TypeScript, Vite, Tailwind CSS, shadcn/ui, Vitest; serwowane przez nginx w Dockerze.

## Prawa autorskie

Treści podręcznika Cyberpunk RED należą do R. Talsorian Games / Black Monk. Projekt jest nieoficjalny, tworzony przez fanów i niezwiązany z wydawcą.

Kod projektu jest udostępniony na licencji MIT (plik `LICENSE`).
