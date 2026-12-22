from fastapi import APIRouter, Request, status

from ...core.exceptions import SnowGlobeDrawForbiddenError
from ...schemas.snow_globe import (
    SnowGlobeDrawResponse,
    SnowGlobeStateRead,
)
from ...services import snow_globe_service
from ..deps import AppSettings, DbSession

router = APIRouter(prefix="/snow-globe", tags=["snow-globe"])

DRAW_HEADER = "X-Snow-Globe-Draw"


@router.get(
    "",
    response_model=SnowGlobeStateRead,
    summary="Состояние лотереи «Снежный шар»",
)
def get_snow_globe_endpoint(
    db: DbSession,
    settings: AppSettings,
) -> SnowGlobeStateRead:
    """Вернуть активный каталог, остатки, источник, статус и последний ход.

    `requested_source` — что задаёт серверная настройка `SNOW_GLOBE_USE_MOCK`:
    точное значение `1` — `mock`, иначе `prod`. `source` — фактически
    выбранный источник. При запрошенном `prod` и отсутствии активных продовых
    строк используется `mock` с `fallback_to_mock: true`. Активные строки с
    нулевым остатком считаются `sold_out` и fallback не включают.

    `prizes` содержит все активные призы фактического источника в порядке
    `sort_order`, затем `id`, включая исчерпанные. `status` — `open`,
    `sold_out` или `not_ready`. `last_draw` — последняя запись журнала
    текущего источника или `null`. `GET` ничего не меняет.
    """

    return snow_globe_service.get_state(db, settings)


def _verify_draw_request(request: Request, settings: AppSettings) -> None:
    """Проверить Origin по явному CORS-списку и обязательный заголовок.

    Проверки выполняются до любых изменений остатков и журнала. Заголовок
    `Origin` может отсутствовать у небраузерного локального вызова; если он
    присутствует, он обязан точно входить в `CORS_ORIGINS` (звёздочка не
    считается совпадением).
    """

    origin = request.headers.get("origin")
    if origin is not None:
        allowed = {item for item in settings.cors_origin_list if item != "*"}
        if origin not in allowed:
            raise SnowGlobeDrawForbiddenError("Недопустимый Origin для розыгрыша")
    if request.headers.get(DRAW_HEADER) != "1":
        raise SnowGlobeDrawForbiddenError("Не указан обязательный заголовок розыгрыша")


@router.post(
    "/draw",
    response_model=SnowGlobeDrawResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Встряхнуть шар и выдать случайный приз",
)
def draw_snow_globe_prize_endpoint(
    request: Request,
    db: DbSession,
    settings: AppSettings,
) -> SnowGlobeDrawResponse:
    """Случайно выбрать доступную единицу тиража и списать её остаток.

    Обязательный заголовок `X-Snow-Globe-Draw: 1`; если передан `Origin`, он
    должен точно входить в разрешённый список `CORS_ORIGINS`. Иначе — `403`
    `snow_globe_draw_forbidden` без изменений состояния.

    Успех — `201`: номер хода, снимок приза с `description`, время в UTC,
    фактические и запрошенные источник/fallback и новый `status`. Если
    активных призов нет — `409` `snow_globe_not_ready`; если у всех активных
    остаток нулевой — `409` `snow_globe_sold_out`. В обоих случаях остатки и
    журнал не меняются.
    """

    _verify_draw_request(request, settings)
    return snow_globe_service.draw_prize(db, settings)
