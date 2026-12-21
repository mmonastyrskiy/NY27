# NY27 — зимние конкурсы · Год Козы 2027

Микросервисное веб-приложение: новогодняя витрина конкурсов NY27 с медиатекой для
загрузки, хранения и просмотра фотографий, видео и музыки. 2027 — Год Козы.

- **backend** — FastAPI, Pydantic v2, SQLAlchemy 2, SQLite, Uvicorn.
- **frontend** — Next.js 14 (App Router), React 18, TypeScript.
- **infrastructure** — Docker Compose: `backend` + `frontend`, healthcheck и автозапуск после готовности API.

Контракт проекта и правила разработки — в [AGENTS.md](./AGENTS.md).

## Структура

```text
.
├── AGENTS.md
├── docker-compose.yml
├── backend/
│   ├── app/
│   │   ├── api/            # роутеры /api/v1, зависимости FastAPI
│   │   ├── contests/       # JSON-манифесты конкурсов (ti-cozel.json, emoji.json, music.json)
│   │   ├── core/           # настройки и обработка ошибок
│   │   ├── db/             # Base, движок SQLAlchemy, фабрика сессий
│   │   ├── models/         # ORM-модель Media → таблица media
│   │   ├── schemas/        # Pydantic-схемы
│   │   ├── services/       # загрузка, проверка и выдача медиа
│   │   └── main.py         # create_app(), healthcheck, CORS
│   ├── tests/              # pytest + httpx TestClient
│   ├── resources/          # SQLite: app.db (создаётся при старте)
│   ├── video/              # загруженные видео
│   ├── photo/              # загруженные фото
│   ├── music/              # музыкальные треки; music/meee-lodiya/1.mp3 … 16.mp3 — аудио конкурса №3
│   ├── Dockerfile
│   ├── .dockerignore
│   ├── requirements.txt
│   ├── requirements-dev.txt
│   ├── pyproject.toml      # настройки pytest, ruff, mypy
│   └── .env.example
├── frontend/
│   ├── app/                # App Router: /contests, /media, layout и globals.css
│   ├── components/         # AppShell, Sidebar, Snowfall, MediaGallery, UploadForm, MusicCard, MusicPlayer
│   ├── lib/                # api.ts, contest-*.ts, use-contest.ts, format.ts, navigation.ts, sidebar.ts, snowflakes.ts
│   ├── tests/              # Vitest + Testing Library
│   ├── public/fonts/       # локальные шрифты Manrope и Playfair Display
│   ├── Dockerfile
│   ├── .dockerignore
│   ├── package.json
│   ├── package-lock.json
│   ├── next.config.js
│   ├── tsconfig.json
│   ├── vitest.config.ts
│   └── .env.local.example
├── .gitignore
└── README.md
```

Содержимое `backend/resources/`, `backend/video/`, `backend/photo/`,
`backend/music/` (кроме `.gitkeep`) игнорируется git. Каталог `backend/music/`
существует в репозитории (`.gitkeep`), при старте бэкенд создаёт его, если его
нет. Исключение — картинки первого конкурса `backend/photo/ti-cozel/1.jpg` …
`9.jpg`: это контент репозитория, он хранится в git.

## Запуск через Docker Compose

Требуются Docker и плагин Docker Compose v2.

```bash
docker compose up --build
```

- Frontend: <http://localhost:3000>
- Backend API: <http://localhost:8000>
- Swagger UI: <http://localhost:8000/docs>
- ReDoc: <http://localhost:8000/redoc>

Что происходит при запуске:

