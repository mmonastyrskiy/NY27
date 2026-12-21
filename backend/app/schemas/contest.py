import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from .media import MediaRead

ContestStatus = Literal["open", "soon"]
SUBTITLE_COUNT_PATTERN = re.compile(r"(\d+)\s*шт", re.IGNORECASE)


class ContestManifestQuestion(BaseModel):
    """Задание конкурса в манифесте: ответ здесь есть, но наружу не отдаётся."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1)
    file: str = Field(min_length=1)
    # Пустая строка — заготовка: ответ ещё не заполнен организатором.
    answer: str = ""
    accepted: list[str] = Field(default_factory=list)

    @field_validator("id", "file")
    @classmethod
    def must_not_be_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Значение не может быть пустым")
        return value

    @field_validator("accepted")
    @classmethod
    def accepted_must_not_be_blank(cls, values: list[str]) -> list[str]:
        if any(not value.strip() for value in values):
            raise ValueError("Дополнительный вариант ответа не может быть пустым")
        return values


class ContestManifest(BaseModel):
    """Манифест конкурса из `app/contests/<slug>.json`."""

    model_config = ConfigDict(extra="forbid")

    slug: str = Field(min_length=1, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    title: str = Field(min_length=1)
    subtitle: str = Field(min_length=1)
    photo_folder: str = Field(min_length=1)
    # Плановое число заданий. Пока согласованы не все вопросы, оно больше
    # длины `questions`; если поле не задано — планируем столько же, сколько есть.
    question_count: int | None = Field(default=None, ge=1)
    questions: list[ContestManifestQuestion] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_questions(self) -> "ContestManifest":
        ids = [question.id for question in self.questions]
        if len(ids) != len(set(ids)):
            raise ValueError("Идентификаторы вопросов должны быть уникальными")

        files = [question.file for question in self.questions]
        if len(files) != len(set(files)):
            raise ValueError("Файлы вопросов должны быть уникальными")

        if self.question_count is not None and self.question_count < len(self.questions):
            raise ValueError("Количество вопросов в манифесте превышает question_count")

        for question in self.questions:
            path = question.file.replace("\\", "/")
            segments = path.split("/")
            if path.startswith("/") or any(segment in ("", ".", "..") for segment in segments):
                raise ValueError(f"Некорректный путь к файлу вопроса: {question.file}")

        return self

    @property
    def total_questions(self) -> int:
        if self.question_count is not None:
            return self.question_count
        # В старых манифестах плановое число могло быть указано только в
        # подзаголовке вида «Отгадать по картинке (11шт)».
        match = SUBTITLE_COUNT_PATTERN.search(self.subtitle)
        if match is not None:
            return max(int(match.group(1)), len(self.questions))
        return len(self.questions)


class ContestSummary(BaseModel):
    """Публичная карточка конкурса."""

    slug: str
    title: str
    subtitle: str
    question_count: int
    status: ContestStatus


class ContestQuestion(BaseModel):
    """Публичное задание: только метаданные картинки, без ответа."""

    id: str
    position: int
    image: MediaRead


class ContestAnswerRequest(BaseModel):
    """Ответ участника на задание конкурса."""

    question_id: str = Field(min_length=1)
    answer: str = Field(min_length=1)

    @field_validator("answer")
    @classmethod
    def answer_must_not_be_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Ответ не может быть пустым")
        return value


class ContestAnswerResult(BaseModel):
    """Результат проверки ответа. `answer` заполняется только при успехе."""

    question_id: str
    correct: bool
    answer: str | None = None
