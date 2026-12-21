import json
import shutil
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import Settings
from app.main import create_app
from app.schemas.contest import ContestManifest, ContestQuestion, ContestSummary
from app.services.contest_service import normalize_answer

PHOTO_BYTES = b"\xff\xd8\xff\xe0\x00\x10JFIF-ny27-contest"

ANSWER_TEXTS = [
    "пустить козла в огород",
    "не будь козлом отпущения в новом году",
    "не пей, козленочком станешь",
    "нафига козе баян",
    "сидорова коза",
    "как от козла молока",
    "идет коза рогатая",
    "к деду морозу на кривой козе не подъедешь",
    "любовь зла полюбишь и козла",
    "козел на новогодней елке",
    "рогатый снеговик",
]

EMOJI_ANSWER_TEXTS = [
    "Карнавальная ночь",
    "Морозко",
    "Снежная королева",
    "12 месяцев",
    "Снегурочка",
    "Вечера на хуторе близ Диканьки",
    "Чародеи",
    "Тариф новогодний",
    "Ёлки",
    "Серебряные коньки",
    "Ирония судьбы, или С лёгким паром!",
    "Щелкунчик",
    "Три орешка для Золушки",
    "Гарри Поттер",
    "Полярный экспресс",
    "Холодное сердце",
    "Иван Васильевич меняет профессию",
]

EMOJI_ACCEPTED: dict[int, list[str]] = {
    4: ["двенадцать месяцев"],
    11: ["ирония судьбы"],
    13: ["три орешка золушки"],
    14: ["гарри потер"],
}

EMOJI_HINTS = [
    "🎭 🌙",
    "❄️ 👴",
    "❄️ 👑",
    "1️⃣ 2️⃣ 📅",
    "❄️ 👧",
    "🌙 🏡",
    "🧙‍♂️ ✨",
    "📱 🎄",
    "🎄 🎄 🎄",
    "🥈 ⛸️",
    "🛁 ✈️ 🍾",
    "🌰 🪖",
    "3️⃣ 🌰 👸",
    "⚡ 👓 🧙‍♂️",
    "🚂 ❄️ 🌌",
    "❄️ ❤️",
    "👑 ⏳ 🔄",
]

EMOJI_TITLE = "Новогоднее кино по смайликам"
EMOJI_SUBTITLE = "Угадать по смайликам название новогоднего кино или мультфильмов (17шт)"


def _questions(
    count: int = 11,
    *,
    accepted: dict[int, list[str]] | None = None,
) -> list[dict[str, object]]:
    accepted = accepted or {}
    result: list[dict[str, object]] = []
    for number in range(1, count + 1):
        question: dict[str, object] = {
            "id": f"q{number:02d}",
            "file": f"{number}.jpg",
            "answer": ANSWER_TEXTS[number - 1],
        }
        if number in accepted:
            question["accepted"] = accepted[number]
        result.append(question)
    return result


def _write_manifest(
    settings: Settings,
    *,
    questions: list[dict[str, object]],
    question_count: int | None = 11,
    number: int = 1,
) -> None:
    payload: dict[str, object] = {
        "slug": "ti-cozel",
        "number": number,
        "format": "image",
        "title": "Ти – козел. Крылатые фразы.",
        "subtitle": "Отгадать по картинке (11шт)",
        "photo_folder": "ti-cozel",
        "questions": questions,
    }
    if question_count is not None:
        payload["question_count"] = question_count
    settings.contests_dir.mkdir(parents=True, exist_ok=True)
    (settings.contests_dir / "ti-cozel.json").write_text(
        json.dumps(payload, ensure_ascii=False),
        encoding="utf-8",
    )


def _emoji_questions(count: int = 17) -> list[dict[str, object]]:
    result: list[dict[str, object]] = []
    for number in range(1, count + 1):
        question: dict[str, object] = {
            "id": f"q{number:02d}",
            "emoji": EMOJI_HINTS[number - 1],
            "answer": EMOJI_ANSWER_TEXTS[number - 1],
        }
        if number in EMOJI_ACCEPTED:
            question["accepted"] = EMOJI_ACCEPTED[number]
        result.append(question)
    return result


