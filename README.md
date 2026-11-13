# CPRED Netrunner LoD Map

Narzędzie webowe dla Mistrza Gry (MG) w Cyberpunk RED: edytor mapy taktycznej połączony z Architekturą Sieci (Netrunning), Cyberdeckiem i trackerem walki. MG prowadzi sesję w przeglądarce, a gracze dołączają ze swoich telefonów i laptopów przez link lub kod QR i widzą tylko to, co MG im odsłoni.

## Główne funkcje

- Mapa taktyczna: kształty, linie, tekst, obrazy, ściany, obszary (osłona, trudny teren), siatka w metrach.
- Tokeny i archetypy: tokeny graczy i przeciwników z gotowymi archetypami.
- Linia wzroku: ściany i przeszkody z wysokością, postawa tokena (stoi / kuca / leży), stożki widzenia przycinane przez ściany, strefy osłony i test „Czy A widzi B?” dla dwóch tokenów.
- Łączenie kształtów: suma, różnica, część wspólna, wykluczenie.
- Biblioteka obiektów: zapisywanie i ponowne wstawianie obiektów, import i eksport do pliku.
- Architektura Sieci: piętra i gałęzie, zawartość pięter (hasła, pliki, węzły kontrolne, Czarny LOD) oraz generator architektury według zasad z podręcznika (poziom trudności, losowanie z ziarnem, log rzutów).
- Cyberdeck: biblioteka kart (Czarny LOD, demony, programy, piętra, własne), import i eksport kart.
- Powiązania urządzeń z węzłami: urządzenie NET na mapie wskazuje węzeł kontrolny w Sieci; punkt dostępu to okrąg, wokół którego tokeny mogą się włamywać.
- Tracker walki: kolejność tur, obrażenia, HP i REZ.
- Prezentacja dla graczy: mgła wojny (odsłanianie obszarów), podgląd „widok gracza”, wskaźnik laserowy MG i graczy.
- Gracze przez sieć lokalną lub tunel: link i kod QR, bez instalacji i bez kont.
- Eksport PNG, SVG i PDF (mapa, Sieć; kilka plików jako ZIP).
- Zapis w przeglądarce (IndexedDB) oraz plik projektu `*.cpred.json`.

## Szybki start dla MG

Wymagany jest Docker.

```
docker compose up -d --build
```

Aplikacja działa pod adresem http://localhost:8080, a z innych urządzeń w sieci pod `http://<IP komputera>:8080` (IP: `ipconfig`, pole „IPv4 Address”). Jeden kontener Node serwuje aplikację i przekaźnik WebSocket (`/ws`) dla widoku graczy.

Zatrzymanie: `docker compose down`.

### Zapora Windows

Zapora może blokować połączenia przychodzące z telefonów. Zezwól na port tylko w sieci lokalnej (PowerShell jako administrator):

```
New-NetFirewallRule -DisplayName "CPRED Netrunner" -Direction Inbound -Protocol TCP -LocalPort 8080 -RemoteAddress LocalSubnet -Action Allow -Profile Any
```

W trybie developerskim (`npm run dev`) wystarczy port 5173 (`-LocalPort 5173`): Vite przekazuje `/ws` i `/api` do przekaźnika lokalnie.

### Adres w sieci lokalnej w Dockerze

Linki dla graczy (panel Prezentacja) używają adresu serwera w sieci lokalnej. Kontener nie widzi IP hosta, więc podaj go zmienną `LAN_URL` (po przecinku, patrz zakomentowany przykład w `docker-compose.yml`), np. `LAN_URL=http://192.168.1.20:8080`. Bez Dockera adresy są wykrywane automatycznie. Adres można też poprawić ręcznie w panelu Prezentacja (pole „Adres serwera w sieci lokalnej”).

### Gracze spoza sieci lokalnej (tunel)

```
docker compose --profile tunnel up -d
```

Kontener `tunnel` (Cloudflare quick tunnel) wystawia aplikację pod losowym adresem `https://<nazwa>.trycloudflare.com`, który serwer podaje w `GET /api/info` (`tunnelUrl`). W panelu Prezentacja pojawia się wtedy wybór „Sieć lokalna” / „Internet (tunel)”. Adres jest publiczny: dostęp do pokoju chroni tylko tajny kod pokoju, a każda wiadomość jest walidowana i limitowana. Adres zmienia się przy każdym uruchomieniu tunelu.

### Bez Dockera

`npm install`, `npm run build`, potem `npm run serve` (port 8080, zmienna `PORT`).

## Prowadzenie sesji krok po kroku

