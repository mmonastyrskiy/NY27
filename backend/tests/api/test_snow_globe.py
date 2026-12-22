"""Тесты API и бизнес-логики лотереи «Снежный шар»."""

from __future__ import annotations

import secrets
from concurrent.futures import ThreadPoolExecutor
from typing import cast

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.main import create_app
from app.models.snow_globe import SnowGlobeDraw, SnowGlobePrize
from app.services import snow_globe_service

DRAW_HEADERS = {"X-Snow-Globe-Draw": "1"}


def _app(client: TestClient) -> FastAPI:
    return cast(FastAPI, client.app)


MOCK_ORDER = [
    "game",
    "plaid",
    "headphones",
    "sweets",
    "candles",
    "socks",
    "scarf",
    "ornament",
]
MOCK_QUANTITIES = {
    "game": 1,
    "plaid": 2,
    "headphones": 2,
    "sweets": 4,
    "candles": 5,
    "socks": 3,
    "scarf": 2,
    "ornament": 6,
}


def _prod_settings(settings: Settings, **updates: str) -> Settings:
    return settings.model_copy(update={"snow_globe_use_mock": "0", **updates})


def _add_prize(
    session: Session,
    *,
    source: str = "prod",
    identifier: str = "prod-prize",
    quantity_total: int = 2,
    quantity_remaining: int | None = None,
    is_active: bool = True,
    sort_order: int = 0,
    title: str = "Продовый приз",
) -> SnowGlobePrize:
    prize = SnowGlobePrize(
        source=source,
        id=identifier,
        emoji="🎁",
        title=title,
        description="Описание продового приза.",
        quantity_total=quantity_total,
        quantity_remaining=quantity_total if quantity_remaining is None else quantity_remaining,
        is_active=is_active,
        sort_order=sort_order,
    )
    session.add(prize)
    session.commit()
    return prize


def test_default_mock_state_returns_fixture_and_contract(client: TestClient) -> None:
    response = client.get("/api/v1/snow-globe")

    assert response.status_code == 200
    data = response.json()
    assert data["requested_source"] == "mock"
    assert data["source"] == "mock"
    assert data["fallback_to_mock"] is False
    assert data["status"] == "open"
    assert data["draws_count"] == 0
    assert data["last_draw"] is None
    assert [prize["id"] for prize in data["prizes"]] == MOCK_ORDER
    assert [prize["quantity_total"] for prize in data["prizes"]] == [
        MOCK_QUANTITIES[identifier] for identifier in MOCK_ORDER
    ]
    assert [prize["quantity_remaining"] for prize in data["prizes"]] == [
        MOCK_QUANTITIES[identifier] for identifier in MOCK_ORDER
    ]
    assert sum(prize["quantity_remaining"] for prize in data["prizes"]) == 25
    for prize in data["prizes"]:
        assert prize["description"].strip()
        assert prize["emoji"].strip()
        assert prize["title"].strip()
        assert set(prize) == {
            "id",
            "emoji",
            "title",
            "description",
            "quantity_total",
            "quantity_remaining",
        }
        assert "weight" not in prize
        assert "promo_code" not in prize
        assert "caption" not in prize


def test_mock_setting_only_exact_one_enables_mock(settings: Settings) -> None:
    assert settings.snow_globe_use_mock_enabled is True
    for value, expected in [
        ("1", True),
        ("0", False),
        ("", False),
        ("true", False),
        (" 1", False),
        ("01", False),
    ]:
        candidate = settings.model_copy(update={"snow_globe_use_mock": value})
        assert candidate.snow_globe_use_mock_enabled is expected