def _emoji_payload(
    questions: list[dict[str, object]] | None = None,
    *,
    number: int = 2,
    question_count: int | None = 17,
) -> dict[str, object]:
    payload: dict[str, object] = {
        "slug": "emoji",
        "number": number,
        "format": "emoji",
        "title": EMOJI_TITLE,
        "subtitle": EMOJI_SUBTITLE,
        "questions": _emoji_questions() if questions is None else questions,
    }
    if question_count is not None:
        payload["question_count"] = question_count
    return payload


def _write_emoji_manifest(
    settings: Settings,
    *,
    questions: list[dict[str, object]] | None = None,
    question_count: int | None = 17,
    number: int = 2,
) -> None:
    payload = _emoji_payload(questions, number=number, question_count=question_count)
    settings.contests_dir.mkdir(parents=True, exist_ok=True)
    (settings.contests_dir / "emoji.json").write_text(
        json.dumps(payload, ensure_ascii=False),
        encoding="utf-8",
    )


def _write_images(settings: Settings, numbers: range | list[int]) -> None:
    folder = settings.upload_photo_dir / "ti-cozel"
    folder.mkdir(parents=True, exist_ok=True)
    for number in numbers:
        (folder / f"{number}.jpg").write_bytes(PHOTO_BYTES)


def test_contest_is_soon_until_all_questions_are_in_manifest(settings: Settings) -> None:
    # Картинки есть под все 11 заданий, но согласованы только 9 вопросов.
    _write_manifest(settings, questions=_questions(9), question_count=11)
    _write_images(settings, range(1, 12))

    with TestClient(create_app(settings)) as client:
        response = client.get("/api/v1/contests")
        assert response.status_code == 200
        summaries = {
            item.slug: item
            for item in (ContestSummary.model_validate(entry) for entry in response.json())
        }
        assert list(summaries) == ["ti-cozel", "emoji"]
        summary = summaries["ti-cozel"]
        assert summary.slug == "ti-cozel"
        assert summary.number == 1
        assert summary.format == "image"
        assert summary.title == "Ти – козел. Крылатые фразы."
        assert summary.subtitle == "Отгадать по картинке (11шт)"
        assert summary.question_count == 11
        assert summary.status == "soon"
        for answer in ANSWER_TEXTS[:9]:
            assert answer not in response.text

        not_ready = client.get("/api/v1/contests/ti-cozel/questions")
        assert not_ready.status_code == 409
        assert not_ready.json()["code"] == "contest_not_ready"
        assert "detail" in not_ready.json()

        answer_response = client.post(
            "/api/v1/contests/ti-cozel/answers",
            json={"question_id": "q04", "answer": "нафига козе баян"},
        )
        assert answer_response.status_code == 409
        assert answer_response.json()["code"] == "contest_not_ready"

    # Добавили недостающие вопросы манифеста — конкурс открывается.
    _write_manifest(settings, questions=_questions(11), question_count=11)
    with TestClient(create_app(settings)) as client:
        summary = next(
            ContestSummary.model_validate(item)
            for item in client.get("/api/v1/contests").json()
            if item["slug"] == "ti-cozel"
        )
        assert summary.status == "open"

        questions_response = client.get("/api/v1/contests/ti-cozel/questions")
        assert questions_response.status_code == 200
        questions = [ContestQuestion.model_validate(item) for item in questions_response.json()]
        assert [question.id for question in questions] == [
            f"q{number:02d}" for number in range(1, 12)
        ]
        assert [question.position for question in questions] == list(range(1, 12))


def test_open_contest_questions_expose_media_metadata_without_answers(
    settings: Settings,
) -> None:
    _write_manifest(settings, questions=_questions(11))
    _write_images(settings, range(1, 12))

    with TestClient(create_app(settings)) as client:
        list_response = client.get("/api/v1/contests")
        assert ContestSummary.model_validate(list_response.json()[0]).status == "open"

        response = client.get("/api/v1/contests/ti-cozel/questions")
        assert response.status_code == 200
        payload = response.json()
        assert len(payload) == 11

        for item in payload:
            assert set(item) == {"id", "position", "image"}
            assert "answer" not in item
            assert "accepted" not in item

        first = ContestQuestion.model_validate(payload[0])
        assert first.id == "q01"
        assert first.position == 1
        assert first.image is not None
        assert first.image.kind == "photo"
        assert first.image.filename == "ti-cozel/1.jpg"
        assert first.image.folder == "ti-cozel"
        assert first.image.original_name == "1.jpg"
        assert first.image.mime_type == "image/jpeg"
        assert first.image.size == len(PHOTO_BYTES)

        for answer in ANSWER_TEXTS:
            assert answer not in response.text
            assert answer not in list_response.text

        file_response = client.get(f"/api/v1/media/photo/{first.image.filename}")
        assert file_response.status_code == 200
        assert file_response.content == PHOTO_BYTES