1. Собираются два образа; оба контейнера работают не от root.
2. `backend` стартует с `DATABASE_URL=sqlite:///./resources/app.db`, создаёт при необходимости директории хранения (`resources/`, `video/`, `photo/`, `music/`) и таблицу `media`, а также регистрирует в БД новые файлы, найденные в `video/`, `photo/` и `music/`.
3. Compose ждёт успешный healthcheck `GET /health`, после чего запускает `frontend` (`depends_on.condition: service_healthy`).
4. Каталоги `./backend/resources`, `./backend/video`, `./backend/photo`, `./backend/music` монтируются в контейнер (`/app/resources`, `/app/video`, `/app/photo`, `/app/music`), поэтому БД и файлы сохраняются между перезапусками. Внутри образа каталоги принадлежат непривилегированному пользователю `app`.
5. Браузер обращается к API по `NEXT_PUBLIC_API_URL` (`http://localhost:8000`), а серверные компоненты Next.js внутри docker-сети — по внутреннему имени `http://backend:8000` (`API_URL_INTERNAL`).

`NEXT_PUBLIC_API_URL` вшивается в клиентский бандл на этапе сборки и передаётся как build-arg. После его изменения пересоберите образ:

```bash
docker compose up --build
```

Необязательные переменные для `docker compose` можно задать в корневом `.env` (он в `.gitignore`) или в окружении shell:

| Переменная | По умолчанию | Назначение |
| --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | `http://localhost:8000` | Публичный адрес API для браузера |
| `CORS_ORIGINS` | `http://localhost:3000` | Разрешённые Origin через запятую |
| `MAX_UPLOAD_SIZE_MB` | `100` | Максимальный размер файла |
| `APP_UID`, `APP_GID` | `1000` | UID/GID пользователя в образе backend |
| `RANDOM_ORDER` | `1` | `1` — случайный порядок заданий в слайд-шоу; `0` — порядок из API |

На Linux bind-mount директории должны быть доступны для записи пользователю контейнера. Запуск с UID/GID текущего пользователя:

```bash
APP_UID="$(id -u)" APP_GID="$(id -g)" docker compose up --build
```

Остановить стек: `docker compose down`. Данные при этом остаются в каталогах `backend/resources/`, `backend/video/`, `backend/photo/`, `backend/music/`.

## Локальная разработка

### Backend

Нужен Python 3.11+.

```bash
cd backend
python -m venv .venv
# Linux/macOS:
source .venv/bin/activate
# Windows PowerShell:
.venv\Scripts\Activate.ps1

pip install -r requirements-dev.txt
cp .env.example .env          # Windows: Copy-Item .env.example .env
uvicorn app.main:app --reload --port 8000
```

Таблица `media` и директории хранения создаются автоматически при старте приложения. Alembic в текущей версии не используется — для начальной схемы достаточно `Base.metadata.create_all`.

Проверки:

```bash
pytest -v
ruff check .
ruff format --check .
mypy app tests
```

### Frontend

Нужен Node.js 18.17+ (рекомендуется Node 20 LTS).

```bash
cd frontend
npm install
cp .env.local.example .env.local     # Windows: Copy-Item .env.local.example .env.local
npm run dev
```

Приложение откроется на <http://localhost:3000>. Для локального запуска серверных компонентов `API_URL_INTERNAL` не нужен — используется `NEXT_PUBLIC_API_URL`. Эту переменную можно переопределить в `.env.local`, если API доступен по другому адресу.

Проверки:

```bash
npm run lint
npm run typecheck
npm run test
npm run build
```

### Маршруты фронтенда

| Маршрут | Назначение |
| --- | --- |
| `/` | Редирект на `/contests` |
| `/contests` | Главная витрина конкурсов сезона: карточки трёх конкурсов с нумерацией из `number` |
| `/contests/ti-cozel` | Конкурс «Ти – козел. Крылатые фразы»: 9 заданий, проверка ответов |
| `/contests/emoji` | Конкурс «Новогоднее кино по смайликам»: 17 загадок с эмодзи, проверка названий |
| `/contests/music` | Конкурс «Угадай МЕЕЕ-лодию»: 16 песен по мелодии, аудиоплеер и проверка названий |
| `/context-switcher` | Переключатель режима показа: слайд-шоу по одному заданию или все задания сразу для всех конкурсов |
| `/media` | Медиатека: загрузка и общая лента фото, видео и музыки; музыкальные треки показываются карточкой с плеером |

