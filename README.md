# CytrusCode Plugin AI

Kompletna aplikacja internetowa do generowania pluginów Minecraft po polsku. Użytkownik opisuje plugin, zewnętrzny model AI tworzy projekt Java, a backend kompiluje go prawdziwym Mavenem do działającego pliku `.jar` (Paper, Purpur, Spigot; Minecraft 1.16.5 – 1.21.11).

> **Najważniejsze: AI wymaga zewnętrznego modelu i klucza API.** Aplikacja nie udaje AI. Bez skonfigurowanego klucza przycisk „Generuj plugin” jest zablokowany, a interfejs pokazuje wyraźny komunikat. Konta, role, panel administratora, baza SQLite, historia, kompilacja, pobieranie plików i ustawienia działają niezależnie od AI.

---

## 1. Co potrafi aplikacja

- **Trzy główne ścieżki:** `/` (aplikacja użytkownika), `/login` (logowanie i rejestracja), `/admin` (osobny panel administratora z własnym wyglądem i menu zakładek). Nie ma innych adresów widoków.
- **Konta:** rejestracja, logowanie loginem lub e-mailem, wylogowanie, trwałe sesje w SQLite, hasła hashowane bcrypt (12 rund), obsługa błędów, role `user` / `admin`, blokowanie kont.
- **Panel `/admin`:** 11 działających zakładek — dashboard i statystyki, lista użytkowników, zarządzanie użytkownikami (dane, e-mail, reset hasła), nadawanie i odbieranie rang (Brak/VIP/SVIP/PRO), blokowanie i odblokowywanie, zarządzanie administratorami, logi aktywności, historia generowania pluginów, ustawienia AI, ustawienia generatora, ustawienia aplikacji. Wszystko zapisuje się w bazie.
- **Generator:** opis po polsku → AI tworzy `plugin.yml`, `config.yml`, `messages.yml` i inne potrzebne pliki tylko wtedy, gdy wynikają z funkcji, oraz klasy Java (komendy, permisje, zdarzenia, GUI, zapis danych). Backend dokłada `pom.xml`, kompiluje Mavenem, sprawdza JAR i automatycznie prosi AI o naprawę błędów kompilacji (konfigurowalna liczba prób).
- **Pobieranie:** „Pobierz plugin .JAR”, „Pobierz źródła ZIP”, lista plików projektu, podgląd kodu Java i konfiguracji z podświetlaniem składni, dziennik Maven. Pliki są prywatne — tylko właściciel projektu.
- **Narzędzia i strefa premium (jak w ServerCreators):** zakładka „Narzędzia” w panelu użytkownika. Darmowe kreatory z podglądem na żywo i eksportem: HEX i gradienty, Kapitalik, Generator MOTD, Prefixy rang (TAB + LuckPerms), Animator tekstu (`animations.yml` dla TAB), Kreator GUI (DeluxeMenus), StartFlag (flagi Aikar), ErrorAnalyzer (analiza błędów z konsoli), Kreator bossbara i Kalkulator zysków sklepu. Strefa premium (ranga VIP, SVIP lub PRO, albo konto administratora): Edytor skinów 64×64 (PNG), Baner lobby (PNG 1200×600), Ikona serwera (`server-icon.png` 64×64), Zmniejszacz grafik (pixel art 8–128 px) i SoundTXT (`sounds.json`). Bez rangi premium kreatory premium są zablokowane i pokazują, jak uzyskać dostęp.
- **Edycja przez rozmowę:** „Dodaj komendę /spawn”, „Zmień wiadomości na kolorowe”, „Dodaj system rang VIP i SVIP”, „Dodaj GUI otwierane komendą /menu”, „Napraw błędy pluginu”. AI dostaje istniejące pliki i zwraca tylko zmiany; projekt nie jest generowany od zera.
- **Kreator serwera (jak w ServerCreators):** zakładka „Kreator serwera” w panelu użytkownika. Wybierasz silnik i wersję, tryb (Survival, SkyBlock, PvP, OneBlock), MOTD z kolorami `&` i HEX (podgląd na żywo), sloty, port, trudność, pamięć RAM, optymalizację i flagi Aikar, system rang VIP/SVIP/PRO (plik dla TAB + komendy LuckPerms) oraz pluginy z katalogu. Możesz dołączyć własne pliki `.JAR` zbudowane w CytrusCode. Panel pokazuje podgląd plików na żywo (`server.properties`, `bukkit.yml`, `spigot.yml`, `start.sh`, `start.bat`, `README.md`), a „Zbuduj paczkę .ZIP” zapisuje gotową paczkę na koncie do ponownego pobrania.
- **Bezpieczeństwo:** właściciel projektu jest sprawdzany przy każdym odczycie, edycji i pobieraniu; zwykły użytkownik dostaje 403 w `/admin` (również bezpośrednio po wpisaniu adresu); hasła bcrypt; tokeny sesji przechowywane jako hash; ciasteczka `HttpOnly`, `SameSite=Lax`; rate limiting logowania i generowania; walidacja ścieżek plików; brak uruchamiania kodu użytkownika.
- **Wygląd:** ciemny motyw (fiolet, pomarańcz, czerń), responsywność, animacje, karty, menu boczne, edytor kodu z numerami linii i kolorowaniem.