def test_answer_check_applies_normalization_and_accepts_variants(settings: Settings) -> None:
    _write_manifest(
        settings,
        questions=_questions(11, accepted={4: ["на фига козе баян"]}),
    )
    _write_images(settings, range(1, 12))

    with TestClient(create_app(settings)) as client:
        url = "/api/v1/contests/ti-cozel/answers"

        cases: list[tuple[dict[str, str], bool]] = [
            ({"question_id": "q04", "answer": "  Нафига,   козе — баян!  "}, True),
            ({"question_id": "q04", "answer": "Нафига козе баян"}, True),
            ({"question_id": "q04", "answer": "на фига козе баян"}, True),
            ({"question_id": "q03", "answer": "Не пей, козлёночком станешь"}, True),
            ({"question_id": "q03", "answer": "не   пей   козленочком   станешь"}, True),
            ({"question_id": "q11", "answer": "Рогатый Снеговик!"}, True),
            ({"question_id": "q03", "answer": "не пей козленком станешь"}, False),
            ({"question_id": "q04", "answer": "нафига козе гармонь"}, False),
            ({"question_id": "q01", "answer": "нафига козе баян"}, False),
        ]

        for payload, expected_correct in cases:
            response = client.post(url, json=payload)
            assert response.status_code == 200, payload
            body = response.json()
            assert body["question_id"] == payload["question_id"]
            assert body["correct"] is expected_correct
            if expected_correct:
                number = int(payload["question_id"][1:])
                assert body["answer"] == ANSWER_TEXTS[number - 1]
            else:
                assert "answer" not in body


def test_answer_check_returns_404_and_422_for_bad_requests(settings: Settings) -> None:
    _write_manifest(settings, questions=_questions(11))
    _write_images(settings, range(1, 12))

    with TestClient(create_app(settings)) as client:
        unknown_contest = client.get("/api/v1/contests/unknown/questions")
        assert unknown_contest.status_code == 404
        assert unknown_contest.json()["code"] == "contest_not_found"
        assert "detail" in unknown_contest.json()

        unknown_contest_answer = client.post(
            "/api/v1/contests/unknown/answers",
            json={"question_id": "q01", "answer": "пустить козла в огород"},
        )
        assert unknown_contest_answer.status_code == 404
        assert unknown_contest_answer.json()["code"] == "contest_not_found"

        unknown_question = client.post(
            "/api/v1/contests/ti-cozel/answers",
            json={"question_id": "q99", "answer": "что угодно"},
        )
        assert unknown_question.status_code == 404
        assert unknown_question.json()["code"] == "question_not_found"
        assert "detail" in unknown_question.json()

        for payload in (
            {"question_id": "q04", "answer": ""},
            {"question_id": "q04", "answer": "    "},
            {"question_id": "q04"},
            {"answer": "нафига козе баян"},
        ):
            response = client.post("/api/v1/contests/ti-cozel/answers", json=payload)
            assert response.status_code == 422, payload


def test_contest_is_soon_when_any_image_is_missing(settings: Settings) -> None:
    _write_manifest(settings, questions=_questions(11))
    _write_images(settings, range(1, 11))

    with TestClient(create_app(settings)) as client:
        summary = ContestSummary.model_validate(client.get("/api/v1/contests").json()[0])
        assert summary.question_count == 11
        assert summary.status == "soon"
        assert client.get("/api/v1/contests/ti-cozel/questions").status_code == 409

    _write_images(settings, [11])
    with TestClient(create_app(settings)) as client:
        summary = ContestSummary.model_validate(client.get("/api/v1/contests").json()[0])
        assert summary.status == "open"


