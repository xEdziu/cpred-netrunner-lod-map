# CPRED Netrunner LoD Map

Edytor mapy taktycznej oraz Architektury Sieciowej (Netrunning) dla Mistrza Gry w Cyberpunk RED.

## Uruchomienie w Dockerze

```
docker compose up -d --build
```

Aplikacja bÄ™dzie dostÄ™pna pod adresem http://localhost:8080. Zatrzymanie: `docker compose down`.

## Development

```
npm install
npm run dev
npm test
npm run lint
npm run typecheck
npm run build
```

## Dostêp z innych urz¹dzeñ w sieci

1. SprawdŸ adres IP komputera: `ipconfig`, pole "IPv4 Address" (adapter Wi-Fi/Ethernet, np. 192.168.x.x).
2. Na telefonie lub laptopie w tej samej sieci Wi-Fi otwórz `http://<IP>:8080` (Docker) albo `http://<IP>:5173` (`npm run dev`).
3. Zapora Windows Defender mo¿e zapytaæ o zgodê lub wymagaæ odblokowania portu. Zezwalaj tylko w sieci prywatnej.

## Stack

React 19, TypeScript, Vite, Tailwind CSS, shadcn/ui, Vitest; serwowane przez nginx w Dockerze.

## Prawa autorskie

TreÅ›ci podrÄ™cznika Cyberpunk RED naleÅ¼Ä… do R. Talsorian Games / Black Monk. Projekt jest nieoficjalny, tworzony przez fanÃ³w i niezwiÄ…zany z wydawcÄ….

Kod projektu jest udostÄ™pniony na licencji MIT (plik `LICENSE`).