---

## 2. Wymagania

| Narzędzie | Wersja | Do czego |
|---|---|---|
| **Node.js** | **22.5+** (zalecane 24) | backend korzysta z wbudowanego `node:sqlite` (`DatabaseSync`) |
| **npm** | 10+ | instalacja zależności |
| **JDK** | **21** (Temurin/OpenJDK) | Maven kompiluje pluginy (`javac`, `jar`); wymagane `JAVA_HOME` |
| **Maven** | **3.9+** | prawdziwa kompilacja `mvn package`; wymagane `MAVEN_BIN` lub `mvn` w `PATH` |
| Internet | — | pobieranie zależności z repozytoriów Paper/Purpur/Spigot oraz połączenie z dostawcą AI |

Gradle nie jest używany — backend używa Maven.

W tym środowisku podglądu JDK 21 i Maven 3.9 są rozpakowane w `/tmp/cytrus-tools`, a plik `.env` w katalogu projektu wskazuje te ścieżki. Na własnym komputerze podaj własne ścieżki do JDK 21 i Mavena.

Sprawdzenie narzędzi:

```bash
node -v          # >= 22.5
java -version    # 21.x
mvn -version     # Apache Maven 3.9.x, Java version 21
```

---

## 3. Uruchomienie lokalne

```bash
npm install
cp .env.example .env    # ustaw JAVA_HOME i MAVEN_BIN
npm run build           # buduje frontend do dist/
npm start               # serwer na http://localhost:3000
```

Tryb deweloperski (API + Vite z hot reloadem):

```bash
npm run dev             # API: 3000, frontend: http://localhost:5173
```

Po każdej zmianie kodu frontendu w trybie produkcyjnym (`npm start`) ponownie uruchom `npm run build`.

### Konfiguracja `.env`