def test_manifest_without_explicit_count_uses_subtitle_total(settings: Settings) -> None:
    _write_manifest(settings, questions=_questions(9), question_count=None)
    _write_images(settings, range(1, 10))

    with TestClient(create_app(settings)) as client:
        summary = ContestSummary.model_validate(client.get("/api/v1/contests").json()[0])
        assert summary.question_count == 11
        assert summary.status == "soon"
        assert client.get("/api/v1/contests/ti-cozel/questions").status_code == 409

    _write_manifest(settings, questions=_questions(11), question_count=None)
    _write_images(settings, [10, 11])
    with TestClient(create_app(settings)) as client:
        summary = ContestSummary.model_validate(client.get("/api/v1/contests").json()[0])
        assert summary.status == "open"


def test_broken_manifest_does_not_break_contest_listing(settings: Settings) -> None:
    settings.contests_dir.mkdir(parents=True, exist_ok=True)
    (settings.contests_dir / "broken.json").write_text("{not json", encoding="utf-8")
    _write_manifest(settings, questions=_questions(11))
    _write_images(settings, range(1, 12))

    with TestClient(create_app(settings)) as client:
        response = client.get("/api/v1/contests")
        assert response.status_code == 200
        assert [item["slug"] for item in response.json()] == ["ti-cozel", "emoji"]


def test_repository_manifest_has_nine_filled_questions() -> None:
    manifest_path = Path(__file__).resolve().parents[2] / "app" / "contests" / "ti-cozel.json"
    payload = json.loads(manifest_path.read_text(encoding="utf-8"))

    assert payload["slug"] == "ti-cozel"
    assert payload["number"] == 1
    assert payload["format"] == "image"
    assert payload["title"] == "Ти – козел. Крылатые фразы."
    assert payload["subtitle"] == "Отгадать по картинке (9шт)"
    assert payload["photo_folder"] == "ti-cozel"
    assert payload["question_count"] == 9
    assert [item["id"] for item in payload["questions"]] == [
        f"q{number:02d}" for number in range(1, 10)
    ]
    assert [item["file"] for item in payload["questions"]] == [
        f"{number}.jpg" for number in range(1, 10)
    ]
    assert [item["answer"] for item in payload["questions"]] == [
        "Пустить козла в огород",
        "Доверь козлу капусту",
        "Не пей козленочком станешь",
        "Драть как Сидорову Козу",
        "Как от козла молока",
        "идет коза рогатая",
        "На хромой козе не подъедешь",
        "Любовь зла полюбишь и козла",
        "Не будь козлом отпущения",
    ]
    assert all(item["answer"].strip() for item in payload["questions"])
    assert all("accepted" not in item for item in payload["questions"])


def test_repository_contest_is_soon_until_images_are_registered(client: TestClient) -> None:
    response = client.get("/api/v1/contests")

    assert response.status_code == 200
    summaries = {
        item.slug: item
        for item in (ContestSummary.model_validate(entry) for entry in response.json())
    }
    assert list(summaries) == ["ti-cozel", "emoji"]
    summary = summaries["ti-cozel"]
    assert summary.slug == "ti-cozel"
    assert summary.number == 1
    assert summary.format == "image"
    assert summary.title == "Ти – козел. Крылатые фразы."
    assert summary.subtitle == "Отгадать по картинке (9шт)"
    assert summary.question_count == 9
    assert summary.status == "soon"

    assert client.get("/api/v1/contests/ti-cozel/questions").status_code == 409

    known_question = client.post(
        "/api/v1/contests/ti-cozel/answers",
        json={"question_id": "q01", "answer": "Пустить козла в огород"},
    )
    assert known_question.status_code == 409
    assert known_question.json()["code"] == "contest_not_ready"

    unknown_question = client.post(
        "/api/v1/contests/ti-cozel/answers",
        json={"question_id": "q99", "answer": "что угодно"},
    )
    assert unknown_question.status_code == 404
    assert unknown_question.json()["code"] == "question_not_found"