Боковое меню содержит два пункта — «Медиатека» и «Конкурсы». На десктопе оно
закреплено слева и сворачивается до иконок с тултипами, на экранах до 1024px —
выезжает как drawer с оверлеем. Состояние «свёрнуто/развёрнуто» хранится в
`localStorage` под ключом `ny27:sidebar-collapsed`. Снегопад рисуется на `canvas`
(не более 64 частиц), ставится на паузу в скрытой вкладке и отключает анимацию при
`prefers-reduced-motion: reduce`.

### Слайд-шоу конкурсов

По умолчанию страницы всех трёх конкурсов показывают сетку из всех заданий. Если
в браузере установлена cookie **`show-slide=1`** (точное значение), серверная
страница конкурса передаёт клиентской части режим слайд-шоу: одновременно
показывается одно задание, а под ним — кнопки «← Назад» и «Далее →» и счётчик
«Задание X из N». На первом задании кнопка «Назад» недоступна, на последнем —
«Далее». После переключения страница возвращается к началу карточки задания;
открытый лайтбокс картинки закрывается. Переключение не сбрасывает введённые
ответы, решённые задания, прогресс и поздравление: проверка и `localStorage`
остаются общими для конкурса, меняется только то, какие карточки отрисованы.
В музыкальном конкурсе в слайд-шоу остаётся один `MusicCard`/`MusicPlayer`, поэтому
одновременно играет только текущий трек. Значение cookie, отличное от `1`, и
отсутствие cookie означают обычный показ всех заданий.

Если во frontend задана переменная окружения **`RANDOM_ORDER=1`**, серверная
страница конкурса перед передачей заданий в клиент перемешивает их алгоритмом
Фишера — Йетса. Это происходит только в режиме слайд-шоу: без cookie
`show-slide=1` или при `RANDOM_ORDER=0` порядок остаётся таким, как его вернул
API. Перемешивание выполняется на каждый запрос страницы, поэтому после
перезагрузки порядок может быть другим, а при переключении кнопками «Назад» /
«Далее» внутри открытой страницы он стабилен. Идентификаторы, ответы и прогресс
не меняются — они привязаны к `id` вопроса. `GET .../questions` по-прежнему
отдаёт задания в исходном порядке и про флаг не знает. В Docker Compose
переменная по умолчанию равна `1`; укажите `RANDOM_ORDER=0`, чтобы отключить
перемешивание.

Страница **`/context-switcher`** меняет режим для всех конкурсов: кнопки
«Слайд-шоу» и «Все задания» записывают/удаляют cookie `show-slide` с `Path=/`
(срок — год) и обновляют страницу через `router.refresh()`. Текущий режим
показан через `aria-pressed` и текстовый статус. Cookie не является
аутентификацией и не хранит прогресс; ссылка «Режим показа» есть в шапке каждой
страницы конкурса. Сайдбар не меняется — в нём по-прежнему два пункта.

## API

Базовый префикс — `/api/v1`. Формат ошибок доменных исключений: `{"detail": "...", "code": "..."}`.