| Zmienna | Opis |
|---|---|
| `PORT` | port serwera (domyślnie `3000`) |
| `JAVA_HOME` | katalog JDK 21, np. `/usr/lib/jvm/temurin-21-jdk` |
| `MAVEN_BIN` | ścieżka do `mvn` lub `mvn` z `PATH` |
| `DATA_DIR` | katalog danych: baza SQLite, JAR-y, ZIP-y, przestrzenie kompilacji (domyślnie `./data`) |
| `APP_SECRET` | sekret do szyfrowania klucza AI (min. 16 znaków). Bez niego tworzony jest `data/.app_secret` |
| `APP_URL` | publiczny adres aplikacji, np. `https://twoja-domena.pl` (ważny dla ochrony Origin i ciasteczek) |
| `ALLOWED_ORIGINS` | dodatkowe dozwolone originy rozdzielone przecinkami (np. `https://twoja-domena.pl`) |
| `COOKIE_SECURE=true` | wymuś ciasteczko `Secure` (gdy aplikacja jest za reverse proxy HTTPS) |
| `ADMIN_USERNAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | opcjonalne konto administratora utworzone przy pierwszym starcie, gdy nie ma jeszcze żadnego admina |
| `SESSION_DAYS` | ważność sesji w dniach (domyślnie 30) |

### Pierwsze konto administratora

- Jeśli w bazie nie ma żadnego administratora, **pierwsze zarejestrowane konto automatycznie otrzymuje rolę `admin`** (i rangę PRO). Kolejne konta są zwykłymi użytkownikami.
- Alternatywnie ustaw `ADMIN_USERNAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` — przy starcie powstanie konto administratora.
- Hasło musi mieć min. 8 znaków, w tym literę i cyfrę.

---

## 4. Konfiguracja AI (wymagana do generowania)

1. Zaloguj się jako administrator i wejdź na `/admin` → **Ustawienia AI**.
2. Wybierz dostawcę:
   - **OpenAI i API zgodne z OpenAI** — wysyła `POST {baseUrl}/chat/completions` z nagłówkiem `Authorization: Bearer <klucz>`. Działa z OpenAI, OpenRouter, Groq, DeepSeek, Together, lokalnym Ollama itp.
   - **Anthropic** — wysyła `POST {baseUrl}/v1/messages` z `x-api-key` i `anthropic-version`.
3. Podaj **adres API**, **nazwę modelu**, **klucz API**, temperaturę (0–1,5) i limit tokenów odpowiedzi (256–32000; dla większych pluginów 8000–16000).
4. Kliknij **Zapisz ustawienia AI**, a następnie **Testuj połączenie**. Test wysyła krótkie zapytanie do modelu i pokazuje wynik lub błąd (401 — zły klucz, 404 — zły model/adres, 429 — limit).
5. Wróć do `/` i wygeneruj plugin.

Przykładowe konfiguracje:

| Dostawca | Base URL | Przykładowy model |
|---|---|---|
| OpenAI | `https://api.openai.com/v1` | `gpt-4.1-mini` |
| OpenRouter | `https://openrouter.ai/api/v1` | `openai/gpt-4o-mini` |
| Anthropic | `https://api.anthropic.com` | `claude-3-5-sonnet-latest` |
| Ollama (lokalnie) | `http://localhost:11434/v1` | `qwen2.5-coder:14b` |

W panelu są przyciski presetów, które ustawiają dostawcę, adres i przykładowy model. Możesz wpisać dowolny model obsługiwany przez swojego dostawcę.

### Jak chroniony jest klucz

- Klucz jest szyfrowany algorytmem **AES-256-GCM** kluczem wyprowadzonym przez `scrypt` z `APP_SECRET` (lub `data/.app_secret`).
- API nigdy nie zwraca klucza — tylko zamaskowany podgląd (`tes••••••••3456`).
- Klucz nie trafia do logów aktywności ani do plików projektów.
- `APP_SECRET` musi być stały między restartami. Jeśli go zmienisz, zapisany klucz stanie się nieczytelny — panel pokaże ostrzeżenie i trzeba będzie wpisać klucz ponownie.

### Gdy brakuje klucza

- `/api/public/config` zwraca `ai.configured: false` i powód.
- Generator pokazuje bursztynowy baner „Generowanie AI nie jest skonfigurowane”, a przycisk „Generuj plugin” jest nieaktywny.
- `POST /api/projects/generate` i `POST /api/projects/:id/edit` zwracają `503` z kodem `AI_NOT_CONFIGURED`.
- Reszta aplikacji działa normalnie.

---

## 5. Jak działa generowanie i kompilacja

1. Użytkownik wybiera serwer (Paper/Purpur/Spigot), wersję Minecraft (1.16.5–1.21.11) i wpisuje opis po polsku.
2. Backend tworzy zadanie w kolejce (jedna kompilacja naraz) i zapisuje je w tabelach `projects`, `builds`, `generations`.
3. Model dostaje systemowy prompt z twardymi zasadami (tylko potrzebne pliki, poprawne `plugin.yml`, rejestracja komend i listenerów, zapis danych w `getDataFolder()`, brak NMS i zewnętrznych bibliotek, zgodność z wybraną wersją Javy) i musi zwrócić **wyłącznie JSON**:
   ```json
   {
     "name": "CytrusLogin",
     "artifactName": "CytrusLogin",
     "mainClass": "pl.cytruscode.login.CytrusLoginPlugin",
     "summary": "Co powstało...",
     "files": [{ "path": "src/main/java/...", "content": "..." }],
     "deleteFiles": []
   }
   ```
