# AGENTS.md

Руководство для AI-агентов и разработчиков по работе с проектом.

## Обзор проекта

Микросервисное веб-приложение:

- **`/backend`** — REST API на **FastAPI** + **Pydantic** + **SQLite**
- **`/frontend`** — SPA/SSR на **Next.js** (TypeScript)

Бэкенд хранит пользовательские медиафайлы (видео и фото) и базу данных в директории `backend/resources/`.

---

## Структура репозитория

```
/
├── AGENTS.md                 # этот файл
├── docker-compose.yml        # ОБЯЗАТЕЛЬНО: оркестрация backend + frontend
├── backend/
│   ├── app/                  # код приложения FastAPI
│   │   ├── main.py           # точка входа
│   │   ├── api/              # роутеры (v1, v2 ...)
│   │   ├── models/           # SQLAlchemy / ORM-модели
│   │   ├── schemas/          # Pydantic-схемы
│   │   ├── services/         # бизнес-логика
│   │   ├── db/               # подключение к БД, миграции
│   │   └── core/             # конфиг, настройки
│   ├── resources/            # <-- СОЗДАТЬ: здесь лежит БД
│   │   └── app.db            # SQLite-файл (в .gitignore)
│   ├── video/                # <-- СОЗДАТЬ: загруженные видео
│   ├── photo/                # <-- СОЗДАТЬ: загруженные фото
│   ├── tests/
│   ├── Dockerfile            # ОБЯЗАТЕЛЬНО
│   ├── .dockerignore         # ОБЯЗАТЕЛЬНО
│   ├── requirements.txt      # или pyproject.toml
│   └── .env.example
└── frontend/
    ├── app/                  # App Router (Next.js 13+)
    ├── components/
    ├── lib/                  # api-клиент, утилиты
    ├── public/
    ├── Dockerfile            # ОБЯЗАТЕЛЬНО
    ├── .dockerignore         # ОБЯЗАТЕЛЬНО
    ├── package.json
    ├── next.config.js
    └── .env.local.example
```

> **Важно:** папки `backend/resources`, `backend/video`, `backend/photo` должны быть созданы. Содержимое этих папок (кроме `.gitkeep`) — в `.gitignore`.

---

## Технологический стек

### Backend
- Python 3.11+
- FastAPI
- Pydantic v2
- SQLAlchemy 2.x (или SQLModel) + SQLite
- Alembic (для миграций, если используется)
- Uvicorn (ASGI-сервер)
- pytest + httpx для тестов

### Frontend
- Next.js 14+ (App Router)
- TypeScript
- React 18+
- TailwindCSS (если используется)
- fetch / axios / React Query для работы с API

### Инфраструктура
- Docker + Docker Compose (обязательно для запуска стека)

---

## Быстрый старт

### Backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt

# Создать директории для данных (если ещё нет)
mkdir -p resources video photo

# Запуск
uvicorn app.main:app --reload --port 8000
```

API будет доступен по адресу `http://localhost:8000`, документация — `/docs` (Swagger) и `/redoc`.

### Frontend

```bash
cd frontend
npm install
cp .env.local.example .env.local
npm run dev
```

Приложение — `http://localhost:3000`.

---

## Запуск через Docker Compose

Проект должен поддерживать запуск обоих сервисов одной командой через `docker compose up`.

Требования:
- В корне репозитория обязателен `docker-compose.yml`, описывающий сервисы `backend` и `frontend`.
- У каждого сервиса обязателен `Dockerfile` и `.dockerignore` в его директории.
- `docker compose up --build` должен поднимать рабочий стек без ручных шагов.
- Порты: `backend` — `8000`, `frontend` — `3000`.
- Данные бэкенда (`resources/`, `video/`, `photo/`) монтируются как bind-mount с хоста, чтобы БД и медиафайлы сохранялись между перезапусками.
- Конфигурация через переменные окружения (в `docker-compose.yml`), секреты — не в образах.
- `frontend` должен стартовать после готовности `backend` (healthcheck + `depends_on`).
- Внутри docker-сети сервисы доступны по именам (`backend`, `frontend`); с хоста — по `localhost`.
- Образы собираются под непривилегированного пользователя.
- `NEXT_PUBLIC_*` переменные фронтенда, вшиваемые в бандл на этапе сборки, передаются через build-args; для server-side запросов используется внутреннее имя сервиса.

---

## Переменные окружения

### `backend/.env`
```
DATABASE_URL=sqlite:///./resources/app.db
UPLOAD_VIDEO_DIR=./video
UPLOAD_PHOTO_DIR=./photo
MAX_UPLOAD_SIZE_MB=100
CORS_ORIGINS=http://localhost:3000
```

### `frontend/.env.local`
```
NEXT_PUBLIC_API_URL=http://localhost:8000
```

Все секреты и `.env*` (кроме `.env.example`) — в `.gitignore`.

---

## Соглашения по коду

### Backend
- **Слои:** `api` → `services` → `models`. Роутеры не содержат бизнес-логики.
- **Pydantic-схемы** — с суффиксами: `UserCreate`, `UserRead`, `UserUpdate`.
- **Эндпоинты** — версионируются: `/api/v1/...`.
- **Ошибки** — через `HTTPException` и кастомные исключения, обрабатываемые в `core/exceptions.py`.
- **Файлы** — загружаются через `UploadFile`, сохраняются в `video/` или `photo/` с уникальными именами (uuid + расширение).
- **SQLite** — файл лежит строго в `backend/resources/app.db`. Путь берётся из `DATABASE_URL`.
- Никаких «магических строк» — все константы в `core/config.py`.