def test_repository_contest_opens_with_committed_images(settings: Settings) -> None:
    images_source = Path(__file__).resolve().parents[2] / "photo" / "ti-cozel"
    assert sorted(path.name for path in images_source.glob("*.jpg")) == [
        f"{number}.jpg" for number in range(1, 10)
    ]
    shutil.copytree(images_source, settings.upload_photo_dir / "ti-cozel")

    with TestClient(create_app(settings)) as client:
        summary = ContestSummary.model_validate(client.get("/api/v1/contests").json()[0])
        assert summary.question_count == 9
        assert summary.status == "open"

        questions_response = client.get("/api/v1/contests/ti-cozel/questions")
        assert questions_response.status_code == 200
        questions = [ContestQuestion.model_validate(item) for item in questions_response.json()]
        assert [question.id for question in questions] == [
            f"q{number:02d}" for number in range(1, 10)
        ]
        assert [question.position for question in questions] == list(range(1, 10))
        images = [question.image for question in questions if question.image is not None]
        assert len(images) == 9
        assert [image.filename for image in images] == [
            f"ti-cozel/{number}.jpg" for number in range(1, 10)
        ]
        for item in questions_response.json():
            assert set(item) == {"id", "position", "image"}

        first_question_image = questions[0].image
        assert first_question_image is not None
        first_image = client.get(f"/api/v1/media/photo/{first_question_image.filename}")
        assert first_image.status_code == 200
        assert first_image.headers["content-type"] == "image/jpeg"
        assert first_image.content

        correct = client.post(
            "/api/v1/contests/ti-cozel/answers",
            json={"question_id": "q04", "answer": "драть как сидорову козу"},
        )
        assert correct.status_code == 200
        assert correct.json() == {
            "question_id": "q04",
            "correct": True,
            "answer": "Драть как Сидорову Козу",
        }

        normalized = client.post(
            "/api/v1/contests/ti-cozel/answers",
            json={"question_id": "q01", "answer": "  ПУСТИТЬ,   козла — в огород!  "},
        )
        assert normalized.json()["correct"] is True
        assert normalized.json()["answer"] == "Пустить козла в огород"

        wrong = client.post(
            "/api/v1/contests/ti-cozel/answers",
            json={"question_id": "q04", "answer": "сидорова коза"},
        )
        assert wrong.json() == {"question_id": "q04", "correct": False}


def test_manifest_with_blank_answers_stays_soon_even_when_all_images_exist(
    settings: Settings,
) -> None:
    blank_questions = [
        {"id": question["id"], "file": question["file"], "answer": ""}
        for question in _questions(11)
    ]
    _write_manifest(settings, questions=blank_questions, question_count=11)
    _write_images(settings, range(1, 12))

    with TestClient(create_app(settings)) as client:
        summary = ContestSummary.model_validate(client.get("/api/v1/contests").json()[0])
        assert summary.question_count == 11
        assert summary.status == "soon"
        assert client.get("/api/v1/contests/ti-cozel/questions").status_code == 409

    # Заполнили все ответы, кроме последнего, — конкурс всё ещё не готов.
    almost_filled = _questions(11)
    almost_filled[-1]["answer"] = ""
    _write_manifest(settings, questions=almost_filled, question_count=11)
    with TestClient(create_app(settings)) as client:
        summary = ContestSummary.model_validate(client.get("/api/v1/contests").json()[0])
        assert summary.status == "soon"

    _write_manifest(settings, questions=_questions(11), question_count=11)
    with TestClient(create_app(settings)) as client:
        summary = ContestSummary.model_validate(client.get("/api/v1/contests").json()[0])
        assert summary.status == "open"


def test_normalize_answer() -> None:
    assert normalize_answer("  Козёл   отпущения! ") == "козел отпущения"
    assert normalize_answer("ЁЛКА, «ёжик» — всё!") == "елка ежик все"
    assert normalize_answer("!!!") == ""


def _image_payload(
    questions: list[dict[str, object]] | None = None,
    *,
    number: int = 1,
) -> dict[str, object]:
    return {
        "slug": "ti-cozel",
        "number": number,
        "format": "image",
        "title": "Ти – козел. Крылатые фразы.",
        "subtitle": "Отгадать по картинке (11шт)",
        "photo_folder": "ti-cozel",
        "question_count": 11,
        "questions": _questions(11) if questions is None else questions,
    }


def test_emoji_manifest_is_valid_without_photo_folder_and_file() -> None:
    manifest = ContestManifest.model_validate(_emoji_payload())

    assert manifest.slug == "emoji"
    assert manifest.number == 2
    assert manifest.format == "emoji"
    assert manifest.photo_folder is None
    assert manifest.question_count == 17
    assert len(manifest.questions) == 17
    assert all(question.file == "" for question in manifest.questions)
    assert all(question.emoji for question in manifest.questions)

    # Черновик: пустой emoji — валидный манифест, просто конкурс ещё не открыт.
    draft = _emoji_questions()
    draft[0]["emoji"] = ""
    draft[1]["emoji"] = "   "
    manifest_with_drafts = ContestManifest.model_validate(_emoji_payload(draft))
    assert manifest_with_drafts.questions[0].emoji == ""
    assert manifest_with_drafts.questions[1].emoji == "   "