4. Backend waliduje ścieżki (tylko `src/main/java/*.java` i `src/main/resources/*.{yml,yaml,json,properties,txt,md}`, bez `..`, bez plików ukrytych, bez `pom.xml`), limity plików i rozmiaru, parsuje `plugin.yml`, pilnuje `main`, `name`, `api-version` oraz istnienia klasy głównej.
5. `pom.xml` jest generowany przez backend (AI nie może go zmienić):
   - `paper-api`, `purpur-api` lub `spigot-api` w zakresie `provided`,
   - `maven.compiler.release` dobrane do wersji: 1.16.5–1.17.1 → 8/16, 1.18–1.20.4 → 17, 1.20.5+ → 21,
   - repozytoria PaperMC, PurpurMC i SpigotMC.
6. Kompilacja: `mvn -B -ntp -Dstyle.color=never -DskipTests package` w osobnym katalogu roboczym `data/workspaces/build-<id>-...`, z limitem czasu (domyślnie 240 s) i ograniczonym środowiskiem procesu. **Kod użytkownika nie jest uruchamiany.**
7. Po sukcesie backend sprawdza, czy JAR zawiera `plugin.yml` i klasy (`jar tf`), kopiuje go do prywatnego katalogu `data/artifacts/` i tworzy ZIP źródeł (`pom.xml` + pliki + README).
8. Jeśli kompilacja się nie uda, a błąd wygląda na błąd kodu, backend wysyła pliki i log Maven do AI („NAPRAWA BŁĘDÓW KOMPILACJI”) i ponawia kompilację — domyślnie do 2 razy. Błędy pobierania zależności i timeouty nie są wysyłane do AI.
9. W trybie edycji prompt zawiera wszystkie istniejące pliki i polecenie użytkownika; AI zwraca tylko zmienione/nowe pliki oraz `deleteFiles`. Projekt nie jest tworzony od zera. Polecenie „Napraw błędy pluginu” (lub przycisk przy nieudanej kompilacji) wysyła do AI log ostatniej nieudanej kompilacji.

### Dobór zależności API

| Serwer | Sytuacja | Zależność |
|---|---|---|
| Paper | zwykłe wersje | `io.papermc.paper:paper-api:<mc>-R0.1-SNAPSHOT` |
| Paper | 1.16.5 | `com.destroystokyo.paper:paper-api:1.16.5-R0.1-SNAPSHOT` |
| Paper | 1.21.2 (brak API Paper) | `org.spigotmc:spigot-api:1.21.2-R0.1-SNAPSHOT` |
| Purpur | zwykłe wersje | `org.purpurmc.purpur:purpur-api:<mc>-R0.1-SNAPSHOT` |
| Purpur | 1.17, 1.20.3 (brak API Purpur) | `io.papermc.paper:paper-api:<mc>-R0.1-SNAPSHOT` |
| Purpur | 1.21.2 | `org.spigotmc:spigot-api:1.21.2-R0.1-SNAPSHOT` |
| Spigot | wszystkie wersje | `org.spigotmc:spigot-api:<mc>-R0.1-SNAPSHOT` |

Fallback jest widoczny w dzienniku kompilacji. Wszystkie wersje z listy 1.16.5–1.21.11 są dostępne w UI.

### Bezpieczeństwo pobierania

- JAR i ZIP są wydawane wyłącznie przez `GET /api/builds/:id/download/jar` i `/source`.
- Endpoint sprawdza sesję oraz to, czy projekt należy do zalogowanego użytkownika (inny użytkownik dostaje `404`).
- Katalog `data/` nie jest serwowany statycznie; nazwy plików są budowane po stronie serwera, a ścieżki ograniczane do `data/artifacts/`.
- Pobranie działa tylko dla udanych kompilacji. Wcześniejsze wersje JAR pozostają dostępne po kolejnych edycjach.

---

## 6. Ścieżki i API

Widoki (tylko te trzy):