### Frontend
- **App Router**, серверные компоненты по умолчанию.
- **API-клиент** — в `lib/api.ts`, типы ответов синхронизированы с Pydantic-схемами бэкенда.
- **Формы** — через `react-hook-form` + `zod` (или аналоги).
- Строгая типизация, `any` запрещён.
- Компоненты — в `components/`, страницы — в `app/`.

### Общие правила
- Именование файлов: `snake_case` для Python, `kebab-case` / `PascalCase` для TS/TSX.
- Коммиты — в стиле [Conventional Commits](https://www.conventionalcommits.org/).
- Никаких секретов в коде — только через env.
- Все изменения API — с обновлением схем и документации.

---

## Работа с медиафайлами

- **Загрузка:** `POST /api/v1/upload/photo` и `POST /api/v1/upload/video`.
- **Хранение:** физически в `backend/video/` и `backend/photo/`.
- **Отдача:** через `StaticFiles` или отдельный эндпоинт `/api/v1/media/{type}/{filename}`.
- **Валидация:** проверка MIME-типа, расширения, размера (см. `MAX_UPLOAD_SIZE_MB`).
- **Имена файлов:** `{uuid4()}.{ext}` — оригинальное имя сохраняется в БД.
- **БД:** таблица `media` с полями `id`, `filename`, `original_name`, `mime_type`, `size`, `kind` (`photo` | `video`), `created_at`.

---

## Работа с базой данных

- Файл БД: `backend/resources/app.db`.
- Директория `resources/` создаётся автоматически при старте приложения (в `main.py` или `db/session.py`).
- Миграции — через Alembic (`alembic upgrade head`).
- В тестах используется отдельная in-memory SQLite (`sqlite:///:memory:`) или временный файл.

---

## Тестирование

```bash
# Backend
cd backend
pytest -v

# Frontend
cd frontend
npm run lint
npm run typecheck
npm run test        # если настроен
```

Правила:
- Новый эндпоинт → минимум один тест.
- Тесты не должны зависеть от реальных файлов в `video/` и `photo/` — использовать `tmp_path`.
- Перед коммитом — зелёные тесты и линтеры.

---

## Правила для AI-агентов

1. **Не коммить** содержимое `backend/resources/`, `backend/video/`, `backend/photo/` (кроме `.gitkeep`).
2. **Не хардкодь** пути — используй настройки из `core/config.py` и env.
3. **Не меняй** публичные контракты API без явного запроса; при изменении — обнови схемы Pydantic и типы на фронте.
4. **Создавай файлы** в соответствующих слоях: `api` (роуты), `services` (логика), `models` (ORM), `schemas` (Pydantic).
5. **Соблюдай** разделение ответственности: фронтенд общается с бэкендом только через HTTP API.
6. **Документируй** новые эндпоинты через docstring и примеры ответов (FastAPI сам подтянет в Swagger).
7. **Проверяй** типы: `mypy` для Python, `tsc --noEmit` для TypeScript.
8. **Форматирование:** `ruff format` + `ruff check` (Python), `prettier` + `eslint` (TS).
9. Если требуется новая директория для хранения — согласуй с существующей структурой (`resources/`, `video/`, `photo/`).
10. **Избегай** изменения `AGENTS.md` без явного запроса — это контракт проекта.
11. **Сохраняй работоспособность `docker compose up`.** Любое изменение зависимостей, переменных окружения, путей к данным или структуры сервисов должно сопровождаться обновлением `docker-compose.yml` / `Dockerfile` / `.dockerignore` в том же изменении.
12. **Не удаляй** `Dockerfile` и `.dockerignore` из сервисов и `docker-compose.yml` из корня.
13. **Новые сервисы и внешние зависимости** (БД, кэш, очереди и т.п.) добавляй в `docker-compose.yml` с healthcheck и явными зависимостями.
14. **Пути к данным** (`resources/`, `video/`, `photo/`) должны оставаться настраиваемыми через env и корректно работать как внутри контейнера, так и локально.
15. **Не хардкодь** `localhost` для обращений между сервисами внутри docker-сети — используй имена сервисов.

---

## Частые задачи

### Добавить новый эндпоинт
1. Схема в `backend/app/schemas/<domain>.py`.
2. Логика в `backend/app/services/<domain>_service.py`.
3. Роут в `backend/app/api/v1/<domain>.py`.
4. Подключить роутер в `backend/app/api/v1/router.py`.
5. Тест в `backend/tests/api/test_<domain>.py`.
6. Тип и вызов на фронте в `frontend/lib/api.ts`.

### Добавить страницу на фронте
1. `frontend/app/<route>/page.tsx`.
2. Компоненты в `frontend/components/<feature>/`.
3. Запрос к API через `lib/api.ts`.

### Изменить схему БД
1. Модель в `backend/app/models/`.
2. Миграция Alembic: `alembic revision --autogenerate -m "..."`.
3. `alembic upgrade head`.

### Добавить/изменить зависимость сервиса
1. Обнови `requirements.txt` / `package.json`.
2. Проверь, что `Dockerfile` соответствующего сервиса пересобирается.
3. Убедись, что `docker compose up --build` проходит успешно.

### Добавить новый сервис в стек
1. Создай директорию с `Dockerfile` и `.dockerignore`.
2. Опиши сервис в `docker-compose.yml` (порт, env, healthcheck, зависимости).
3. Обнови `AGENTS.md` при необходимости.

---

## Контакты и ссылки

- Swagger: `http://localhost:8000/docs`
- ReDoc: `http://localhost:8000/redoc`
- Frontend: `http://localhost:3000`