def test_manifest_validation_rejects_wrong_format_mix() -> None:
    bad_format = _emoji_payload()
    bad_format["format"] = "video"
    with pytest.raises(ValidationError):
        ContestManifest.model_validate(bad_format)

    with_photo_folder = _emoji_payload()
    with_photo_folder["photo_folder"] = "emoji"
    with pytest.raises(ValidationError):
        ContestManifest.model_validate(with_photo_folder)

    with_file = _emoji_questions()
    with_file[0]["file"] = "1.jpg"
    with pytest.raises(ValidationError):
        ContestManifest.model_validate(_emoji_payload(with_file))

    bad_number = _emoji_payload()
    bad_number["number"] = 0
    with pytest.raises(ValidationError):
        ContestManifest.model_validate(bad_number)

    with_emoji = _questions(11)
    with_emoji[0]["emoji"] = "🎭"
    with pytest.raises(ValidationError):
        ContestManifest.model_validate(_image_payload(with_emoji))

    without_photo_folder = _image_payload()
    del without_photo_folder["photo_folder"]
    with pytest.raises(ValidationError):
        ContestManifest.model_validate(without_photo_folder)

    without_file = _questions(11)
    del without_file[0]["file"]
    with pytest.raises(ValidationError):
        ContestManifest.model_validate(_image_payload(without_file))


def test_contest_list_contains_both_contests_sorted_by_number(client: TestClient) -> None:
    response = client.get("/api/v1/contests")

    assert response.status_code == 200
    payload = response.json()
    assert [item["slug"] for item in payload] == ["ti-cozel", "emoji"]
    assert [(item["number"], item["format"]) for item in payload] == [
        (1, "image"),
        (2, "emoji"),
    ]
    assert len({item["number"] for item in payload}) == 2
    emoji_summary = payload[1]
    assert emoji_summary["title"] == EMOJI_TITLE
    assert emoji_summary["subtitle"] == EMOJI_SUBTITLE
    assert emoji_summary["question_count"] == 17


def test_contest_list_sort_is_independent_of_file_names(settings: Settings) -> None:
    # Файл emoji.json читается раньше ti-cozel.json, но номера расставляют
    # конкурсы в обратном порядке — сортировка идёт по `number`.
    _write_emoji_manifest(settings, number=1)
    _write_manifest(settings, questions=_questions(11), number=2)

    with TestClient(create_app(settings)) as client:
        payload = client.get("/api/v1/contests").json()

    assert [item["slug"] for item in payload] == ["emoji", "ti-cozel"]
    assert [item["number"] for item in payload] == [1, 2]


def test_manifest_with_duplicate_number_is_skipped(settings: Settings) -> None:
    # emoji.json читается первым и занимает номер 2; ti-cozel с тем же номером
    # считается некорректным и не ломает список.
    _write_manifest(settings, questions=_questions(11), number=2)

    with TestClient(create_app(settings)) as client:
        response = client.get("/api/v1/contests")
        assert response.status_code == 200
        assert [item["slug"] for item in response.json()] == ["emoji"]


def test_open_emoji_contest_returns_questions_without_media(settings: Settings) -> None:
    _write_emoji_manifest(settings)
    assert not settings.upload_photo_dir.exists()

    with TestClient(create_app(settings)) as client:
        list_response = client.get("/api/v1/contests")
        emoji_summary = next(
            ContestSummary.model_validate(item)
            for item in list_response.json()
            if item["slug"] == "emoji"
        )
        assert emoji_summary.number == 2
        assert emoji_summary.format == "emoji"
        assert emoji_summary.question_count == 17
        assert emoji_summary.status == "open"

        response = client.get("/api/v1/contests/emoji/questions")
        assert response.status_code == 200
        payload = response.json()
        assert len(payload) == 17
        assert [item["id"] for item in payload] == [f"q{number:02d}" for number in range(1, 18)]
        assert [item["position"] for item in payload] == list(range(1, 18))
        assert [item["emoji"] for item in payload] == EMOJI_HINTS

        for item in payload:
            assert set(item) == {"id", "position", "emoji"}
            assert "image" not in item
            assert "answer" not in item
            assert "accepted" not in item

        first = ContestQuestion.model_validate(payload[0])
        assert first.id == "q01"
        assert first.position == 1
        assert first.emoji == EMOJI_HINTS[0]
        assert first.image is None

        leaks = [
            *EMOJI_ANSWER_TEXTS,
            *(value for values in EMOJI_ACCEPTED.values() for value in values),
        ]
        for answer in leaks:
            assert answer not in response.text
            assert answer not in list_response.text


