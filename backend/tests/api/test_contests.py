import json
import shutil
from pathlib import Path

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from app.schemas.contest import ContestQuestion, ContestSummary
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
) -> None:
    payload: dict[str, object] = {
        "slug": "ti-cozel",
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
        summaries = [ContestSummary.model_validate(item) for item in response.json()]
        assert len(summaries) == 1
        summary = summaries[0]
        assert summary.slug == "ti-cozel"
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
        summary = ContestSummary.model_validate(client.get("/api/v1/contests").json()[0])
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
        assert [item["slug"] for item in response.json()] == ["ti-cozel"]


def test_repository_manifest_has_nine_filled_questions() -> None:
    manifest_path = Path(__file__).resolve().parents[2] / "app" / "contests" / "ti-cozel.json"
    payload = json.loads(manifest_path.read_text(encoding="utf-8"))

    assert payload["slug"] == "ti-cozel"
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
    summaries = [ContestSummary.model_validate(item) for item in response.json()]
    assert len(summaries) == 1
    summary = summaries[0]
    assert summary.slug == "ti-cozel"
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
        assert [question.image.filename for question in questions] == [
            f"ti-cozel/{number}.jpg" for number in range(1, 10)
        ]
        for item in questions_response.json():
            assert set(item) == {"id", "position", "image"}

        first_image = client.get(f"/api/v1/media/photo/{questions[0].image.filename}")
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
