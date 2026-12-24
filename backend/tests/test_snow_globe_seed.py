"""Тесты CLI-заполнения продового каталога «Снежного шара»."""

from __future__ import annotations

import json
from pathlib import Path
from typing import cast

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.core.config import Settings
from app.main import create_app
from app.models.snow_globe import SnowGlobeDraw, SnowGlobePrize
from app.schemas.snow_globe import SnowGlobeSeedPrize
from app.scripts import seed_snow_globe_prizes
from app.services import snow_globe_service
from app.services.snow_globe_service import SnowGlobeSeedError

DRAW_HEADERS = {"X-Snow-Globe-Draw": "1"}


def _prod_settings(settings: Settings) -> Settings:
    return settings.model_copy(update={"snow_globe_use_mock": "0"})


def _write_json(path: Path, payload: object) -> Path:
    path.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    return path


def _item(identifier: str = "p1", quantity: int = 3, **extra: object) -> dict[str, object]:
    return {
        "id": identifier,
        "emoji": "🎁",
        "title": f"Приз {identifier}",
        "description": f"Описание приза {identifier}.",
        "quantity": quantity,
        **extra,
    }


def _seed(app: FastAPI, payload: object) -> list[SnowGlobeSeedPrize]:
    items = snow_globe_service.validate_seed_payload(payload)
    with app.state.session_factory() as session:
        snow_globe_service.seed_prod_prizes(session, items)
    return items


def test_validation_rejects_bad_fields_and_duplicates() -> None:
    with pytest.raises(SnowGlobeSeedError):
        snow_globe_service.validate_seed_payload({"not": "array"})

    for bad in [
        {**_item(), "id": ""},
        {**_item(), "id": "   "},
        {**_item(), "emoji": ""},
        {**_item(), "title": ""},
        {**_item(), "description": ""},
        {**_item(), "quantity": 0},
        {**_item(), "quantity": -2},
        {**_item(), "quantity": "3"},
        {**_item(), "quantity": 1.5},
        {**_item(), "quantity": True},
        {**_item(), "is_active": "yes"},
    ]:
        payload = bad if isinstance(bad, list) else [bad]
        with pytest.raises(SnowGlobeSeedError):
            snow_globe_service.validate_seed_payload(payload)

    with pytest.raises(SnowGlobeSeedError):
        snow_globe_service.validate_seed_payload(_item())
    with pytest.raises(SnowGlobeSeedError):
        snow_globe_service.validate_seed_payload([_item("dup"), _item("dup")])


def test_validate_accepts_optional_fields_and_empty_array() -> None:
    assert snow_globe_service.validate_seed_payload([]) == []
    items = snow_globe_service.validate_seed_payload(
        [_item("a", 2, is_active=False, sort_order=5), _item("b", 1)]
    )
    assert items[0].is_active is False
    assert items[0].sort_order == 5
    assert items[1].is_active is True
    assert items[1].sort_order == 0


def test_seed_writes_only_prod_and_does_not_touch_mock_or_runtime_history(
    app: FastAPI,
    client: TestClient,
) -> None:
    mock_before = client.get("/api/v1/snow-globe").json()
    turn_response = client.post("/api/v1/snow-globe/turns", headers=DRAW_HEADERS)
    assert turn_response.status_code == 201
    turn = turn_response.json()
    reveal_response = client.post(
        f"/api/v1/snow-globe/turns/{turn['turn_id']}/reveal",
        headers=DRAW_HEADERS,
    )
    assert reveal_response.status_code == 201
    with app.state.session_factory() as session:
        draws_before = session.scalar(select(func.count()).select_from(SnowGlobeDraw))
        mock_rows_before = [
            (row.id, row.quantity_remaining)
            for row in session.scalars(
                select(SnowGlobePrize)
                .where(SnowGlobePrize.source == "mock")
                .order_by(SnowGlobePrize.id)
            )
        ]
        assert draws_before == 0

    _seed(app, [_item("prod-a", 4), _item("prod-b", 2, sort_order=9)])

    with app.state.session_factory() as session:
        prod = session.scalars(
            select(SnowGlobePrize)
            .where(SnowGlobePrize.source == "prod")
            .order_by(SnowGlobePrize.id)
        ).all()
        assert [row.id for row in prod] == ["prod-a", "prod-b"]
        assert all(row.quantity_total == row.quantity_remaining for row in prod)
        assert prod[1].sort_order == 9
        assert session.scalar(select(func.count()).select_from(SnowGlobeDraw)) == 0
        mock_rows_after = [
            (row.id, row.quantity_remaining)
            for row in session.scalars(
                select(SnowGlobePrize)
                .where(SnowGlobePrize.source == "mock")
                .order_by(SnowGlobePrize.id)
            )
        ]
        assert mock_rows_after == mock_rows_before
    assert mock_before["history"] == []
    state_after_seed = client.get("/api/v1/snow-globe").json()
    assert len(state_after_seed["history"]) == 1
    assert state_after_seed["history"][0]["turn_id"] == turn["turn_id"]

    prod_settings = _prod_settings(app.state.settings)
    with TestClient(create_app(prod_settings)) as prod_client:
        state = prod_client.get("/api/v1/snow-globe").json()
        assert state["requested_source"] == "prod"
        assert state["source"] == "prod"
        assert state["fallback_to_mock"] is False
        assert [prize["id"] for prize in state["prizes"]] == ["prod-a", "prod-b"]
        assert state["history"] == []


