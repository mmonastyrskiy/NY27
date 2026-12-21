# NY27 — медиатека

Микросервисное веб-приложение для загрузки, хранения и просмотра фотографий и видео.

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
│   ├── Dockerfile
│   ├── .dockerignore
│   ├── requirements.txt
│   ├── requirements-dev.txt
│   ├── pyproject.toml      # настройки pytest, ruff, mypy
│   └── .env.example
├── frontend/
│   ├── app/                # App Router: layout, главная страница, стили
│   ├── components/         # MediaGallery, UploadForm
│   ├── lib/                # api.ts — типизированный API-клиент, format.ts
│   ├── public/
│   ├── Dockerfile
│   ├── .dockerignore
│   ├── package.json
│   ├── package-lock.json
│   ├── next.config.js
│   ├── tsconfig.json
│   └── .env.local.example
├── .gitignore
└── README.md
```

Содержимое `backend/resources/`, `backend/video/`, `backend/photo/` (кроме `.gitkeep`) игнорируется git.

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
2. `backend` стартует с `DATABASE_URL=sqlite:///./resources/app.db`, создаёт при необходимости директории и таблицу `media`.
3. Compose ждёт успешный healthcheck `GET /health`, после чего запускает `frontend` (`depends_on.condition: service_healthy`).
4. Каталоги `./backend/resources`, `./backend/video`, `./backend/photo` монтируются в контейнер, поэтому БД и файлы сохраняются между перезапусками.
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

На Linux bind-mount директории должны быть доступны для записи пользователю контейнера. Запуск с UID/GID текущего пользователя:

```bash
APP_UID="$(id -u)" APP_GID="$(id -g)" docker compose up --build
```

Остановить стек: `docker compose down`. Данные при этом остаются в каталогах `backend/resources/`, `backend/video/`, `backend/photo/`.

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
npm run build
```

## API

Базовый префикс — `/api/v1`. Формат ошибок доменных исключений: `{"detail": "...", "code": "..."}`.

| Метод | Путь | Описание |
| --- | --- | --- |
| `GET` | `/health` | Проверка доступности сервиса для Docker healthcheck |
| `POST` | `/api/v1/upload/photo` | Загрузка фото, `multipart/form-data`, поле `file`; ответ `201` |
| `POST` | `/api/v1/upload/video` | Загрузка видео, `multipart/form-data`, поле `file`; ответ `201` |
| `GET` | `/api/v1/media` | Список от новых к старым; параметры `kind=photo\|video`, `limit` (1–200), `offset` |
| `GET` | `/api/v1/media/{id}` | Метаданные медиафайла |
| `GET` | `/api/v1/media/{kind}/{filename}` | Содержимое файла (`inline`) с сохранённым MIME-типом |

Фото: `jpg`, `jpeg`, `png`, `gif`, `webp` с MIME-типами `image/jpeg`, `image/png`, `image/gif`, `image/webp`.
Видео: `mp4`, `webm`, `mov`, `avi`, `mkv` с MIME-типами `video/mp4`, `video/webm`, `video/quicktime`, `video/x-msvideo`, `video/x-matroska`.

Проверяются расширение, MIME-тип и размер (`MAX_UPLOAD_SIZE_MB`). Файл читается потоково; превышение лимита даёт `413` и не оставляет временных файлов. На диске имя имеет вид `{uuid4}.{ext}`, оригинальное имя хранится в `original_name`. Запись в БД: `media(id, filename, original_name, mime_type, size, kind, created_at)`.

Пример загрузки:

```bash
curl -F "file=@photo.jpg;type=image/jpeg" http://localhost:8000/api/v1/upload/photo
```

## Переменные окружения

### `backend/.env`

```dotenv
DATABASE_URL=sqlite:///./resources/app.db
UPLOAD_VIDEO_DIR=./video
UPLOAD_PHOTO_DIR=./photo
MAX_UPLOAD_SIZE_MB=100
CORS_ORIGINS=http://localhost:3000
```

### `frontend/.env.local`

```dotenv
NEXT_PUBLIC_API_URL=http://localhost:8000
```

Дополнительно Docker Compose задаёт `API_URL_INTERNAL=http://backend:8000` для серверных запросов Next.js. Все `.env*`, кроме примеров, игнорируются git.

## Тесты

Тесты бэкенда поднимают приложение с временной SQLite и отдельными временными каталогами `photo/` и `video/` (фикстура `tmp_path`), поэтому не зависят от реальных данных. Каждый эндпоинт покрыт минимум одним тестом, включая ошибки валидации, превышение размера и отдачу файлов.