- `/` — aplikacja użytkownika z menu: Generator pluginów, Kreator serwera, Narzędzia, Moje projekty, Historia pluginów, Mój profil, Ustawienia konta, Pobieranie plików JAR (sekcje przełączane bez zmiany adresu).
- `/login` — logowanie i rejestracja. Zalogowany użytkownik jest przekierowywany dalej.
- `/admin` — panel administratora. Wejście bez sesji → przekierowanie na `/login`; zwykły użytkownik → `403`; panel jest też niedostępny przez API dla zwykłych użytkowników.

API (wewnętrzne, pod `/api`): m.in. `/api/auth/*`, `/api/account/*`, `/api/projects/*`, `/api/builds`, `/api/generations`, `/api/server-builder/*` (catalog, preview, build), `/api/server-packs/*` (lista, pobieranie ZIP, usuwanie), `/api/admin/*` (stats, users, logs, generations, settings). Szczegóły w kodzie `server/routes/`.

---

## 7. Testy

Testy wymagają JDK 21 i Mavena. W środowisku podglądu:

```bash
JAVA_HOME=/tmp/cytrus-tools/jdk MAVEN_BIN=/tmp/cytrus-tools/maven/bin/mvn npm test
# lub po ustawieniu zmiennych w .env / powłoce:
npm test
```

`npm test` uruchamia `tests/integration.test.mjs` (13 testów). Test integracyjny stawia **lokalny serwer mock AI** (zgodny z OpenAI), konfiguruje go przez panel admina i przechodzi cały przepływ:

- ścieżki, nagłówki bezpieczeństwa, `/admin` dla anonima i zwykłego użytkownika,
- rejestrację, logowanie, role, sesje, blokady, ochranianie ostatniego administratora,
- szyfrowanie klucza AI, brak wycieku klucza, test połączenia,
- **prawdziwą kompilację Maven** przykładu „CytrusLogin” (Paper 1.21.4): `plugin.yml`, `config.yml`, `messages.yml`, 6 klas Java → `CytrusLogin.jar`,
- weryfikację zawartości JAR (`plugin.yml`, klasy) i ZIP źródeł (`pom.xml`, źródła),
- prywatność projektów i plików (inny użytkownik i anonim nie pobiorą JAR/ZIP),
- edycję przez rozmowę „Dodaj komendę /spawn” → nowy plik `SpawnCommand.java`, 10 plików projektu, `CytrusLogin-v2.jar` z klasą `SpawnCommand` i zachowanymi starymi klasami,
- automatyczną naprawę celowego błędu kompilacji przez AI (`AutoFixPlugin`),
- rangi, blokowanie/odblokowanie, nadawanie/odbieranie admina, reset hasła, logi, historię generowań,
- ustawienia generatora i aplikacji (m.in. wyłączenie rejestracji),
- profil, zmianę hasła, wylogowanie innych sesji, usunięcie konta,
- brak klucza AI → `503 AI_NOT_CONFIGURED` przy zachowaniu działania reszty aplikacji,
- odrzucanie path traversal i niepoprawnego JSON od AI.

Wynik testów w tym projekcie: **13/13 zaliczonych** (czas ok. 43 s po pobraniu zależności Maven). Test używa mocka AI wyłącznie do sprawdzenia integracji; nie jest to prawdziwy model.

Dodatkowo test kompilacji minimalnego pluginu na skrajnych celach:

```bash
npm run test:compile
# opcjonalnie wybrane cele:
node scripts/compile-fixture.mjs Paper:1.16.5 Purpur:1.21.11 Spigot:1.20.4
```

Sprawdzone cele (wszystkie skompilowane poprawnie, 13/13):

- Paper 1.16.5 (Java 8, legacy `com.destroystokyo.paper`), 1.20.4, 1.21.2 (fallback Spigot), 1.21.11 (Java 21),
- Purpur 1.16.5, 1.17 (fallback Paper), 1.20.3 (fallback Paper), 1.21.2 (fallback Spigot), 1.21.11,
- Spigot 1.16.5, 1.18.2, 1.20.4, 1.21.11.

Pierwsza kompilacja pobiera zależności do lokalnego repozytorium Maven (`~/.m2/repository`), więc trwa dłużej niż kolejne.

---

## 8. Struktura projektu