| Метод | Путь | Описание |
| --- | --- | --- |
| `GET` | `/health` | Проверка доступности сервиса для Docker healthcheck |
| `POST` | `/api/v1/upload/photo` | Загрузка фото, `multipart/form-data`, поле `file`; ответ `201` |
| `POST` | `/api/v1/upload/video` | Загрузка видео, `multipart/form-data`, поле `file`; ответ `201` |
| `POST` | `/api/v1/upload/music` | Загрузка музыки, `multipart/form-data`, поле `file`; ответ `201` |
| `GET` | `/api/v1/media` | Список от новых к старым; параметры `kind=photo\|video\|music`, `folder`, `limit` (1–200), `offset` |
| `GET` | `/api/v1/media/{id}` | Метаданные медиафайла |
| `GET` | `/api/v1/media/{kind}/{filename}` | Содержимое файла (`inline`) с сохранённым MIME-типом; `filename` может содержать путь папки (`contest1/photo.jpg`, `contest1/track.mp3`); для аудио поддерживается HTTP `Range` (`206`) |
| `GET` | `/api/v1/contests` | Список конкурсов по возрастанию `number`: `slug`, `number`, `format` (`image` / `emoji` / `music`), `title`, `subtitle`, `question_count`, `status` (`open` / `soon`) |
| `GET` | `/api/v1/contests/{slug}/questions` | Задания открытого конкурса: для `image` — `id`, `position`, `image` (метаданные медиафайла); для `emoji` — `id`, `position`, `emoji`; для `music` — `id`, `position`, `audio` (метаданные аудиофайла, `kind: "music"`); ответов нет, `null`-поля не сериализуются |
| `POST` | `/api/v1/contests/{slug}/answers` | Проверка ответа: тело `{"question_id": "q04", "answer": "..."}` |

Фото: `jpg`, `jpeg`, `png`, `gif`, `webp` с MIME-типами `image/jpeg`, `image/png`, `image/gif`, `image/webp`.
Видео: `mp4`, `webm`, `mov`, `avi`, `mkv` с MIME-типами `video/mp4`, `video/webm`, `video/quicktime`, `video/x-msvideo`, `video/x-matroska`.

Музыка (канонический MIME при сканировании / допустимые MIME при загрузке):

| Расширение | Канонический MIME | Допустимо при загрузке |
| --- | --- | --- |
| `mp3` | `audio/mpeg` | `audio/mpeg`, `audio/mp3` |
| `m4a` | `audio/mp4` | `audio/mp4`, `audio/x-m4a` |
| `aac` | `audio/aac` | `audio/aac` |
| `ogg` | `audio/ogg` | `audio/ogg` |
| `wav` | `audio/wav` | `audio/wav`, `audio/x-wav`, `audio/wave` |
| `flac` | `audio/flac` | `audio/flac`, `audio/x-flac` |
| `opus` | `audio/opus` | `audio/opus`, `audio/ogg` |

Расширение сравнивается в нижнем регистре. При сканировании MIME берётся
каноническим для расширения, поэтому, например, `track.mp3` всегда получает
`audio/mpeg`, даже если браузер прислал алиас `audio/mp3`. Вид называется только
`music` (`kind=audio` — `422`).

Проверяются расширение, MIME-тип и размер (`MAX_UPLOAD_SIZE_MB`). Файл читается потоково; превышение лимита даёт `413` и не оставляет временных файлов. На диске имя имеет вид `{uuid4}.{ext}`, оригинальное имя хранится в `original_name`. Запись в БД: `media(id, filename, folder, original_name, mime_type, size, kind, created_at)`.

При каждом старте приложения бэкенд рекурсивно обходит `UPLOAD_VIDEO_DIR`, `UPLOAD_PHOTO_DIR` и `UPLOAD_MUSIC_DIR`. Файлы с допустимым для своего каталога расширением, которых ещё нет в таблице `media`, автоматически добавляются в неё. Имя файла в БД — путь относительно корня вида (`contest1/photo.jpg`, `contest1/track.mp3`), в поле `folder` хранится папка (`contest1`; для корня — пустая строка), `original_name` совпадает с именем файла, `size` берётся из файла, `created_at` — из времени изменения файла (UTC), `mime_type` — канонический для расширения. Скрытые файлы и каталоги (начинающиеся с `.`) и файлы с недопустимым расширением пропускаются. Повторный старт не создаёт дублей, а файлы, загруженные через API, при сканировании не дублируются. Наблюдателя за файловой системой нет: чтобы новые файлы появились в медиатеке, перезапустите бэкенд.

Папки внутри `photo/`, `video/` и `music/` можно использовать как категории, например
`music/contest1/`. Список треков только этого конкурса (включая вложенные папки):

