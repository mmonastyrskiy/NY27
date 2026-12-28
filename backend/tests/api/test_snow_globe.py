"""Тесты API и бизнес-логики лотереи «Снежный шар»."""

from __future__ import annotations

import secrets
from concurrent.futures import ThreadPoolExecutor
from typing import Any, cast

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.main import create_app
from app.models.snow_globe import SnowGlobeDraw, SnowGlobePrize
from app.services import snow_globe_service

DRAW_HEADERS = {"X-Snow-Globe-Draw": "1"}

MOCK_ORDER = [
    "white-branch",
    "fir-branch",
    "party-cracker",
    "glitter-gel",
    "holiday-sprinkles",
    "pizza-stickers",
    "wooden-train",
    "ornament-set",
    "sheep-white",
    "sheep-orange",
    "sheep-red",
    "toys-tube",
    "bauble-turquoise",
    "bauble-purple",
    "notebook",
]
MOCK_QUANTITIES = {
    "white-branch": 1,
    "fir-branch": 1,
    "party-cracker": 1,
    "glitter-gel": 1,
    "holiday-sprinkles": 1,
    "pizza-stickers": 1,
    "wooden-train": 1,
    "ornament-set": 1,
    "sheep-white": 1,
    "sheep-orange": 1,
    "sheep-red": 1,
    "toys-tube": 1,
    "bauble-turquoise": 1,
    "bauble-purple": 1,
    "notebook": 1,
}


def _app(client: TestClient) -> FastAPI:
    return cast(FastAPI, client.app)


def _prod_settings(settings: Settings, **updates: object) -> Settings:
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


def _start(client: TestClient) -> dict[str, Any]:
    response = client.post("/api/v1/snow-globe/turns", headers=DRAW_HEADERS)
    assert response.status_code in {200, 201}, response.text
    return cast(dict[str, object], response.json())


def _reveal(client: TestClient, turn_id: object) -> dict[str, Any]:
    response = client.post(
        f"/api/v1/snow-globe/turns/{turn_id}/reveal",
        headers=DRAW_HEADERS,
    )
    assert response.status_code in {200, 201}, response.text
    return cast(dict[str, object], response.json())


def _complete_turn(client: TestClient) -> dict[str, Any]:
    turn = _start(client)
    return _reveal(client, turn["turn_id"])


def _remaining(state: dict[str, object]) -> dict[str, int]:
    prizes = cast(list[dict[str, object]], state["prizes"])
    return {str(prize["id"]): cast(int, prize["quantity_remaining"]) for prize in prizes}


def test_default_state_starts_at_stage_one_without_legacy_fields(client: TestClient) -> None:
    response = client.get("/api/v1/snow-globe")

    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    data = response.json()
    assert data["requested_source"] == "mock"
    assert data["source"] == "mock"
    assert data["fallback_to_mock"] is False
    assert data["status"] == "open"
    assert data["stage"] == 1
    assert data["pending_turn"] is None
    assert data["numbers"] == {"n": 15, "issued": 0, "available": 15}
    assert data["history"] == []
    assert "draws_count" not in data
    assert "last_draw" not in data
    assert [prize["id"] for prize in data["prizes"]] == MOCK_ORDER
    assert [prize["quantity_remaining"] for prize in data["prizes"]] == [
        MOCK_QUANTITIES[identifier] for identifier in MOCK_ORDER
    ]
    assert sum(prize["quantity_remaining"] for prize in data["prizes"]) == 15
    for prize in data["prizes"]:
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


