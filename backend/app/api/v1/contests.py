from fastapi import APIRouter

from ...schemas.contest import (
    ContestAnswerRequest,
    ContestAnswerResult,
    ContestQuestion,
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

    Правильных ответов здесь нет — они возвращаются только в успешном `POST`.
    Пока конкурс не готов, отвечает `409` с кодом `contest_not_ready`.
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
    при неверном — только `{"question_id": "...", "correct": false}`.
    """

    return contest_service.check_answer(
        db,
        settings,
        slug,
        payload.question_id,
        payload.answer,
    )