```bash
curl 'http://localhost:8000/api/v1/media?kind=music&folder=contest1'
```

Параметр `folder` принимает путь относительно корня вида (`contest1/sub`); ведущие и конечные слеши игнорируются, `..` запрещён. Пустой `folder` возвращает только файлы в корне. На фронтенде для этого есть `fetchMedia({ kind: "music", folder: "contest1" })`, а `mediaUrl(item)` корректно кодирует вложенный путь. Ссылка на файл: `/api/v1/media/photo/contest1/photo.jpg` или `/api/v1/media/music/contest1/track.mp3`.

Примеры загрузки:

```bash
curl -F "file=@photo.jpg;type=image/jpeg" http://localhost:8000/api/v1/upload/photo
curl -F "file=@track.mp3;type=audio/mpeg" http://localhost:8000/api/v1/upload/music
```

Выдача аудио идёт через общий `FileResponse` с заголовком `Content-Disposition: inline`
и поддерживает HTTP `Range`: запрос `Range: bytes=0-1023` к
`/api/v1/media/music/contest1/track.mp3` возвращает `206` и `Content-Range`, что
нужно для перемотки в `<audio>`.

### Музыкальные карточки и плеер на фронтенде

В общей ленте `/media` рядом с фото и видео музыкальный файл отображается
`MusicCard`: декоративная обложка без картинок, бейдж «Музыка», название,
размер, SSR-безопасная дата и `MusicPlayer` с кнопкой Play/Pause, перемоткой и
временем. Автозапуска нет, одновременно играет только один трек, при ошибке
браузера показывается сообщение «Не удалось воспроизвести файл»; управление
доступно с клавиатуры.

`MusicCard` и `MusicPlayer` — клиентские переиспользуемые компоненты: они не
делают запросов и не зависят от `/media`, роутера или контекста галереи.
Музыкальный конкурс получает треки из `GET /api/v1/contests/music/questions`
(поле `audio`, уже содержащее `MediaItem`) и рисует их, например так:

```tsx
<MusicCard item={track} title="Мелодия №1" caption="Фрагмент 1" showMeta={false} />
```

По умолчанию заголовок — `original_name`, бейдж — «Музыка», метаданные (размер и
дата) включены. В конкурсе заголовок всегда переопределён нейтральным
«Мелодия №N», а `showMeta={false}` скрывает размер и дату; `original_name` и
путь к аудио в карточке до ответа не показываются.

### Конкурсы

Конкурсы описаны JSON-манифестами в `backend/app/contests/` (каталог можно
переопределить переменной `CONTESTS_DIR`). В сезоне три конкурса:

- `ti-cozel` (`number: 1`, `format: "image"`) — «Ти – козел. Крылатые фразы»:
  манифест `backend/app/contests/ti-cozel.json` содержит `slug`, `number`,
  `format: "image"`, `title`, `subtitle`, `photo_folder`, плановое
  `question_count` (9) и список `questions` (`id`, `file`, `answer`,
  необязательные `accepted`). Картинки лежат в `backend/photo/ti-cozel/` (путь
  берётся из `photo_folder`) с нейтральными именами `1.jpg` … `9.jpg`; они
  хранятся в git (исключение в `.gitignore`) и регистрируются существующей
  синхронизацией медиатеки при старте бэкенда;
- `emoji` (`number: 2`, `format: "emoji"`) — «Новогоднее кино по смайликам»:
  манифест `backend/app/contests/emoji.json` содержит `slug`, `number`,
  `format: "emoji"`, `title`, `subtitle`, `question_count` (17) и 17 вопросов
  `q01` … `q17` с полями `id`, `emoji`, `answer` и необязательным `accepted`.
  Папки с картинками, `photo_folder` и `file` у emoji-формата нет: подсказка —
  обычная строка эмодзи, токены разделены пробелами (например, `🎭 🌙`).
