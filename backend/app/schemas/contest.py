import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from .media import MediaRead

ContestStatus = Literal["open", "soon"]
ContestFormat = Literal["image", "emoji", "music"]
SUBTITLE_COUNT_PATTERN = re.compile(r"(\d+)\s*шт", re.IGNORECASE)


class ContestManifestQuestion(BaseModel):
    """Задание конкурса в манифесте: ответ здесь есть, но наружу не отдаётся.

    У image-задания обязателен `file` (картинка), у music-задания — `file`
    (аудиофайл), у emoji-задания — строка `emoji` вместо файла. Пустая строка
    в `answer`/`artist`/`emoji` — заготовка: конкурс остаётся в статусе
    `soon`, пока организатор не заполнит её. `artist` допустим только у
    music-заданий.
    """

    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1)
    file: str = ""
    emoji: str = ""
    # Пустая строка — заготовка: ответ ещё не заполнен организатором.
    answer: str = ""
    # Только для music: исполнитель (или согласованный источник) песни.
    artist: str = ""
    accepted: list[str] = Field(default_factory=list)

    @field_validator("id")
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
    # Порядковый номер конкурса в сезоне: по нему сортируется витрина.
    number: int = Field(ge=1)
    format: ContestFormat
    title: str = Field(min_length=1)
    subtitle: str = Field(min_length=1)
    # Только для формата image; у emoji папки с картинками нет.
    photo_folder: str | None = None
    # Только для формата music: папка в музыкальном хранилище. Пустая строка
    # означает корень хранилища.
    music_folder: str | None = None
    # Плановое число заданий. Пока согласованы не все вопросы, оно больше
    # длины `questions`; если поле не задано — планируем столько же, сколько есть.
    question_count: int | None = Field(default=None, ge=1)
    questions: list[ContestManifestQuestion] = Field(default_factory=list)

    @field_validator("photo_folder")
    @classmethod
    def photo_folder_must_not_be_blank(cls, value: str | None) -> str | None:
        if value is not None and not value.strip():
            raise ValueError("photo_folder не может быть пустым")
        return value

    @field_validator("music_folder")
    @classmethod
    def music_folder_must_be_safe(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if value == "":
            return ""
        if not value.strip():
            raise ValueError("music_folder не может быть пустым")
        # Путь папки проверяется той же нормализацией, что и при сканировании
        # медиатеки: `..`, пустые сегменты и обратные слеши обрабатываются ею.
        from ..services.media_service import normalize_folder

        return normalize_folder(value)

    @model_validator(mode="after")
    def validate_questions(self) -> "ContestManifest":
        ids = [question.id for question in self.questions]
        if len(ids) != len(set(ids)):
            raise ValueError("Идентификаторы вопросов должны быть уникальными")

        if self.format == "image":
            if self.photo_folder is None:
                raise ValueError("Для формата image обязателен photo_folder")
            if "music_folder" in self.model_fields_set:
                raise ValueError("Для формата image поле music_folder запрещено")
            if any("emoji" in question.model_fields_set for question in self.questions):
                raise ValueError("Для формата image поле emoji запрещено")
            if any("artist" in question.model_fields_set for question in self.questions):
                raise ValueError("Для формата image поле artist запрещено")
            files = [question.file for question in self.questions]
            if any(not file.strip() for file in files):
                raise ValueError("Для формата image у каждого вопроса обязателен file")
            if len(files) != len(set(files)):
                raise ValueError("Файлы вопросов должны быть уникальными")
        elif self.format == "emoji":
            if self.photo_folder is not None:
                raise ValueError("Для формата emoji photo_folder запрещён")
            if "music_folder" in self.model_fields_set:
                raise ValueError("Для формата emoji поле music_folder запрещено")
            if any("file" in question.model_fields_set for question in self.questions):
                raise ValueError("Для формата emoji поле file запрещено")
            if any("artist" in question.model_fields_set for question in self.questions):
                raise ValueError("Для формата emoji поле artist запрещено")
        else:
            if "photo_folder" in self.model_fields_set:
                raise ValueError("Для формата music photo_folder запрещён")
            if any("emoji" in question.model_fields_set for question in self.questions):
                raise ValueError("Для формата music поле emoji запрещено")
            files = [question.file for question in self.questions]
            if any(not file.strip() for file in files):
                raise ValueError("Для формата music у каждого вопроса обязателен file")
            if len(files) != len(set(files)):
                raise ValueError("Файлы вопросов должны быть уникальными")

        if self.question_count is not None and self.question_count < len(self.questions):
            raise ValueError("Количество вопросов в манифесте превышает question_count")

        if self.format in ("image", "music"):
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
    number: int
    format: ContestFormat
    title: str
    subtitle: str
    question_count: int
    status: ContestStatus


class ContestQuestion(BaseModel):
    """Публичное задание без ответа.

    `image` заполняется у image-формата, `emoji` — у emoji-формата, `audio` —
    у music-формата; лишние поля в JSON не сериализуются
    (`response_model_exclude_none`).
    """

    id: str
    position: int
    image: MediaRead | None = None
    emoji: str | None = None
    audio: MediaRead | None = None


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
    """Результат проверки ответа.

    `answer` и `artist` заполняются только при успехе; `artist` — только у
    music-формата.
    """

    question_id: str
    correct: bool
    answer: str | None = None
    artist: str | None = None


class ContestRevealRequest(BaseModel):
    """Запрос явного раскрытия канонического ответа на задание."""

    question_id: str = Field(min_length=1)

    @field_validator("question_id")
    @classmethod
    def question_id_must_not_be_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Идентификатор вопроса не может быть пустым")
        return value


class ContestRevealResult(BaseModel):
    """Канонический ответ задания, явно раскрытый участнику.

    `artist` заполняется только у music-формата.
    """

    question_id: str
    answer: str
    artist: str | None = None