@pytest.mark.parametrize(
    "mutate",
    [
        "missing_question",
        "blank_emoji",
        "whitespace_emoji",
        "blank_answer",
    ],
)
def test_emoji_contest_is_soon_until_all_hints_and_answers_are_filled(
    settings: Settings,
    mutate: str,
) -> None:
    questions = _emoji_questions()
    if mutate == "missing_question":
        questions = questions[:16]
    elif mutate == "blank_emoji":
        questions[4]["emoji"] = ""
    elif mutate == "whitespace_emoji":
        questions[4]["emoji"] = "   "
    else:
        questions[4]["answer"] = ""
    _write_emoji_manifest(settings, questions=questions)

    with TestClient(create_app(settings)) as client:
        emoji_summary = next(
            ContestSummary.model_validate(item)
            for item in client.get("/api/v1/contests").json()
            if item["slug"] == "emoji"
        )
        assert emoji_summary.status == "soon"
        assert emoji_summary.question_count == 17

        questions_response = client.get("/api/v1/contests/emoji/questions")
        assert questions_response.status_code == 409
        assert questions_response.json()["code"] == "contest_not_ready"
        assert questions_response.json()["detail"]

        answer_response = client.post(
            "/api/v1/contests/emoji/answers",
            json={"question_id": "q01", "answer": EMOJI_ANSWER_TEXTS[0]},
        )
        assert answer_response.status_code == 409
        assert answer_response.json()["code"] == "contest_not_ready"

    _write_emoji_manifest(settings)
    with TestClient(create_app(settings)) as client:
        emoji_summary = next(
            ContestSummary.model_validate(item)
            for item in client.get("/api/v1/contests").json()
            if item["slug"] == "emoji"
        )
        assert emoji_summary.status == "open"
        assert client.get("/api/v1/contests/emoji/questions").status_code == 200


def test_emoji_answer_check_normalizes_and_accepts_variants(settings: Settings) -> None:
    _write_emoji_manifest(settings)

    with TestClient(create_app(settings)) as client:
        url = "/api/v1/contests/emoji/answers"
        cases: list[tuple[dict[str, str], bool, str | None]] = [
            (
                {"question_id": "q01", "answer": "  КАРНАВАЛЬНАЯ   ночь! "},
                True,
                "Карнавальная ночь",
            ),
            ({"question_id": "q09", "answer": "елки"}, True, "Ёлки"),
            ({"question_id": "q12", "answer": "щелкунчик"}, True, "Щелкунчик"),
            ({"question_id": "q04", "answer": "Двенадцать месяцев"}, True, "12 месяцев"),
            (
                {
                    "question_id": "q11",
                    "answer": "ИРОНИЯ СУДЬБЫ, ИЛИ С ЛЁГКИМ ПАРОМ!",
                },
                True,
                "Ирония судьбы, или С лёгким паром!",
            ),
            (
                {"question_id": "q11", "answer": "ирония судьбы"},
                True,
                "Ирония судьбы, или С лёгким паром!",
            ),
            (
                {"question_id": "q13", "answer": "три орешка золушки"},
                True,
                "Три орешка для Золушки",
            ),
            ({"question_id": "q14", "answer": "гарри потер"}, True, "Гарри Поттер"),
            ({"question_id": "q01", "answer": "ирония судьбы"}, False, None),
            ({"question_id": "q02", "answer": "Морозко 2"}, False, None),
        ]

        for payload, expected_correct, canonical in cases:
            response = client.post(url, json=payload)
            assert response.status_code == 200, payload
            body = response.json()
            assert body["question_id"] == payload["question_id"]
            assert body["correct"] is expected_correct
            if expected_correct:
                assert body["answer"] == canonical
            else:
                assert body == {"question_id": payload["question_id"], "correct": False}