def test_draw_decrements_snapshot_and_sold_out(client: TestClient) -> None:
    response = client.post("/api/v1/snow-globe/draw", headers=DRAW_HEADERS)

    assert response.status_code == 201
    draw = response.json()
    assert draw["number"] == 1
    assert draw["requested_source"] == "mock"
    assert draw["source"] == "mock"
    assert draw["fallback_to_mock"] is False
    assert draw["status"] == "open"
    assert draw["drawn_at"].endswith("Z")
    prize = draw["prize"]
    assert prize["description"]
    assert set(prize) == {"id", "emoji", "title", "description"}

    state = client.get("/api/v1/snow-globe").json()
    assert state["draws_count"] == 1
    assert state["last_draw"]["number"] == 1
    assert state["last_draw"]["prize"] == prize
    remaining = {item["id"]: item["quantity_remaining"] for item in state["prizes"]}
    assert sum(remaining.values()) == 24
    assert remaining[prize["id"]] == MOCK_QUANTITIES[prize["id"]] - 1


def test_full_ticket_run_exhausts_mock_and_never_goes_negative(client: TestClient) -> None:
    drawn_ids: list[str] = []
    for number in range(1, 26):
        response = client.post("/api/v1/snow-globe/draw", headers=DRAW_HEADERS)
        assert response.status_code == 201, response.text
        data = response.json()
        assert data["number"] == number
        assert data["status"] == ("sold_out" if number == 25 else "open")
        drawn_ids.append(data["prize"]["id"])

    for identifier, quantity in MOCK_QUANTITIES.items():
        assert drawn_ids.count(identifier) == quantity

    state = client.get("/api/v1/snow-globe").json()
    assert state["status"] == "sold_out"
    assert state["draws_count"] == 25
    assert state["last_draw"]["number"] == 25
    assert all(prize["quantity_remaining"] == 0 for prize in state["prizes"])
    assert state["source"] == "mock"
    assert state["fallback_to_mock"] is False

    blocked = client.post("/api/v1/snow-globe/draw", headers=DRAW_HEADERS)
    assert blocked.status_code == 409
    assert blocked.json()["code"] == "snow_globe_sold_out"
    assert client.get("/api/v1/snow-globe").json()["draws_count"] == 25