```text
.
├── client/                       # React + Vite (jeden SPA, trzy ścieżki)
│   ├── src/App.jsx               # routing po stronie klienta
│   ├── src/pages/Login.jsx       # /login
│   ├── src/pages/UserApp.jsx     # / (menu i sekcje)
│   ├── src/pages/Generator.jsx   # generator + workspace (rozmowa, kod, dziennik)
│   ├── src/pages/ServerBuilder.jsx # kreator paczki serwera (podglad na zywo + ZIP)
│   ├── src/pages/Tools.jsx       # narzedzia + strefa premium (ranga VIP/SVIP/PRO lub admin)
│   ├── src/pages/*.jsx           # Projekty, Historia, Pobieranie, Profil, Konto
│   ├── src/admin/AdminApp.jsx    # /admin (11 zakładek)
│   ├── src/admin/*.jsx           # Dashboard, użytkownicy, logi, historia, ustawienia
│   ├── src/components/           # Logo, Toast, Modal, CodeViewer (highlight)
│   └── src/styles.css            # pełny motyw i responsywność
├── server/
│   ├── index.js                  # start serwera, seed admina, odzyskiwanie zadań
│   ├── app.js                    # Express, helmet, CSP, ochrona Origin, trasy widoków
│   ├── db.js                     # SQLite (node:sqlite), schemat, ustawienia, logi
│   ├── auth.js                   # bcrypt, sesje, middleware, walidacje
│   ├── crypto.js                 # AES-256-GCM dla klucza AI
│   ├── routes/                   # auth, account, projects, serverbuilder, admin
│   └── services/
│       ├── ai.js                 # warstwa dostawców AI (OpenAI-compatible, Anthropic)
│       ├── generator.js          # prompty, walidacja outputu, kolejka, pętla napraw
│       ├── serverpack.js         # generator paczki serwera (configi, skrypty, rangi, ZIP)
│       └── maven.js              # pom.xml, uruchamianie Maven, walidacja JAR, ZIP
├── scripts/compile-fixture.mjs   # test kompilacji na wybranych celach
├── tests/integration.test.mjs    # testy end-to-end z prawdziwym Mavenem
├── tests/fixtures/login/         # przykładowy plugin CytrusLogin (do testów)
├── tests/fixtures/login-edit/    # zmiany edycyjne /spawn (do testów)
├── dist/                         # zbudowany frontend (npm run build)
├── data/                         # runtime: SQLite, artifacts, workspaces (gitignore)
├── Dockerfile                    # obraz produkcyjny (Node 24 + JDK 21 + Maven 3.9)
├── docker-compose.yml            # aplikacja + Caddy (HTTPS) + wolumen /data
├── Caddyfile                     # reverse proxy dla domeny z DOMAIN
├── .env.production.example       # wzor .env dla docker compose
├── .env.example
└── README.md
```

Tabele SQLite: `users`, `sessions`, `projects`, `project_files`, `builds`, `generations`, `server_packs`, `activity_logs`, `settings`.

---

## 9. Wdrożenie na stałym hostingu (zamiast tymczasowego tunelu)

Tymczasowy tunel `trycloudflare.com` (cloudflared quick tunnel) służy tylko do podglądu. Gdy tunel straci połączenie, przeglądarka pokazuje błąd Cloudflare **530** (błąd origin/tunelu), mimo że aplikacja działa. Na stałym hostingu z własną domeną ten błąd nie występuje.

### Pliki wdrożeniowe w repozytorium

| Plik | Rola |
|---|---|
| `Dockerfile` | obraz produkcyjny: Node 24 + zbudowany frontend `dist/` + JDK 21 (Temurin) + Maven 3.9, dane w `/data` |
| `docker-compose.yml` | aplikacja + Caddy (automatyczny HTTPS) + wolumen `cytrus-data` |
| `Caddyfile` | reverse proxy dla domeny z `DOMAIN` |
| `.env.production.example` | wzór pliku `.env` dla compose (`DOMAIN`, `APP_SECRET`, `ADMIN_*`) |
| `.dockerignore` | nie kopiuje do obrazu `node_modules`, `data/`, `.env`, testów |

### Wariant A — VPS z Docker Compose (polecany, najtaniej)