- `music` (`number: 3`, `format: "music"`) — «Угадай МЕЕЕ-лодию»:
  манифест `backend/app/contests/music.json` содержит `slug`, `number`,
  `format: "music"`, `title`, `subtitle`, `music_folder: "meee-lodiya"`,
  `question_count` (16) и 16 вопросов `q01` … `q16` с полями `id`, `file`
  (`1.mp3` … `16.mp3`), `answer` (каноническое название песни) и необязательным
  `accepted`. Исполнитель в ответ не входит. Аудиофайлы лежат в
  `backend/music/meee-lodiya/` и не коммитятся (как и всё содержимое
  `backend/music/`, кроме `.gitkeep`), поэтому до появления файлов конкурс
  остаётся в `soon`; после копирования `1.mp3` … `16.mp3` перезапустите
  backend, чтобы синхронизация медиатеки зарегистрировала их с
  `kind: "music"`. Поля `photo_folder` и `emoji` у music-формата запрещены.

`number` — обязательный целочисленный номер конкурса в сезоне (≥ 1), уникальный
в пределах сезона: манифест с уже занятым номером пропускается с предупреждением
в лог. `GET /api/v1/contests` сортирует конкурсы по `number`, а не по именам
файлов, поэтому порядок карточек стабилен: `ti-cozel` (№1), `emoji` (№2),
`music` (№3). `format` — обязательный формат заданий: `image`, `emoji` или
`music`; для `image` обязательны `photo_folder` и `file` у каждого вопроса и
запрещено `emoji`; для `emoji` запрещены `photo_folder` и `file`; для `music`
обязателен непустой `file` у каждого вопроса (уникальные безопасные
относительные пути), запрещены `photo_folder` и `emoji`, а необязательный
`music_folder` разрешён только музыке (пустая строка — корень музыкального
хранилища). `music_folder` и `file` нормализуются существующим
`normalize_folder`: выход за корень, `..` и пустые сегменты запрещены;
неизвестный формат или смешение полей — ошибка валидации, такой манифест
пропускается.

`status: open` выставляется:

- для `image` — когда в манифесте есть все запланированные вопросы, у всех
  заполнен `answer` и в медиатеке найдены все их картинки; иначе `status: soon`;
- для `emoji` — когда вопросов ровно `question_count` (17) и у всех непустые
  `emoji` и `answer`; медиатека не нужна, перезапуск бэкенда тоже (манифест
  перечитывается на каждый запрос);
- для `music` — когда вопросов ровно `question_count` (16), у всех непустые
  `answer` после нормализации и в таблице `media` есть запись с
  `kind: "music"` для каждого пути `music_folder` + `file`; файл с тем же
  именем, но другим `kind`, не подходит. Медиатека синхронизируется при старте
  backend, манифест перечитывается на каждый запрос.

Пока конкурс в `soon`, `GET .../questions` и `POST .../answers` отвечают `409` с
кодом `contest_not_ready`. Манифест `emoji.json` содержит все 17 вопросов с
согласованными эмодзи-подсказками, каноническими ответами и `accepted`;
медиатека для него не требуется, поэтому в штатном наборе конкурс сразу
открыт (`status: open`, страница `/contests/emoji` доступна). Если очистить
`emoji` или `answer` хотя бы у одного вопроса или уменьшить число вопросов,
конкурс вернётся в `soon` и покажет «Конкурс скоро откроется».

Манифест `music.json` содержит все 16 согласованных названий и `accepted`, но
в репозитории нет аудиофайлов `backend/music/meee-lodiya/1.mp3` … `16.mp3`,
поэтому в штатном наборе музыкальный конкурс в статусе `soon`, а
`/contests/music` показывает «Конкурс скоро откроется». После добавления всех
файлов и перезапуска backend он станет `open`.

`GET /api/v1/contests/{slug}/questions` возвращает только публичные данные
открытого конкурса (поля `answer`/`accepted` отсутствуют). Для `image` это
`{id, position, image}`, где `image` — `MediaRead` (как `/api/v1/media`):