def test_ticket_boundaries_skip_inactive_and_exhausted(
    app: FastAPI,
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    with app.state.session_factory() as session:
        for prize in session.scalars(select(SnowGlobePrize)).all():
            prize.is_active = prize.id in {"plaid", "sweets", "socks"}
        by_id = {prize.id: prize for prize in session.scalars(select(SnowGlobePrize)).all()}
        by_id["plaid"].quantity_total = 2
        by_id["plaid"].quantity_remaining = 2
        by_id["sweets"].quantity_total = 2
        by_id["sweets"].quantity_remaining = 2
        by_id["socks"].quantity_total = 1
        by_id["socks"].quantity_remaining = 1
        session.commit()

    tickets = iter([0, 1, 2, 1, 0])
    seen_sums: list[int] = []

    def fake_randbelow(total: int) -> int:
        seen_sums.append(total)
        return next(tickets)

    monkeypatch.setattr(secrets, "randbelow", fake_randbelow)

    expected = ["plaid", "sweets", "socks", "sweets", "plaid"]
    statuses = []
    for _ in range(len(expected)):
        response = client.post("/api/v1/snow-globe/draw", headers=DRAW_HEADERS)
        assert response.status_code == 201
        expected_id = expected.pop(0)
        assert response.json()["prize"]["id"] == expected_id
        statuses.append(response.json()["status"])

    assert seen_sums == [5, 4, 3, 2, 1]
    assert statuses == ["open", "open", "open", "open", "sold_out"]
    assert client.post("/api/v1/snow-globe/draw", headers=DRAW_HEADERS).status_code == 409


def test_fallback_to_mock_only_when_no_active_prod_rows(settings: Settings) -> None:
    prod = _prod_settings(settings)
    with TestClient(create_app(prod)) as client:
        state = client.get("/api/v1/snow-globe").json()
        assert state["requested_source"] == "prod"
        assert state["source"] == "mock"
        assert state["fallback_to_mock"] is True
        assert [prize["id"] for prize in state["prizes"]] == MOCK_ORDER

        draw = client.post("/api/v1/snow-globe/draw", headers=DRAW_HEADERS)
        assert draw.status_code == 201
        assert draw.json()["source"] == "mock"
        assert draw.json()["fallback_to_mock"] is True

        with _app(client).state.session_factory() as session:
            # Неактивная продовая строка не считается активным каталогом.
            _add_prize(session, identifier="draft", is_active=False, sort_order=99)
        state = client.get("/api/v1/snow-globe").json()
        assert state["source"] == "mock"
        assert state["fallback_to_mock"] is True

        with _app(client).state.session_factory() as session:
            _add_prize(
                session,
                identifier="prod-a",
                quantity_total=2,
                sort_order=1,
                title="Плед продовый",
            )
            _add_prize(
                session,
                identifier="prod-b",
                quantity_total=2,
                sort_order=0,
                title="Кружка продовая",
            )
        state = client.get("/api/v1/snow-globe").json()
        assert state["source"] == "prod"
        assert state["fallback_to_mock"] is False
        assert state["requested_source"] == "prod"
        assert [prize["id"] for prize in state["prizes"]] == ["prod-b", "prod-a"]
        assert state["draws_count"] == 0
        assert state["last_draw"] is None

        draw = client.post("/api/v1/snow-globe/draw", headers=DRAW_HEADERS)
        assert draw.json()["source"] == "prod"
        assert draw.json()["fallback_to_mock"] is False
        assert draw.json()["prize"]["id"] in {"prod-a", "prod-b"}

        with _app(client).state.session_factory() as session:
            for row in session.scalars(
                select(SnowGlobePrize).where(SnowGlobePrize.source == "prod")
            ):
                row.is_active = False
            session.commit()
        state = client.get("/api/v1/snow-globe").json()
        assert state["source"] == "mock"
        assert state["fallback_to_mock"] is True


def test_prod_sold_out_does_not_fallback(settings: Settings) -> None:
    prod = _prod_settings(settings)
    with TestClient(create_app(prod)) as client:
        with _app(client).state.session_factory() as session:
            _add_prize(
                session,
                identifier="last-one",
                quantity_total=1,
                quantity_remaining=0,
                title="Пустой продовый приз",
            )
        state = client.get("/api/v1/snow-globe").json()
        assert state["requested_source"] == "prod"
        assert state["source"] == "prod"
        assert state["fallback_to_mock"] is False
        assert state["status"] == "sold_out"
        assert [prize["id"] for prize in state["prizes"]] == ["last-one"]
        assert state["draws_count"] == 0

        response = client.post("/api/v1/snow-globe/draw", headers=DRAW_HEADERS)
        assert response.status_code == 409
        assert response.json()["code"] == "snow_globe_sold_out"
        assert client.get("/api/v1/snow-globe").json()["draws_count"] == 0


def test_explicit_mock_ignores_filled_prod_catalog(settings: Settings) -> None:
    with TestClient(create_app(settings)) as client:
        with _app(client).state.session_factory() as session:
            _add_prize(session, identifier="prod-only", quantity_total=1)
        state = client.get("/api/v1/snow-globe").json()
        assert state["requested_source"] == "mock"
        assert state["source"] == "mock"
        assert state["fallback_to_mock"] is False
        assert "prod-only" not in [prize["id"] for prize in state["prizes"]]


def test_not_ready_when_actual_source_has_no_active_prizes(settings: Settings) -> None:
    prod = _prod_settings(settings)
    with TestClient(create_app(prod)) as client:
        with _app(client).state.session_factory() as session:
            session.execute(
                delete(SnowGlobePrize).where(SnowGlobePrize.source == "mock"),
            )
            session.commit()
        state = client.get("/api/v1/snow-globe").json()
        assert state["source"] == "mock"
        assert state["fallback_to_mock"] is True
        assert state["status"] == "not_ready"
        assert state["prizes"] == []
        response = client.post("/api/v1/snow-globe/draw", headers=DRAW_HEADERS)
        assert response.status_code == 409
        assert response.json()["code"] == "snow_globe_not_ready"
        assert client.get("/api/v1/snow-globe").json()["draws_count"] == 0


def test_draw_request_validation_and_preflight(
    client: TestClient,
) -> None:
    before = client.get("/api/v1/snow-globe").json()

    missing = client.post("/api/v1/snow-globe/draw")
    assert missing.status_code == 403
    assert missing.json()["code"] == "snow_globe_draw_forbidden"

    wrong_header = client.post(
        "/api/v1/snow-globe/draw",
        headers={"X-Snow-Globe-Draw": "0"},
    )
    assert wrong_header.status_code == 403

    wrong_origin = client.post(
        "/api/v1/snow-globe/draw",
        headers={**DRAW_HEADERS, "Origin": "http://evil.example"},
    )
    assert wrong_origin.status_code == 403
    assert wrong_origin.json()["code"] == "snow_globe_draw_forbidden"

    preflight = client.options(
        "/api/v1/snow-globe/draw",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "x-snow-globe-draw",
        },
    )
    assert preflight.status_code == 200
    assert preflight.headers["access-control-allow-origin"] == "http://localhost:3000"

    after = client.get("/api/v1/snow-globe").json()
    assert after["draws_count"] == before["draws_count"]
    assert after["prizes"] == before["prizes"]

    allowed = client.post(
        "/api/v1/snow-globe/draw",
        headers={**DRAW_HEADERS, "Origin": "http://localhost:3000"},
    )
    assert allowed.status_code == 201
    assert allowed.json()["number"] == 1

    # Локальный небраузерный вызов без Origin с заголовком тоже разрешён.
    no_origin = client.post("/api/v1/snow-globe/draw", headers=DRAW_HEADERS)
    assert no_origin.status_code == 201