Wymagania: VPS z 2 GB RAM (minimum 1 GB), Docker + Docker Compose, domena wskazująca na IP serwera (rekord A), otwarte porty 80 i 443.

```bash
# na serwerze (np. Ubuntu 24.04):
sudo apt-get update && sudo apt-get install -y docker.io docker-compose-v2
git clone <repozytorium> /opt/cytruscode && cd /opt/cytruscode   # albo skopiuj pliki przez scp
cp .env.production.example .env
nano .env      # ustaw DOMAIN, APP_SECRET (openssl rand -hex 32), ADMIN_PASSWORD
docker compose up -d --build
docker compose logs -f app
```

Aplikacja będzie pod `https://DOMAIN`. Caddy sam wystawi certyfikat Let's Encrypt. Jeżeli masz domenę w Cloudflare, ustaw rekord DNS jako **DNS only** (szara chmurka, bez proxy) — wtedy nie ma błędów 520–530 z Cloudflare. `APP_URL` ustawia się automatycznie z `DOMAIN`.

Kopia zapasowa danych: `docker run --rm -v cytruscode_cytrus-data:/data -v $(pwd):/backup alpine tar czf /backup/cytrus-data.tgz -C /data .`

Gdzie kupić VPS: Hetzner (CX22, ok. 4 €/mies.), OVH, DigitalOcean, Vultr. Wystarczy 2 vCPU / 2 GB RAM / 20 GB dysku — kompilacje Maven i JVM potrzebują ok. 1 GB RAM.

### Wariant B — Render / Railway / Fly.io (Dockerfile + wolumen)

- **Render** (Web Service → Docker): dodaj Persistent Disk zamontowany w `/data` (wymaga płatnego planu; darmowy plan bez dysku traci bazę po restarcie). Health check: `/api/health`. Zmienne: `NODE_ENV=production`, `APP_SECRET`, `APP_URL=https://<adres>.onrender.com`, `COOKIE_SECURE=true`. Minimum 1 GB RAM (plan Starter).
- **Railway** (Deploy from Dockerfile): dodaj Volume montowany w `/data` i te same zmienne. Railway sam obsługuje HTTPS.
- **Fly.io**: `fly launch --dockerfile Dockerfile`, `fly volumes create cytrus_data -s 3`, zamontuj wolumen w `/data` w `fly.toml`, ustaw sekrety `fly secrets set APP_SECRET=... APP_URL=... COOKIE_SECURE=true`. Pamięć: `fly scale memory 2048`.

W każdym z tych hostingów nie ma cloudflared quick tunnel, więc błąd 530 nie występuje. Katalog `/data` musi być na trwałym dysku — tam są baza SQLite, JAR-y, paczki ZIP i przestrzenie kompilacji.

### Lista kontrolna produkcji

1. Ustaw `NODE_ENV=production`, `APP_URL=https://twoja-domena.pl`, stały `APP_SECRET` (min. 32 losowe znaki) oraz `COOKIE_SECURE=true`, jeśli aplikacja działa za HTTPS.
2. Reverse proxy powinien przekazywać `Host` i `X-Forwarded-Proto: https`. Ochrona Origin porównuje `Origin` z hostem żądania, `APP_URL`, `ALLOWED_ORIGINS` i `X-Forwarded-Host`.
3. Uruchamiaj za reverse proxy (nginx/Caddy) z HTTPS; nie udostępniaj publicznie katalogu `data/` ani portu bezpośrednio, jeśli to możliwe.
4. Obraz Dockera ma wbudowane JDK 21 i Maven 3.9; przy uruchomieniu bez Dockera zainstaluj je na serwerze i upewnij się, że proces aplikacji ma uprawnienia do `~/.m2` i `DATA_DIR`.
5. Nie ustawiaj `ADMIN_PASSWORD` w repozytorium; użyj sekretów środowiska. Zmień hasło po pierwszym logowaniu.
6. Regularnie rób kopię katalogu `data/` (baza SQLite + artefakty). Limit dysku: JAR-y są małe (kilkadziesiąt KB), ale repozytorium Maven i przestrzenie robocze mogą zajmować setki MB.
7. W trybie `NODE_ENV=production` wyjątek podglądu `*.freebuff.site` jest wyłączony — dozwolone są tylko jawne originy.