```json
{ "id": "q01", "position": 1, "image": { "filename": "ti-cozel/1.jpg", "kind": "photo" } }
```

Для `emoji` это `{id, position, emoji}` без `image`, `answer` и `accepted`
(`null`-поля не сериализуются):

```json
[
  { "id": "q01", "position": 1, "emoji": "🎭 🌙" },
  { "id": "q02", "position": 2, "emoji": "❄️ 👴" }
]
```

Для `music` это `{id, position, audio}` без `image`, `emoji`, `answer` и
`accepted`; `audio` — `MediaRead` с `kind: "music"`, нейтральными `filename`
(`meee-lodiya/1.mp3`) и `original_name` (`1.mp3`):

```json
{
  "id": "q01",
  "position": 1,
  "audio": {
    "filename": "meee-lodiya/1.mp3",
    "folder": "meee-lodiya",
    "original_name": "1.mp3",
    "mime_type": "audio/mpeg",
    "kind": "music"
  }
}
```

Правильная формулировка приходит только в успешном
`POST /api/v1/contests/{slug}/answers`:

```json
{ "question_id": "q04", "correct": true, "answer": "Драть как Сидорову Козу" }
```

Неверный ответ — `{"question_id": "q04", "correct": false}` (поле `answer`
не передаётся). Контракт одинаков для всех трёх форматов. Проверка stateless:
прогресс и попытки не хранятся на сервере. Перед сравнением ответ нормализуется:
`trim`, нижний регистр, `ё → е`, знаки пунктуации заменяются пробелом, повторные
пробелы сжимаются; затем точное сравнение с нормализованными `answer` и
`accepted`. Пустой (в том числе из одних пробелов) ответ — `422`; неизвестный
конкурс — `404` с кодом `contest_not_found`, неизвестный вопрос — `404` с кодом
`question_not_found`.

Прогресс каждого конкурса хранится только в браузере, в отдельном ключе
`ny27:<slug>:progress`, в виде `{"version": 1, "solved": {"q01": "…"}}`; чужие id
из сохранённого прогресса, повреждённый JSON и недоступный `localStorage`
игнорируются. Для первого конкурса это `ny27:ti-cozel:progress`, для второго —
`ny27:emoji:progress`, для музыкального — `ny27:music:progress` (прогрессы не
пересекаются). На странице
`/contests/ti-cozel` доступны поля ответа, кнопка «Проверить», прогресс
«Отгадано X из 9», поздравление при 9/9 и сброс прогресса с подтверждением.
Клик по картинке задания открывает её увеличенную версию в модальном окне;
окно закрывается по `Esc`, крестику или клику по фону. В медиатеке фото тоже
открываются по клику в таком же модальном окне.

На странице `/contests/emoji` — счётчик «Отгадано X из 17» с прогресс-баром и
17 карточек с номером, крупной эмодзи-подсказкой, полем «Ваш вариант» и кнопкой
«Проверить»; ответ отправляется кнопкой или `Enter`, пустой ответ не уходит.
Верный ответ помечает карточку «Отгадано», показывает каноническое название и
блокирует поле и кнопку; неверный и сетевая ошибка оставляют попытки. При 17/17
показывается поздравление, внизу — «Сбросить прогресс» с подтверждением.
Картинок, `ImageLightbox` и `mediaUrl` у emoji-конкурса нет. На `/contests`
карточка второго конкурса автоматически ведёт на `/contests/emoji`; номер и
счётчик заданий в карточке берутся из API (`number`, `format`, `question_count`).