def test_wildcard_cors_does_not_allow_origin_draw(settings: Settings) -> None:
    wildcard = settings.model_copy(update={"cors_origins": "*"})
    with TestClient(create_app(wildcard)) as client:
        response = client.post(
            "/api/v1/snow-globe/draw",
            headers={**DRAW_HEADERS, "Origin": "http://localhost:3000"},
        )
        assert response.status_code == 403
        assert client.get("/api/v1/snow-globe").json()["draws_count"] == 0


def test_draw_persists_restart_and_snapshot_survives_catalog_edits(
    settings: Settings,
) -> None:
    with TestClient(create_app(settings)) as client:
        first = client.post("/api/v1/snow-globe/draw", headers=DRAW_HEADERS).json()
        state = client.get("/api/v1/snow-globe").json()
        remaining_after = {prize["id"]: prize["quantity_remaining"] for prize in state["prizes"]}
        with _app(client).state.session_factory() as session:
            row = session.scalar(
                select(SnowGlobePrize).where(
                    SnowGlobePrize.source == "mock",
                    SnowGlobePrize.id == first["prize"]["id"],
                )
            )
            assert row is not None
            row.title = "Изменённое название"
            row.description = "Изменённое описание"
            session.commit()

    with TestClient(create_app(settings)) as client:
        state = client.get("/api/v1/snow-globe").json()
        assert state["draws_count"] == 1
        assert state["last_draw"]["number"] == 1
        assert state["last_draw"]["prize"] == first["prize"]
        assert state["last_draw"]["prize"]["title"] != "Изменённое название"
        assert {
            prize["id"]: prize["quantity_remaining"] for prize in state["prizes"]
        } == remaining_after
        assert (
            next(prize for prize in state["prizes"] if prize["id"] == first["prize"]["id"])["title"]
            == "Изменённое название"
        )


def test_restart_does_not_restore_missing_or_used_mock_rows(settings: Settings) -> None:
    with TestClient(create_app(settings)) as client:
        client.post("/api/v1/snow-globe/draw", headers=DRAW_HEADERS)
        state = client.get("/api/v1/snow-globe").json()
        expected_remaining = {
            prize["id"]: prize["quantity_remaining"]
            for prize in state["prizes"]
            if prize["id"] != "ornament"
        }
        with _app(client).state.session_factory() as session:
            session.execute(
                delete(SnowGlobePrize).where(
                    SnowGlobePrize.source == "mock",
                    SnowGlobePrize.id == "ornament",
                )
            )
            session.commit()

    with TestClient(create_app(settings)) as client:
        state = client.get("/api/v1/snow-globe").json()
        ids = [prize["id"] for prize in state["prizes"]]
        assert ids == [identifier for identifier in MOCK_ORDER if identifier != "ornament"]
        assert {
            prize["id"]: prize["quantity_remaining"] for prize in state["prizes"]
        } == expected_remaining
        assert state["draws_count"] == 1


