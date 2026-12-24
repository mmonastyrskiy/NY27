from fastapi import APIRouter

from ...schemas.contest import (
    ContestAnswerRequest,
    ContestAnswerResult,
    ContestQuestion,
    ContestRevealRequest,
    ContestRevealResult,
    ContestSummary,
)
from ...services import contest_service
from ..deps import AppSettings, DbSession

router = APIRouter(prefix="/contests", tags=["contests"])


@router.get("", response_model=list[ContestSummary], summary="Список конкурсов")
def list_contests_endpoint(db: DbSession, settings: AppSettings) -> list[ContestSummary]:
    """Вернуть публичные карточки конкурсов сезона.

    `status` равен `open`, когда в манифесте есть все запланированные вопросы
    и в медиатеке найдены все их картинки (image-формат) либо заполнены все
    эмодзи-подсказки и ответы (emoji-формат) либо для music-формата заполнены
    все ответы и в медиатеке есть все аудиофайлы с `kind="music"` по путям
    `music_folder` + `file`; иначе `soon`. Ответы и дополнительные варианты
    в ответ не попадают.
    """

    return contest_service.list_contests(db, settings)


@router.get(
    "/{slug}/questions",
    response_model=list[ContestQuestion],
    response_model_exclude_none=True,
    summary="Задания конкурса",
)
def list_contest_questions_endpoint(
    slug: str,
    db: DbSession,
    settings: AppSettings,
) -> list[ContestQuestion]:
    """Вернуть публичные задания открытого конкурса.

    У image-формата это `id`, `position` и метаданные картинки `image`;
    у emoji-формата — `id`, `position` и строка `emoji` без `image`; у
    music-формата — `id`, `position` и `audio` (метаданные музыкального
    файла `MediaRead` с `kind="music"`).

    Правильных ответов и исполнителей здесь нет — они возвращаются только
    в успешном `POST .../answers` или при явном раскрытии через
    `POST .../reveal`. Пока конкурс не готов, отвечает `409` с кодом
    `contest_not_ready`.
    """

    return contest_service.list_questions(db, settings, slug)


@router.post(
    "/{slug}/answers",
    response_model=ContestAnswerResult,
    response_model_exclude_none=True,
    summary="Проверить ответ",
)
def check_contest_answer_endpoint(
    slug: str,
    payload: ContestAnswerRequest,
    db: DbSession,
    settings: AppSettings,
) -> ContestAnswerResult:
    """Проверить ответ участника без сохранения попыток и прогресса.

    Нормализация: регистр, `ё → е`, пунктуация → пробел, сжатие пробелов.
    При верном ответе возвращается каноническая формулировка в поле `answer`,
    а у music-формата — ещё и `artist`; при неверном — только
    `{"question_id": "...", "correct": false}`.
    """

    return contest_service.check_answer(
        db,
        settings,
        slug,
        payload.question_id,
        payload.answer,
    )


@router.post(
    "/{slug}/reveal",
    response_model=ContestRevealResult,
    response_model_exclude_none=True,
    summary="Раскрыть правильный ответ",
)
def reveal_contest_answer_endpoint(
    slug: str,
    payload: ContestRevealRequest,
    db: DbSession,
    settings: AppSettings,
) -> ContestRevealResult:
    """Явно вернуть канонический ответ задания открытого конкурса.

    Тело запроса: `{"question_id": "q01"}`. Успешный ответ `200 OK`:
    `{"question_id": "q01", "answer": "Карнавальная ночь"}` — всегда
    каноническая формулировка из манифеста, без `accepted` и `correct`.
    У music-формата в ответе также есть канонический `artist`:
    `{"question_id": "q01", "answer": "Last Christmas", "artist": "Wham!"}`.
    Эндпоинт работает для `image`, `emoji` и `music`; он stateless, не
    засчитывает победу, не хранит попытки и разрешает повторные вызовы.

    Это `POST`, поэтому публичные `GET`-ответы по-прежнему не содержат
    правильных ответов. Порядок ошибок тот же, что у проверки ответа:
    неизвестный конкурс — `404` `contest_not_found`, неизвестный вопрос —
    `404` `question_not_found`, неготовый конкурс — `409`
    `contest_not_ready`, пустой или пробельный `question_id` — `422`.
    """

    return contest_service.reveal_answer(
        db,
        settings,
        slug,
        payload.question_id,
    )