---

## 10. Rozwiązywanie problemów

| Objaw | Przyczyna i rozwiązanie |
|---|---|
| „Generowanie AI nie jest skonfigurowane” | Brak klucza/modelu. `/admin` → Ustawienia AI → zapisz i przetestuj. |
| `503 AI_NOT_CONFIGURED` | To samo po stronie API. |
| Błąd 401/403 od dostawcy AI | Zły klucz API lub brak uprawnień klucza. Wpisz klucz ponownie i użyj „Testuj połączenie”. |
| Błąd 404 od dostawcy AI | Zły adres API lub nazwa modelu. Sprawdź preset i model. |
| „Nie można połączyć się z dostawcą AI” | Serwer nie ma dostępu do internetu / lokalnego modelu; sprawdź firewall i Base URL. |
| Kompilacja: „Nie udało się pobrać zależności…” | Brak internetu, zły `JAVA_HOME`/`MAVEN_BIN` lub niedostępne repozytorium. Sprawdź `mvn -version` i połączenie z `repo.papermc.io`, `repo.purpurmc.org`, `hub.spigotmc.org`. |
| „Kompilacja przekroczyła limit czasu” | Zwiększ limit w Ustawieniach generatora (pierwsza kompilacja pobiera zależności). |
| Frontend pokazuje 503 „Frontend nie jest zbudowany” | Uruchom `npm run build` i zrestartuj `npm start`. |
| `403 Żądanie z niedozwolonego źródła` | Otwierasz aplikację pod innym hostem niż zapisany. Ustaw `APP_URL` lub `ALLOWED_ORIGINS`; w trybie deweloperskim dozwolony jest podgląd `pv-*.freebuff.site`. |
| Brak przycisku pobierania | Projekt nie ma jeszcze udanej kompilacji. Sprawdź dziennik Maven i użyj „Napraw błędy pluginu” lub popraw opis. |
| Zapisany klucz AI „nieczytelny” | Zmienił się `APP_SECRET` lub `data/.app_secret`. Wpisz klucz ponownie. |
| Model zwraca ucięty JSON | Zwiększ „Maksymalna liczba tokenów odpowiedzi” (np. 12000–16000), użyj modelu lepszego w kodzie lub uprość opis. |
| Błąd 530 w przeglądarce | Tunel `trycloudflare.com` stracił połączenie (to nie błąd aplikacji). Odśwież stronę albo wdróż aplikację na stałym hostingu (rozdział 9). |
| Kreator serwera: brak cudzych `.jar` w paczce | Kreator nie pobiera automatycznie pluginów z internetu — w paczce jest lista z linkami do oficjalnych stron (`plugins/PLUGINS.txt`). Twoje pluginy z CytrusCode (udane kompilacje) są dołączane automatycznie. |

---

## 11. Ograniczenia i uwagi

- Jakość wygenerowanego pluginu zależy od modelu AI. Aplikacja wymusza poprawność struktury, ścieżek, `plugin.yml` i kompilację, ale nie uruchamia pluginu na serwerze Minecraft. Test „na żywo” wykonaj na serwerze testowym Paper/Purpur/Spigot.
- Kompilacja używa wyłącznie Mavena; Gradle nie jest obsługiwany.
- AI może potrzebować kilku poleceń edycyjnych dla bardzo rozbudowanych pluginów; limit rozmiaru projektu i liczby plików jest konfigurowalny w Ustawieniach generatora.
- Testy integracyjne używają lokalnego mocka AI; prawdziwe generowanie wymaga klucza API i zostało sprawdzone wyłącznie na poziomie kodu warstwy dostawców (OpenAI-compatible i Anthropic), bez rzeczywistego obciążenia zewnętrznego modelu.
- Aplikacja nie wysyła e-maili (brak weryfikacji e-mail przy rejestracji); `app_support_email` jest wyświetlany w stopce jako kontakt.
- Kreator serwera nie pobiera automatycznie pluginów ani pliku serwera (Paper/Purpur/Spigot) — generuje konfigurację, skrypty startowe, rangi i listę linków. Plik `plugins/TAB/groups.yml` i komendy LuckPerms to propozycja konfiguracji — sprawdź je na swoim serwerze.