def test_mock_seed_does_not_create_prod_rows(client: TestClient) -> None:
    with _app(client).state.session_factory() as session:
        prod_count = session.scalar(
            select(SnowGlobePrize.id).where(SnowGlobePrize.source == "prod").limit(1)
        )
    assert prod_count is None


def test_parallel_draws_do_not_oversell_or_duplicate_numbers(app: FastAPI) -> None:
    with TestClient(app) as client:
        session_factory = app.state.session_factory

        def one_draw(_: int) -> str:
            with session_factory() as session:
                try:
                    result = snow_globe_service.draw_prize(session, app.state.settings)
                    return f"ok:{result.number}:{result.prize.id}"
                except Exception as exc:  # noqa: BLE001 - тест проверяет все ошибки
                    code = getattr(exc, "code", type(exc).__name__)
                    return f"error:{code}"

        with ThreadPoolExecutor(max_workers=10) as pool:
            outcomes = list(pool.map(one_draw, range(30)))

        successes = [item for item in outcomes if item.startswith("ok:")]
        errors = [item for item in outcomes if item.startswith("error:")]
        assert len(successes) == 25, (len(successes), errors[:5])
        assert all(item == "error:snow_globe_sold_out" for item in errors)
        numbers = sorted(int(item.split(":")[1]) for item in successes)
        assert numbers == list(range(1, 26))

        with session_factory() as session:
            prizes = session.scalars(
                select(SnowGlobePrize).where(SnowGlobePrize.source == "mock")
            ).all()
            assert all(prize.quantity_remaining == 0 for prize in prizes)
            assert all(prize.quantity_remaining >= 0 for prize in prizes)
            draws = session.scalars(select(SnowGlobeDraw)).all()
            assert sorted(draw.number for draw in draws) == list(range(1, 26))

        state = client.get("/api/v1/snow-globe").json()
        assert state["status"] == "sold_out"
        assert state["draws_count"] == 25


def test_sources_have_independent_remaining_and_journals(settings: Settings) -> None:
    prod = _prod_settings(settings)
    with TestClient(create_app(settings)) as mock_client:
        with _app(mock_client).state.session_factory() as session:
            _add_prize(session, identifier="prod-one", quantity_total=1)
        mock_draw = mock_client.post("/api/v1/snow-globe/draw", headers=DRAW_HEADERS).json()

    with TestClient(create_app(prod)) as prod_client:
        state = prod_client.get("/api/v1/snow-globe").json()
        assert state["source"] == "prod"
        assert state["draws_count"] == 0
        assert state["last_draw"] is None
        assert state["prizes"][0]["quantity_remaining"] == 1
        prod_draw = prod_client.post("/api/v1/snow-globe/draw", headers=DRAW_HEADERS).json()
        assert prod_draw["number"] == 1
        assert prod_draw["prize"]["id"] == "prod-one"
        assert prod_draw["status"] == "sold_out"

    with TestClient(create_app(settings)) as mock_client:
        state = mock_client.get("/api/v1/snow-globe").json()
        assert state["draws_count"] == 1
        assert state["last_draw"]["prize"] == mock_draw["prize"]


def test_get_does_not_mutate_and_unknown_ids_are_unique(
    client: TestClient,
) -> None:
    first = client.get("/api/v1/snow-globe").json()
    second = client.get("/api/v1/snow-globe").json()
    assert first == second
    assert len({prize["id"] for prize in first["prizes"]}) == 8


def test_draw_time_is_utc(client: TestClient) -> None:
    draw = client.post("/api/v1/snow-globe/draw", headers=DRAW_HEADERS).json()
    state = client.get("/api/v1/snow-globe").json()
    assert draw["drawn_at"] == state["last_draw"]["drawn_at"]
    assert draw["drawn_at"].endswith("Z")
