import json
import logging
import unicodedata
from pathlib import Path

from pydantic import ValidationError
from sqlalchemy.orm import Session

from ..core.config import Settings
from ..core.exceptions import (
    ContestNotFoundError,
    ContestNotReadyError,
    ContestQuestionNotFoundError,
)
from ..models.media import Media
from ..schemas.contest import (
    ContestAnswerResult,
    ContestManifest,
    ContestManifestQuestion,
    ContestQuestion,
    ContestSummary,
)
from ..schemas.media import MediaRead
from . import media_service

logger = logging.getLogger(__name__)


def normalize_answer(value: str) -> str:
    """Привести ответ к виду для точного сравнения.

    Нижний регистр, `ё → е`, знаки пунктуации заменяются на пробел, повторные
    пробелы сжимаются. Других вольностей (словоформы, опечатки) нет.
    """

    lowered = value.lower().replace("ё", "е")
    replaced = "".join(
        " " if unicodedata.category(character).startswith("P") else character
        for character in lowered
    )
    return " ".join(replaced.split())


def load_manifests(directory: Path) -> dict[str, ContestManifest]:
    """Загрузить и провалидировать все JSON-манифесты конкурсов из каталога.

    Некорректные файлы пропускаются с предупреждением в лог, чтобы опечатка в
    одном манифесте не роняла весь API.
    """

    manifests: dict[str, ContestManifest] = {}
    if not directory.is_dir():
        return manifests

    for path in sorted(directory.glob("*.json")):
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
            manifest = ContestManifest.model_validate(payload)
            media_service.normalize_folder(manifest.photo_folder)
        except (OSError, json.JSONDecodeError, ValidationError, ValueError) as exc:
            logger.warning("Пропущен некорректный манифест конкурса %s: %s", path, exc)
            continue

        if manifest.slug in manifests:
            logger.warning("Пропущен дублирующийся манифест конкурса %s", manifest.slug)
            continue
        manifests[manifest.slug] = manifest

    return manifests


def _manifest_for(settings: Settings, slug: str) -> ContestManifest:
    manifest = load_manifests(settings.contests_dir).get(slug)
    if manifest is None:
        raise ContestNotFoundError("Конкурс не найден")
    return manifest


def _question_media_filename(manifest: ContestManifest, question: ContestManifestQuestion) -> str:
    folder = media_service.normalize_folder(manifest.photo_folder)
    filename = question.file.replace("\\", "/")
    return f"{folder}/{filename}" if folder else filename


def _find_question_media(
    db: Session,
    manifest: ContestManifest,
    question: ContestManifestQuestion,
) -> Media | None:
    return media_service.get_media_by_filename(
        db,
        kind="photo",
        filename=_question_media_filename(manifest, question),
    )


def _is_open(db: Session, manifest: ContestManifest) -> bool:
    """Конкурс открыт, только когда все вопросы заполнены и все картинки на месте."""

    if manifest.total_questions == 0 or len(manifest.questions) != manifest.total_questions:
        return False
    if any(normalize_answer(question.answer) == "" for question in manifest.questions):
        return False
    return all(
        _find_question_media(db, manifest, question) is not None for question in manifest.questions
    )


def _to_summary(db: Session, manifest: ContestManifest) -> ContestSummary:
    return ContestSummary(
        slug=manifest.slug,
        title=manifest.title,
        subtitle=manifest.subtitle,
        question_count=manifest.total_questions,
        status="open" if _is_open(db, manifest) else "soon",
    )


def list_contests(db: Session, settings: Settings) -> list[ContestSummary]:
    """Публичные карточки всех конкурсов с вычисленным статусом."""

    manifests = load_manifests(settings.contests_dir)
    return [_to_summary(db, manifest) for manifest in manifests.values()]


def list_questions(db: Session, settings: Settings, slug: str) -> list[ContestQuestion]:
    """Публичные задания открытого конкурса (без ответов)."""

    manifest = _manifest_for(settings, slug)
    if not _is_open(db, manifest):
        raise ContestNotReadyError("Конкурс ещё не готов: не хватает вопросов или картинок")

    questions: list[ContestQuestion] = []
    for position, question in enumerate(manifest.questions, start=1):
        media = _find_question_media(db, manifest, question)
        if media is None:
            raise ContestNotReadyError("Конкурс ещё не готов: не хватает картинок")
        questions.append(
            ContestQuestion(
                id=question.id,
                position=position,
                image=MediaRead.model_validate(media),
            )
        )
    return questions


def check_answer(
    db: Session,
    settings: Settings,
    slug: str,
    question_id: str,
    answer: str,
) -> ContestAnswerResult:
    """Проверить ответ stateless-сравнением с нормализованным эталоном."""

    manifest = _manifest_for(settings, slug)
    question = next(
        (item for item in manifest.questions if item.id == question_id),
        None,
    )
    if question is None:
        raise ContestQuestionNotFoundError("Вопрос не найден")
    if not _is_open(db, manifest):
        raise ContestNotReadyError("Конкурс ещё не готов: не хватает вопросов или картинок")

    normalized = normalize_answer(answer)
    variants = [question.answer, *question.accepted]
    correct = bool(normalized) and any(
        normalize_answer(variant) == normalized for variant in variants
    )
    if correct:
        return ContestAnswerResult(
            question_id=question.id,
            correct=True,
            answer=question.answer,
        )
    return ContestAnswerResult(question_id=question.id, correct=False)