def test_snow_globe_n_is_positive_and_defaults_to_fifteen(
    settings: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    assert settings.snow_globe_n == 15
    assert settings.model_copy(update={"snow_globe_n": 1}).snow_globe_n == 1
    monkeypatch.setenv("SNOW_GLOBE_N", "7")
    assert Settings(_env_file=None).snow_globe_n == 7
    for invalid in (0, -1):
        with pytest.raises(ValueError):
            Settings(_env_file=None, snow_globe_n=invalid)
    with pytest.raises(ValueError):
        Settings(_env_file=None, snow_globe_n="not-a-number")


def test_first_stage_reserves_number_without_prize_or_stock_change(client: TestClient) -> None:
    before = client.get("/api/v1/snow-globe").json()
    response = client.post("/api/v1/snow-globe/turns", headers=DRAW_HEADERS)

    assert response.status_code == 201
    assert set(response.json()) == {"turn_id", "number", "opened_at", "source"}
    turn = response.json()
    assert isinstance(turn["number"], int)
    assert 1 <= turn["number"] <= 15
    assert turn["opened_at"].endswith("Z")
    assert turn["source"] == "mock"
    assert "prize" not in turn

    state = client.get("/api/v1/snow-globe").json()
    assert state["stage"] == 2
    assert state["pending_turn"]["id"] == turn["turn_id"]
    assert state["pending_turn"]["number"] == turn["number"]
    assert state["pending_turn"]["opened_at"] == turn["opened_at"]
    assert set(state["pending_turn"]) == {"id", "number", "opened_at"}
    assert state["numbers"] == {"n": 15, "issued": 1, "available": 14}
    assert state["history"] == []
    assert state["prizes"] == before["prizes"]
    assert "prize" not in state["pending_turn"]


def test_second_stage_snapshots_prize_and_writes_history_once(client: TestClient) -> None:
    before = _remaining(client.get("/api/v1/snow-globe").json())
    turn = _start(client)
    response = client.post(
        f"/api/v1/snow-globe/turns/{turn['turn_id']}/reveal",
        headers=DRAW_HEADERS,
    )

    assert response.status_code == 201
    result = response.json()
    assert set(result) == {"turn_id", "number", "prize", "drawn_at", "source"}
    assert result["turn_id"] == turn["turn_id"]
    assert result["number"] == turn["number"]
    assert result["source"] == "mock"
    assert result["drawn_at"].endswith("Z")
    assert set(result["prize"]) == {"id", "emoji", "title", "description"}

    state = client.get("/api/v1/snow-globe").json()
    assert state["stage"] == 1
    assert state["pending_turn"] is None
    assert state["numbers"] == {"n": 15, "issued": 1, "available": 14}
    assert len(state["history"]) == 1
    assert state["history"][0] == {
        "turn_id": result["turn_id"],
        "number": result["number"],
        "prize": result["prize"],
        "drawn_at": result["drawn_at"],
    }
    after = _remaining(state)
    assert sum(after.values()) == sum(before.values()) - 1
    assert after[result["prize"]["id"]] == before[result["prize"]["id"]] - 1

    # Повтор второго этапа идемпотентен: тот же результат, без списания и дубля.
    repeated = client.post(
        f"/api/v1/snow-globe/turns/{turn['turn_id']}/reveal",
        headers=DRAW_HEADERS,
    )
    assert repeated.status_code == 200
    assert repeated.json() == result
    after_repeat = client.get("/api/v1/snow-globe").json()
    assert _remaining(after_repeat) == after
    assert after_repeat["history"] == state["history"]
    assert after_repeat["numbers"] == state["numbers"]


def test_repeat_first_stage_returns_same_pending_turn_without_spending_number(
    client: TestClient,
) -> None:
    first = client.post("/api/v1/snow-globe/turns", headers=DRAW_HEADERS)
    second = client.post("/api/v1/snow-globe/turns", headers=DRAW_HEADERS)

    assert first.status_code == 201
    assert second.status_code == 200
    assert second.json() == first.json()
    state = client.get("/api/v1/snow-globe").json()
    assert state["numbers"]["issued"] == 1
    assert state["stage"] == 2


def test_turn_numbers_are_unique_and_exhaust_at_n(settings: Settings) -> None:
    small = settings.model_copy(update={"snow_globe_n": 3})
    with TestClient(create_app(small)) as client:
        numbers = []
        for _ in range(3):
            turn = _start(client)
            numbers.append(turn["number"])
            _reveal(client, turn["turn_id"])

        assert sorted(numbers) == [1, 2, 3]
        state = client.get("/api/v1/snow-globe").json()
        assert state["stage"] == 1
        assert state["numbers"] == {"n": 3, "issued": 3, "available": 0}
        assert state["status"] == "open"
        assert sum(_remaining(state).values()) == 12

        blocked = client.post("/api/v1/snow-globe/turns", headers=DRAW_HEADERS)
        assert blocked.status_code == 409
        assert blocked.json()["code"] == "snow_globe_numbers_exhausted"
        assert client.get("/api/v1/snow-globe").json() == state


def test_last_reserved_number_can_still_be_revealed_after_exhaustion(settings: Settings) -> None:
    one = settings.model_copy(update={"snow_globe_n": 1})
    with TestClient(create_app(one)) as client:
        turn = _start(client)
        state = client.get("/api/v1/snow-globe").json()
        assert state["stage"] == 2
        assert state["numbers"] == {"n": 1, "issued": 1, "available": 0}
        # Пока номер ожидает приз, повтор первого этапа возвращает тот же ход.
        assert client.post("/api/v1/snow-globe/turns", headers=DRAW_HEADERS).json() == turn
        result = _reveal(client, turn["turn_id"])
        assert result["number"] == 1
        blocked = client.post("/api/v1/snow-globe/turns", headers=DRAW_HEADERS)
        assert blocked.json()["code"] == "snow_globe_numbers_exhausted"


def test_prize_without_tickets_or_active_prizes_is_not_consumed(client: TestClient) -> None:
    turn = _start(client)
    app = _app(client)
    with app.state.session_factory() as session:
        for prize in session.scalars(select(SnowGlobePrize)).all():
            prize.quantity_remaining = 0
        session.commit()

    blocked = client.post(
        f"/api/v1/snow-globe/turns/{turn['turn_id']}/reveal",
        headers=DRAW_HEADERS,
    )
    assert blocked.status_code == 409
    assert blocked.json()["code"] == "snow_globe_sold_out"
    state = client.get("/api/v1/snow-globe").json()
    assert state["stage"] == 2
    assert state["pending_turn"]["number"] == turn["number"]
    assert state["history"] == []
    assert state["status"] == "sold_out"

    with app.state.session_factory() as session:
        for prize in session.scalars(select(SnowGlobePrize)).all():
            prize.is_active = False
        session.commit()
    blocked = client.post(
        f"/api/v1/snow-globe/turns/{turn['turn_id']}/reveal",
        headers=DRAW_HEADERS,
    )
    assert blocked.status_code == 409
    assert blocked.json()["code"] == "snow_globe_not_ready"


def test_unknown_turn_is_rejected_without_changes(client: TestClient) -> None:
    before = client.get("/api/v1/snow-globe").json()
    response = client.post(
        "/api/v1/snow-globe/turns/not-a-turn/reveal",
        headers=DRAW_HEADERS,
    )
    assert response.status_code == 409
    assert response.json()["code"] == "snow_globe_turn_not_current"
    assert client.get("/api/v1/snow-globe").json() == before


def test_prize_selection_keeps_ticket_probabilities(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    app = _app(client)
    with app.state.session_factory() as session:
        for prize in session.scalars(select(SnowGlobePrize)).all():
            prize.is_active = prize.id in {"white-branch", "fir-branch", "party-cracker"}
        by_id = {prize.id: prize for prize in session.scalars(select(SnowGlobePrize)).all()}
        by_id["white-branch"].quantity_total = 2
        by_id["white-branch"].quantity_remaining = 2
        by_id["fir-branch"].quantity_total = 2
        by_id["fir-branch"].quantity_remaining = 2
        by_id["party-cracker"].quantity_total = 1
        by_id["party-cracker"].quantity_remaining = 1
        session.commit()

    numbers = iter([1, 2, 3, 4, 5])
    monkeypatch.setattr(
        snow_globe_service,
        "_choose_number",
        lambda n, issued: next(numbers),
    )
    tickets = iter([0, 1, 2, 1, 0])
    seen_sums: list[int] = []

    def fake_randbelow(total: int) -> int:
        seen_sums.append(total)
        return next(tickets)

    monkeypatch.setattr(secrets, "randbelow", fake_randbelow)

    expected = ["white-branch", "fir-branch", "party-cracker", "fir-branch", "white-branch"]
    for identifier in expected:
        result = _complete_turn(client)
        assert result["prize"]["id"] == identifier

    assert seen_sums == [5, 4, 3, 2, 1]
    state = client.get("/api/v1/snow-globe").json()
    assert state["status"] == "sold_out"
    assert state["history"][0]["prize"]["id"] == "white-branch"
    assert sum(_remaining(state).values()) == 0


def test_number_and_prize_use_independent_random_choices(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[int] = []

    def fake_randbelow(total: int) -> int:
        calls.append(total)
        return 0

    monkeypatch.setattr(secrets, "randbelow", fake_randbelow)
    turn = _start(client)
    state = client.get("/api/v1/snow-globe").json()
    assert state["pending_turn"]["number"] == 1
    assert calls == [15]
    assert state["stage"] == 2

    result = _reveal(client, turn["turn_id"])
    assert calls == [15, 15]
    assert result["prize"]["id"] == "white-branch"  # первый доступный приз в порядке каталога
    _complete_turn(client)
    assert calls == [15, 15, 14, 14]


def test_second_stage_uses_turn_source_after_fallback_switch(settings: Settings) -> None:
    prod = _prod_settings(settings)
    with TestClient(create_app(prod)) as client:
        # Прод пуст — фактический источник mock.
        assert client.get("/api/v1/snow-globe").json()["source"] == "mock"
        turn = _start(client)
        assert turn["source"] == "mock"

        with _app(client).state.session_factory() as session:
            _add_prize(session, identifier="prod-one", quantity_total=1)
        prod_state = client.get("/api/v1/snow-globe").json()
        assert prod_state["source"] == "prod"
        assert prod_state["stage"] == 1
        assert prod_state["history"] == []
        assert prod_state["pending_turn"] is None

        # Второй этап старого mock-хода остаётся mock и не трогает новый prod-каталог.
        mock_result = _reveal(client, turn["turn_id"])
        assert mock_result["source"] == "mock"
        with _app(client).state.session_factory() as session:
            prod_row = session.get(SnowGlobePrize, ("prod", "prod-one"))
            assert prod_row is not None and prod_row.quantity_remaining == 1

        prod_turn = _start(client)
        assert prod_turn["source"] == "prod"
        prod_result = _reveal(client, prod_turn["turn_id"])
        assert prod_result["source"] == "prod"
        assert prod_result["prize"]["id"] == "prod-one"
        assert client.get("/api/v1/snow-globe").json()["status"] == "sold_out"


def test_mock_and_prod_keep_separate_pools_and_history(settings: Settings) -> None:
    prod = _prod_settings(settings)
    with TestClient(create_app(prod)) as client:
        with _app(client).state.session_factory() as session:
            _add_prize(session, identifier="prod-prize", quantity_total=2)
        assert client.get("/api/v1/snow-globe").json()["source"] == "prod"
        first = _complete_turn(client)
        assert first["source"] == "prod"
        prod_state = client.get("/api/v1/snow-globe").json()
        assert prod_state["history"][0]["turn_id"] == first["turn_id"]
        assert prod_state["numbers"]["issued"] == 1

        with _app(client).state.session_factory() as session:
            for row in session.scalars(
                select(SnowGlobePrize).where(SnowGlobePrize.source == "prod")
            ):
                row.is_active = False
            session.commit()
        mock_state = client.get("/api/v1/snow-globe").json()
        assert mock_state["source"] == "mock"
        assert mock_state["history"] == []
        assert mock_state["numbers"]["issued"] == 0
        mock_turn = _start(client)
        assert 1 <= mock_turn["number"] <= 15
        assert client.get("/api/v1/snow-globe").json()["numbers"]["issued"] == 1


def test_reveal_replay_after_next_turn_started_does_not_touch_new_turn(client: TestClient) -> None:
    first = _start(client)
    first_result = _reveal(client, first["turn_id"])
    second = _start(client)
    remaining = _remaining(client.get("/api/v1/snow-globe").json())
    history_before = client.get("/api/v1/snow-globe").json()["history"]

    replay = client.post(
        f"/api/v1/snow-globe/turns/{first['turn_id']}/reveal",
        headers=DRAW_HEADERS,
    )
    assert replay.status_code == 200
    assert replay.json() == first_result
    state = client.get("/api/v1/snow-globe").json()
    assert state["pending_turn"]["id"] == second["turn_id"]
    assert state["history"] == history_before
    assert _remaining(state) == remaining


def test_request_validation_preflight_and_no_old_draw(client: TestClient) -> None:
    before = client.get("/api/v1/snow-globe").json()
    missing = client.post("/api/v1/snow-globe/turns")
    assert missing.status_code == 403
    assert missing.json()["code"] == "snow_globe_draw_forbidden"
    wrong_header = client.post(
        "/api/v1/snow-globe/turns",
        headers={"X-Snow-Globe-Draw": "0"},
    )
    assert wrong_header.status_code == 403
    wrong_origin = client.post(
        "/api/v1/snow-globe/turns",
        headers={**DRAW_HEADERS, "Origin": "http://evil.example"},
    )
    assert wrong_origin.status_code == 403
    assert wrong_origin.json()["code"] == "snow_globe_draw_forbidden"

    allowed = client.post(
        "/api/v1/snow-globe/turns",
        headers={**DRAW_HEADERS, "Origin": "http://localhost:3000"},
    )
    assert allowed.status_code == 201
    turn = allowed.json()
    assert (
        client.post(
            f"/api/v1/snow-globe/turns/{turn['turn_id']}/reveal",
            headers={"X-Snow-Globe-Draw": "1", "Origin": "http://evil.example"},
        ).status_code
        == 403
    )
    assert client.get("/api/v1/snow-globe").json()["pending_turn"]["id"] == turn["turn_id"]

    preflight = client.options(
        "/api/v1/snow-globe/turns",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "x-snow-globe-draw",
        },
    )
    assert preflight.status_code == 200
    assert preflight.headers["access-control-allow-origin"] == "http://localhost:3000"

    old = client.post("/api/v1/snow-globe/draw", headers=DRAW_HEADERS)
    assert old.status_code == 404
    state = client.get("/api/v1/snow-globe").json()
    assert state["pending_turn"]["id"] == turn["turn_id"]
    assert state["history"] == []
    assert _remaining(state) == _remaining(before)


def test_wildcard_cors_does_not_allow_mutating_request(settings: Settings) -> None:
    wildcard = settings.model_copy(update={"cors_origins": "*"})
    with TestClient(create_app(wildcard)) as client:
        response = client.post(
            "/api/v1/snow-globe/turns",
            headers={**DRAW_HEADERS, "Origin": "http://localhost:3000"},
        )
        assert response.status_code == 403
        state = client.get("/api/v1/snow-globe").json()
        assert state["stage"] == 1
        assert state["numbers"]["issued"] == 0


def test_fallback_and_prod_sold_out_semantics_remain(settings: Settings) -> None:
    prod = _prod_settings(settings)
    with TestClient(create_app(prod)) as client:
        state = client.get("/api/v1/snow-globe").json()
        assert state["source"] == "mock"
        assert state["fallback_to_mock"] is True
        turn = _start(client)
        assert turn["source"] == "mock"
        result = _reveal(client, turn["turn_id"])
        assert result["source"] == "mock"

        with _app(client).state.session_factory() as session:
            _add_prize(
                session,
                identifier="last-one",
                quantity_total=1,
                quantity_remaining=0,
                title="Пустой продовый приз",
            )
        state = client.get("/api/v1/snow-globe").json()
        assert state["source"] == "prod"
        assert state["fallback_to_mock"] is False
        assert state["status"] == "sold_out"
        blocked = client.post("/api/v1/snow-globe/turns", headers=DRAW_HEADERS)
        assert blocked.status_code == 409
        assert blocked.json()["code"] == "snow_globe_sold_out"
        assert client.get("/api/v1/snow-globe").json()["stage"] == 1


def test_not_ready_when_actual_source_has_no_active_prizes(settings: Settings) -> None:
    prod = _prod_settings(settings)
    with TestClient(create_app(prod)) as client:
        with _app(client).state.session_factory() as session:
            session.execute(delete(SnowGlobePrize).where(SnowGlobePrize.source == "mock"))
            session.commit()
        state = client.get("/api/v1/snow-globe").json()
        assert state["source"] == "mock"
        assert state["fallback_to_mock"] is True
        assert state["status"] == "not_ready"
        assert state["prizes"] == []
        response = client.post("/api/v1/snow-globe/turns", headers=DRAW_HEADERS)
        assert response.status_code == 409
        assert response.json()["code"] == "snow_globe_not_ready"
        assert client.get("/api/v1/snow-globe").json()["numbers"]["issued"] == 0


def test_restart_resets_number_session_but_persists_prod_stock(settings: Settings) -> None:
    prod = _prod_settings(settings)
    with TestClient(create_app(prod)) as client:
        with _app(client).state.session_factory() as session:
            _add_prize(session, identifier="persistent", quantity_total=2)
        first = _complete_turn(client)
        before = client.get("/api/v1/snow-globe").json()
        assert before["numbers"]["issued"] == 1
        assert _remaining(before) == {"persistent": 1}

    with TestClient(create_app(prod)) as client:
        state = client.get("/api/v1/snow-globe").json()
        assert state["stage"] == 1
        assert state["pending_turn"] is None
        assert state["history"] == []
        assert state["numbers"] == {"n": 15, "issued": 0, "available": 15}
        assert _remaining(state) == {"persistent": 1}

        old = client.post(
            f"/api/v1/snow-globe/turns/{first['turn_id']}/reveal",
            headers=DRAW_HEADERS,
        )
        assert old.status_code == 409
        assert old.json()["code"] == "snow_globe_turn_not_current"
        assert _remaining(client.get("/api/v1/snow-globe").json()) == {"persistent": 1}

        second = _complete_turn(client)
        assert 1 <= second["number"] <= 15
        assert second["prize"]["id"] == "persistent"
        assert client.get("/api/v1/snow-globe").json()["status"] == "sold_out"


def test_restart_restores_mock_stock_but_not_prod_or_mock_catalog_fields(
    settings: Settings,
) -> None:
    prod = _prod_settings(settings)
    with TestClient(create_app(prod)) as client:
        with _app(client).state.session_factory() as session:
            _add_prize(session, identifier="prod-kept", quantity_total=3, quantity_remaining=1)
            mock_by_id = {
                row.id: row
                for row in session.scalars(
                    select(SnowGlobePrize).where(SnowGlobePrize.source == "mock")
                )
            }
            mock_by_id["white-branch"].quantity_remaining = 0
            mock_by_id["fir-branch"].quantity_remaining = 0
            mock_by_id["fir-branch"].is_active = False
            mock_by_id["fir-branch"].sort_order = 77
            mock_by_id["fir-branch"].title = "Пользовательское название"
            session.commit()
        with _app(client).state.session_factory() as session:
            assert session.scalar(select(func.count()).select_from(SnowGlobeDraw)) == 0

    with TestClient(create_app(prod)) as client:
        # После рестарта активен prod; его остаток не изменился.
        state = client.get("/api/v1/snow-globe").json()
        assert state["source"] == "prod"
        assert _remaining(state) == {"prod-kept": 1}

        with _app(client).state.session_factory() as session:
            mock = {
                row.id: row
                for row in session.scalars(
                    select(SnowGlobePrize).where(SnowGlobePrize.source == "mock")
                )
            }
            for identifier, row in mock.items():
                assert row.quantity_remaining == row.quantity_total == MOCK_QUANTITIES[identifier]
            assert mock["fir-branch"].is_active is False
            assert mock["fir-branch"].sort_order == 77
            assert mock["fir-branch"].title == "Пользовательское название"
            assert mock["white-branch"].quantity_remaining == 1

        # Явный mock показывает восстановленный полный тираж, даже если до рестарта был 0.
        with TestClient(create_app(settings)) as mock_client:
            state = mock_client.get("/api/v1/snow-globe").json()
            assert state["source"] == "mock"
            assert state["status"] == "open"
            assert state["history"] == []
            assert state["stage"] == 1
            assert _remaining(state) == {
                identifier: quantity
                for identifier, quantity in MOCK_QUANTITIES.items()
                if identifier != "fir-branch"
            }
            # prod-остаток и здесь не восстановлен
            with _app(mock_client).state.session_factory() as session:
                prod_row = session.get(SnowGlobePrize, ("prod", "prod-kept"))
                assert prod_row is not None and prod_row.quantity_remaining == 1


def test_mock_stock_restores_even_after_sold_out_and_does_not_readd_deleted_row(
    settings: Settings,
) -> None:
    with TestClient(create_app(settings)) as client:
        app = _app(client)
        with app.state.session_factory() as session:
            for row in session.scalars(
                select(SnowGlobePrize).where(SnowGlobePrize.source == "mock")
            ):
                row.quantity_remaining = 0
            session.execute(
                delete(SnowGlobePrize).where(
                    SnowGlobePrize.source == "mock", SnowGlobePrize.id == "notebook"
                )
            )
            session.commit()
        assert client.get("/api/v1/snow-globe").json()["status"] == "sold_out"
        assert client.post("/api/v1/snow-globe/turns", headers=DRAW_HEADERS).status_code == 409

    with TestClient(create_app(settings)) as client:
        state = client.get("/api/v1/snow-globe").json()
        assert state["status"] == "open"
        assert "notebook" not in [prize["id"] for prize in state["prizes"]]
        assert all(
            prize["quantity_remaining"] == prize["quantity_total"] for prize in state["prizes"]
        )


def test_history_snapshot_survives_catalog_edit_in_same_session(client: TestClient) -> None:
    result = _complete_turn(client)
    app = _app(client)
    with app.state.session_factory() as session:
        row = session.scalar(
            select(SnowGlobePrize).where(
                SnowGlobePrize.source == "mock",
                SnowGlobePrize.id == result["prize"]["id"],
            )
        )
        assert row is not None
        row.title = "Изменённое название"
        row.description = "Изменённое описание"
        session.commit()

    state = client.get("/api/v1/snow-globe").json()
    assert state["history"][0]["prize"] == result["prize"]
    assert state["history"][0]["prize"]["title"] != "Изменённое название"
    current = next(p for p in state["prizes"] if p["id"] == result["prize"]["id"])
    assert current["title"] == "Изменённое название"


def test_legacy_draw_rows_are_ignored_and_no_new_draws_are_written(client: TestClient) -> None:
    app = _app(client)
    with app.state.session_factory() as session:
        session.add(
            SnowGlobeDraw(
                source="mock",
                number=1,
                prize_id="legacy",
                emoji="🎁",
                title="Старый журнал",
                description="Не должен попасть в историю.",
            )
        )
        session.commit()
        legacy_count = session.scalar(select(func.count()).select_from(SnowGlobeDraw))
        assert legacy_count == 1

    state = client.get("/api/v1/snow-globe").json()
    assert state["history"] == []
    assert state["stage"] == 1
    assert state["numbers"]["issued"] == 0

    turn = _start(client)
    _reveal(client, turn["turn_id"])
    with app.state.session_factory() as session:
        assert session.scalar(select(func.count()).select_from(SnowGlobeDraw)) == 1


def test_parallel_first_stage_calls_reserve_one_number(app: FastAPI) -> None:
    with TestClient(app) as client:
        runtime = app.state.snow_globe_runtime
        session_factory = app.state.session_factory

        def one_start(_: int) -> str:
            with session_factory() as session:
                try:
                    result, _created = snow_globe_service.start_turn(
                        session, app.state.settings, runtime
                    )
                    return result.turn_id
                except Exception as exc:  # noqa: BLE001
                    return f"error:{getattr(exc, 'code', type(exc).__name__)}"

        with ThreadPoolExecutor(max_workers=10) as pool:
            outcomes = list(pool.map(one_start, range(20)))

        assert len(set(outcomes)) == 1
        assert not any(item.startswith("error:") for item in outcomes)
        state = client.get("/api/v1/snow-globe").json()
        assert state["numbers"]["issued"] == 1
        assert state["stage"] == 2


def test_parallel_reveals_of_same_turn_consume_one_prize(app: FastAPI) -> None:
    with TestClient(app) as client:
        turn = _start(client)
        runtime = app.state.snow_globe_runtime
        session_factory = app.state.session_factory
        before = _remaining(client.get("/api/v1/snow-globe").json())

        def one_reveal(_: int) -> str:
            with session_factory() as session:
                try:
                    result, created = snow_globe_service.reveal_prize(
                        session,
                        runtime,
                        cast(str, turn["turn_id"]),
                    )
                    return f"{'created' if created else 'replay'}:{result.prize.id}:{result.number}"
                except Exception as exc:  # noqa: BLE001
                    return f"error:{getattr(exc, 'code', type(exc).__name__)}"

        with ThreadPoolExecutor(max_workers=10) as pool:
            outcomes = list(pool.map(one_reveal, range(20)))

        assert len({item.split(":", 1)[1] for item in outcomes}) == 1
        assert [item.split(":", 1)[0] for item in outcomes].count("created") == 1
        state = client.get("/api/v1/snow-globe").json()
        assert state["history"][0]["number"] == turn["number"]
        assert len(state["history"]) == 1
        assert sum(_remaining(state).values()) == sum(before.values()) - 1
        assert all(value >= 0 for value in _remaining(state).values())


def test_state_get_is_stable_and_does_not_create_turn(client: TestClient) -> None:
    first = client.get("/api/v1/snow-globe").json()
    second = client.get("/api/v1/snow-globe").json()
    assert first == second
    assert first["stage"] == 1
    assert len({prize["id"] for prize in first["prizes"]}) == 15
    assert all("prize" not in prize for prize in first["prizes"])