def test_emoji_answer_check_returns_404_and_422_for_bad_requests(settings: Settings) -> None:
    _write_emoji_manifest(settings)

    with TestClient(create_app(settings)) as client:
        unknown_contest = client.get("/api/v1/contests/unknown/questions")
        assert unknown_contest.status_code == 404
        assert unknown_contest.json()["code"] == "contest_not_found"
        assert unknown_contest.json()["detail"]

        unknown_contest_answer = client.post(
            "/api/v1/contests/unknown/answers",
            json={"question_id": "q01", "answer": EMOJI_ANSWER_TEXTS[0]},
        )
        assert unknown_contest_answer.status_code == 404
        assert unknown_contest_answer.json()["code"] == "contest_not_found"

        unknown_question = client.post(
            "/api/v1/contests/emoji/answers",
            json={"question_id": "q99", "answer": "что угодно"},
        )
        assert unknown_question.status_code == 404
        assert unknown_question.json()["code"] == "question_not_found"
        assert "detail" in unknown_question.json()

        for payload in (
            {"question_id": "q01", "answer": ""},
            {"question_id": "q01", "answer": "    "},
            {"question_id": "q01"},
            {"answer": EMOJI_ANSWER_TEXTS[0]},
        ):
            response = client.post("/api/v1/contests/emoji/answers", json=payload)
            assert response.status_code == 422, payload


def test_repository_emoji_manifest_has_seventeen_approved_hints_and_answers() -> None:
    manifest_path = Path(__file__).resolve().parents[2] / "app" / "contests" / "emoji.json"
    payload = json.loads(manifest_path.read_text(encoding="utf-8"))

    assert payload["slug"] == "emoji"
    assert payload["number"] == 2
    assert payload["format"] == "emoji"
    assert payload["title"] == EMOJI_TITLE
    assert payload["subtitle"] == EMOJI_SUBTITLE
    assert payload["question_count"] == 17
    assert "photo_folder" not in payload
    assert [item["id"] for item in payload["questions"]] == [
        f"q{number:02d}" for number in range(1, 18)
    ]
    assert [item["answer"] for item in payload["questions"]] == EMOJI_ANSWER_TEXTS
    assert [item["emoji"] for item in payload["questions"]] == EMOJI_HINTS
    assert all(item["emoji"].strip() for item in payload["questions"])
    assert all("file" not in item for item in payload["questions"])
    accepted = {
        index: item["accepted"]
        for index, item in enumerate(payload["questions"], start=1)
        if "accepted" in item
    }
    assert accepted == EMOJI_ACCEPTED
    assert ContestManifest.model_validate(payload).format == "emoji"


def test_repository_emoji_contest_is_open_without_media(
    client: TestClient,
) -> None:
    emoji_summary = next(
        ContestSummary.model_validate(item)
        for item in client.get("/api/v1/contests").json()
        if item["slug"] == "emoji"
    )
    assert emoji_summary.number == 2
    assert emoji_summary.format == "emoji"
    assert emoji_summary.question_count == 17
    assert emoji_summary.status == "open"

    questions_response = client.get("/api/v1/contests/emoji/questions")
    assert questions_response.status_code == 200
    payload = questions_response.json()
    assert len(payload) == 17
    assert [item["emoji"] for item in payload] == EMOJI_HINTS
    assert [item["id"] for item in payload] == [f"q{number:02d}" for number in range(1, 18)]
    assert [item["position"] for item in payload] == list(range(1, 18))
    for item in payload:
        assert set(item) == {"id", "position", "emoji"}

    answer_response = client.post(
        "/api/v1/contests/emoji/answers",
        json={"question_id": "q01", "answer": "Карнавальная ночь"},
    )
    assert answer_response.status_code == 200
    assert answer_response.json() == {
        "question_id": "q01",
        "correct": True,
        "answer": "Карнавальная ночь",
    }

    accepted_response = client.post(
        "/api/v1/contests/emoji/answers",
        json={"question_id": "q14", "answer": "гарри потер"},
    )
    assert accepted_response.status_code == 200
    assert accepted_response.json()["correct"] is True
    assert accepted_response.json()["answer"] == "Гарри Поттер"