def test_seed_is_idempotent_and_preserves_issued_quantity(
    app: FastAPI,
    client: TestClient,
) -> None:
    _ = client
    payload = [_item("p1", 3), _item("p2", 2)]
    _seed(app, payload)

    with app.state.session_factory() as session:
        row = session.get(SnowGlobePrize, ("prod", "p1"))
        assert row is not None
        row.quantity_remaining = 1  # выдано 2 из 3
        session.commit()

    _seed(app, payload)

    with app.state.session_factory() as session:
        rows = session.scalars(select(SnowGlobePrize).where(SnowGlobePrize.source == "prod")).all()
        assert len(rows) == 2
        row = session.get(SnowGlobePrize, ("prod", "p1"))
        assert row is not None
        assert row.quantity_total == 3
        assert row.quantity_remaining == 1

    # Увеличение тиража добавляет остаток ровно на разницу.
    _seed(app, [_item("p1", 5), _item("p2", 2)])
    with app.state.session_factory() as session:
        row = session.get(SnowGlobePrize, ("prod", "p1"))
        assert row is not None
        assert row.quantity_total == 5
        assert row.quantity_remaining == 3

    # Уменьшение до уже выданного количества допустимо, но не возвращает выдачу.
    _seed(app, [_item("p1", 2), _item("p2", 2)])
    with app.state.session_factory() as session:
        row = session.get(SnowGlobePrize, ("prod", "p1"))
        assert row is not None
        assert row.quantity_total == 2
        assert row.quantity_remaining == 0


def test_seed_decrease_below_issued_is_atomic_and_validates_all_first(
    app: FastAPI,
    client: TestClient,
) -> None:
    _ = client
    _seed(app, [_item("p1", 3), _item("p2", 2)])
    with app.state.session_factory() as session:
        row = session.get(SnowGlobePrize, ("prod", "p1"))
        assert row is not None
        row.quantity_remaining = 1  # выдано 2
        session.commit()

    payload_bad = [_item("p1", 1), _item("p3", 1)]  # p1: 1 < выданных 2
    with pytest.raises(SnowGlobeSeedError):
        _seed(app, payload_bad)
    # После ошибки валидации ничего не записано.
    with app.state.session_factory() as session:
        assert session.get(SnowGlobePrize, ("prod", "p3")) is None

    with pytest.raises(SnowGlobeSeedError):
        _seed(app, [_item("p1", 4), _item("p2", 1), _item("p1", 1)])

    with pytest.raises(SnowGlobeSeedError):
        _seed(app, [_item("p1", 1), _item("p2", 1)])  # 1 < выданных 2
    with app.state.session_factory() as session:
        row = session.get(SnowGlobePrize, ("prod", "p1"))
        assert row is not None
        assert row.quantity_total == 3
        assert row.quantity_remaining == 1
        p2 = session.get(SnowGlobePrize, ("prod", "p2"))
        assert p2 is not None
        assert p2.quantity_total == 2
        p3 = session.get(SnowGlobePrize, ("prod", "p3"))
        assert p3 is None


def test_seed_does_not_delete_missing_rows_and_respects_optional_updates(
    app: FastAPI,
    client: TestClient,
) -> None:
    _ = client
    _seed(app, [_item("p1", 2, sort_order=7), _item("p2", 2)])
    _seed(app, [_item("p1", 2)])  # p2 отсутствует — остаётся; sort_order не задан — сохраняется
    with app.state.session_factory() as session:
        rows = session.scalars(select(SnowGlobePrize).where(SnowGlobePrize.source == "prod")).all()
        assert {row.id for row in rows} == {"p1", "p2"}
        p1 = session.get(SnowGlobePrize, ("prod", "p1"))
        assert p1 is not None
        assert p1.sort_order == 7

    _seed(app, [_item("p1", 2, is_active=False)])
    with app.state.session_factory() as session:
        p1 = session.get(SnowGlobePrize, ("prod", "p1"))
        assert p1 is not None
        assert p1.is_active is False


def test_cli_main_loads_file_and_reports_errors(
    settings: Settings,
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
) -> None:
    path = _write_json(tmp_path / "prizes.json", [_item("cli-p1", 2)])
    code = seed_snow_globe_prizes.main([str(path)], settings=settings)
    assert code == 0
    assert "создано 1" in capsys.readouterr().out

    bad_path = _write_json(tmp_path / "bad.json", [_item("bad", 0)])
    assert seed_snow_globe_prizes.main([str(bad_path)], settings=settings) == 2
    assert "Ошибка" in capsys.readouterr().err

    broken = tmp_path / "broken.json"
    broken.write_text("{not json", encoding="utf-8")
    assert seed_snow_globe_prizes.main([str(broken)], settings=settings) == 2

    from app.db.session import create_database

    engine, session_factory = create_database(settings.database_url)
    try:
        with session_factory() as session:
            row = session.get(SnowGlobePrize, ("prod", "cli-p1"))
            assert row is not None
            assert row.quantity_total == 2
            assert row.quantity_remaining == 2
    finally:
        engine.dispose()


def test_cli_does_not_run_on_regular_startup(settings: Settings) -> None:
    with TestClient(create_app(settings)) as client:
        state = client.get("/api/v1/snow-globe").json()
        assert state["source"] == "mock"
        with cast(FastAPI, client.app).state.session_factory() as session:
            assert (
                session.scalar(
                    select(func.count())
                    .select_from(SnowGlobePrize)
                    .where(SnowGlobePrize.source == "prod")
                )
                == 0
            )