На странице `/contests/music` — счётчик «Отгадано X из 16» с прогресс-баром и
16 нейтральных карточек с номером и заголовком «Мелодия №N» (без
`original_name`, размера и даты): в каждой `MusicCard` с `MusicPlayer`, под ним
поле «Название песни · мелодия №N» и кнопка «Проверить». Плеер не
автозапускается; ответ отправляется кнопкой или `Enter`, пустой ответ не уходит.
Верный ответ помечает карточку «Отгадано» и показывает каноническое название песни,
блокируя поле и кнопку; неверный и сетевая ошибка оставляют попытки. При 16/16
показывается поздравление, внизу — «Сбросить прогресс» с подтверждением. На
`/contests` карточка музыкального конкурса ведёт на `/contests/music`, а hero
говорит о трёх конкурсах и предлагает primary CTA «Открыть третий конкурс» со
ссылкой из `slug` музыкального конкурса; остаются ссылки на первые два,
медиатеку и якорь. Если API не вернул музыкальный конкурс, hero сохраняет текст
и CTA для двух конкурсов. Сводка фактов сезона считает задания по данным API:
«9 картинок, 17 загадок с эмодзи и 16 песен».

## Переменные окружения

### `backend/.env`

```dotenv
DATABASE_URL=sqlite:///./resources/app.db
UPLOAD_VIDEO_DIR=./video
UPLOAD_PHOTO_DIR=./photo
UPLOAD_MUSIC_DIR=./music
MAX_UPLOAD_SIZE_MB=100
CORS_ORIGINS=http://localhost:3000
# Необязательно: каталог JSON-манифестов конкурсов (по умолчанию app/contests)
# CONTESTS_DIR=./app/contests
```

### `frontend/.env.local`

```dotenv
NEXT_PUBLIC_API_URL=http://localhost:8000
RANDOM_ORDER=1
```

`RANDOM_ORDER=1` включает случайный порядок заданий в слайд-шоу; при `0` или
отсутствии переменной сохраняется порядок API. Дополнительно Docker Compose
задаёт `API_URL_INTERNAL=http://backend:8000` для серверных запросов Next.js и
пробрасывает `RANDOM_ORDER` в контейнер. Все `.env*`, кроме примеров,
игнорируются git.

## Тесты

Тесты бэкенда поднимают приложение с временной SQLite и отдельными временными каталогами `photo/`, `video/` и `music/` (фикстура `tmp_path`), поэтому не зависят от реальных данных. Каждый эндпоинт покрыт минимум одним тестом, включая ошибки валидации, превышение размера и отдачу файлов. Для музыки проверяются рекурсивное сканирование и канонические MIME, идемпотентность, фильтр `kind=music&folder=…`, выдача с `Content-Type: audio/ogg`, `Range` → `206`/`Content-Range`, а также `POST /api/v1/upload/music` (`415`/`413`/`422`).

Тесты фронтенда (`npm run test` в каталоге `frontend/`) написаны на Vitest + Testing
Library (jsdom) и проверяют навигацию и активный пункт меню, сворачивание и
сохранение состояния сайдбара, мобильный drawer (оверлей, Escape, закрытие по
пункту меню), ограничения и движение снежинок, статичный кадр при
`prefers-reduced-motion`, страницы «Конкурсы», «Медиатека» и все три конкурса
(проверка ответов, состояния, прогресс в `localStorage`, сброс, поздравление;
отдельные тесты страницы и клиентской части `/contests/music`),
а также отсутствие правильных ответов из трёх манифестов в исходниках и
собранном бандле фронтенда. Компоненты `MusicPlayer` (Play/Pause, время,
перемотка, `ended`, ошибка, отсутствие автозапуска, один активный плеер,
клавиатура) и `MusicCard` (заголовок, бейдж, метаданные, `caption`,
`showMeta`, `mediaUrl` для вложенного пути) покрыты отдельными тестами. Для
слайд-шоу проверяются cookie `show-slide=1` на всех трёх страницах конкурсов,
переключение заданий кнопками и границы списка, сохранение прогресса при
переключении, страница `/context-switcher` (включение/выключение cookie) и
серверное чтение значения cookie. Для `RANDOM_ORDER=1` проверяются
перемешивание только в слайд-шоу, сохранение исходного порядка без флага и
стабильность выбранного порядка при переключении заданий.