1. Przygotuj scenę: narysuj mapę, wstaw tokeny (gracze, przeciwnicy), obiekty z biblioteki, obszary i ściany.
2. Sieć: zbuduj architekturę ręcznie albo użyj generatora z podręcznika. Karty Czarnego LOD pochodzą z Cyberdecka. Powiąż urządzenia na mapie z węzłami kontrolnymi.
3. Prezentacja: otwórz panel Prezentacja i wybierz scenę, którą widzą gracze. Przełącznik „Podgląd graczy” pokazuje dokładnie to, co dostają gracze.
4. Zaproś graczy: w sekcji „Gracze w sieci” sprawdź, czy „Serwer sieciowy” ma status „połączono”, skopiuj link lub pokaż kod QR. Gracz wpisuje imię i wybiera kolor. „Nowy link” rozłącza wszystkich graczy.
5. Walka: uruchom tracker walki, prowadź tury (`N` i `Shift+N`), wpisuj obrażenia. Gracze mają widok walki; co z HP i REZ widzą, sprawdzisz podglądem „widok gracza”.
6. Mgła i odsłanianie: włącz „Mgła wojny” w panelu Prezentacja; gracze automatycznie widzą to, co widzą ich tokeny, a narzędziami „Odsłoń obszar” / „Zasłoń obszar” z grupy „Mgła” na pasku narzędzi i odsłaniaj teren w miarę postępów drużyny. Wskaźnik laserowy (`Shift+L`) pokazuje graczom miejsce na mapie.

### Gdzie są dane

- Projekt jest zapisywany automatycznie w IndexedDB w przeglądarce MG, na tym komputerze i w tym profilu przeglądarki. Wyczyszczenie danych witryny usuwa projekty.
- Kopię zapasową robisz z menu w nagłówku: „Eksportuj do pliku” (plik `*.cpred.json`); odtwarzasz ją przez „Importuj z pliku…”. Eksportuj projekt po każdej sesji.
- Urządzenia graczy niczego nie przechowują poza imieniem i kolorem (localStorage). Stan sesji idzie z przeglądarki MG przez serwer, który nie zapisuje go na dysku.

## Skróty

Pełna lista: w aplikacji naciśnij `?` (okno „Skróty i pomoc”). Najważniejsze:

| Skrót | Działanie |
| --- | --- |
| `V` / `H` | Zaznaczanie / rączka (przesuwanie widoku) |
| `K` | Token |
| `W` | Ściana |
| `D` / `U` | Urządzenie NET / punkt dostępu |
| `Ctrl+Z`, `Ctrl+Shift+Z` | Cofnij, ponów |
| `Ctrl+D` | Duplikuj zaznaczone |
| `Ctrl+G` / `Ctrl+Shift+G` | Grupuj / rozgrupuj |
| `Ctrl+Alt+U` | Suma kształtów (`Ctrl+Alt+S`, `I`, `X`: różnica, część wspólna, wykluczenie) |
| `N` / `Shift+N` | Następna / poprzednia tura |
| `Shift+L` | Laser MG (gracz: `L`) |

## Rozwiązywanie problemów

- Telefon nie łączy się: sprawdź, czy telefon i komputer są w tej samej sieci Wi-Fi (nie w sieci dla gości), czy zapora zezwala na port 8080 (patrz wyżej) i czy adres w linku zgadza się z IP komputera. W Dockerze ustaw `LAN_URL` lub popraw adres w panelu Prezentacja.
- „Serwer sieciowy: niedostępny (tryb lokalny)”: przekaźnik nie działa. W trybie developerskim uruchom równolegle `npm run relay`; w produkcji użyj Dockera lub `npm run serve`.
- Port 8787 bywa zajęty przez lokalne proxy, dlatego przekaźnik developerski używa portu 8797 (Vite proxuje do niego `/ws` i `/api`).
- Adres tunelu zmienia się przy każdym uruchomieniu; po restarcie tunelu wyślij graczom nowy link.
- Zwykły `http` w sieci lokalnej jest w porządku: aplikacja działa bez HTTPS.

## Dla deweloperów

```
npm install
npm run dev        # Vite, http://localhost:5173
npm run relay      # przekaźnik WebSocket + /api/info na porcie 8797
npm test           # Vitest
npm run lint
npm run typecheck
npm run build
npm run serve      # serwer produkcyjny (dist/ + przekaźnik), port 8080
npm run e2e        # testy end-to-end (Playwright, Edge)
```

Aby widok graczy działał w trakcie developmentu, uruchom równolegle `npm run dev` i `npm run relay`.

Stack: React 19, TypeScript, Vite, Tailwind CSS, shadcn/ui, Konva, Zustand, Vitest; serwer Node (`node:http` + `ws`) w Dockerze.

Protokół i limity przekaźnika opisuje `src/shared/relayProtocol.ts` (wspólny dla serwera i klienta). Serwer nie przechowuje stanu poza członkostwem w pokojach i nie loguje kodów pokoi ani treści wiadomości.

## Prawa autorskie

Treści podręcznika Cyberpunk RED należą do R. Talsorian Games / Black Monk. Projekt jest nieoficjalny, tworzony przez fanów i niezwiązany z wydawcą.

Kod projektu jest udostępniony na licencji MIT (plik `LICENSE`).
