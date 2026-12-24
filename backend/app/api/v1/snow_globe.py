from fastapi import APIRouter, Request, Response, status

from ...core.exceptions import SnowGlobeDrawForbiddenError
from ...schemas.snow_globe import (
    SnowGlobeRevealResult,
    SnowGlobeStateRead,
    SnowGlobeTurnRead,
)
from ...services import snow_globe_service
from ..deps import AppSettings, DbSession, SnowGlobeRuntimeDep

router = APIRouter(prefix="/snow-globe", tags=["snow-globe"])

DRAW_HEADER = "X-Snow-Globe-Draw"


@router.get(
    "",
    response_model=SnowGlobeStateRead,
    summary="Состояние лотереи «Снежный шар»",
)
def get_snow_globe_endpoint(
    response: Response,
    db: DbSession,
    settings: AppSettings,
    runtime: SnowGlobeRuntimeDep,
) -> SnowGlobeStateRead:
    """Вернуть каталог, этап, ожидающий номер, историю и остатки.

    `requested_source` — что задаёт серверная настройка `SNOW_GLOBE_USE_MOCK`:
    точное значение `1` — `mock`, иначе `prod`. `source` — фактически
    выбранный источник. При запрошенном `prod` и отсутствии активных продовых
    строк используется `mock` с `fallback_to_mock: true`. Активные строки с
    нулевым остатком считаются `sold_out` и fallback не включают.

    `stage` равен 1, когда следующее встряхивание выдаст номер, и 2, когда
    `pending_turn` уже содержит номер и ждёт приз. `numbers` описывает
    номерной пул текущего источника. `history` — завершённые ходы этого
    запуска, новые первыми. `prizes` содержит все активные призы фактического
    источника в порядке `sort_order`, затем `id`, включая исчерпанные.
    `status` — `open`, `sold_out` или `not_ready`; он относится к призам.
    `GET` ничего не меняет. Ответ не кэшируется браузером.
    """

    response.headers["Cache-Control"] = "no-store"
    return snow_globe_service.get_state(db, settings, runtime)


def _verify_draw_request(request: Request, settings: AppSettings) -> None:
    """Проверить Origin по явному CORS-списку и обязательный заголовок.

    Проверки выполняются до любых изменений остатков, номеров и истории.
    Заголовок `Origin` может отсутствовать у небраузерного локального вызова;
    если он присутствует, он обязан точно входить в `CORS_ORIGINS` (звёздочка
    не считается совпадением).
    """

    origin = request.headers.get("origin")
    if origin is not None:
        allowed = {item for item in settings.cors_origin_list if item != "*"}
        if origin not in allowed:
            raise SnowGlobeDrawForbiddenError("Недопустимый Origin для розыгрыша")
    if request.headers.get(DRAW_HEADER) != "1":
        raise SnowGlobeDrawForbiddenError("Не указан обязательный заголовок розыгрыша")


@router.post(
    "/turns",
    response_model=SnowGlobeTurnRead,
    status_code=status.HTTP_201_CREATED,
    summary="Первый этап: встряхнуть шар и получить номер",
)
def start_snow_globe_turn_endpoint(
    request: Request,
    response: Response,
    db: DbSession,
    settings: AppSettings,
    runtime: SnowGlobeRuntimeDep,
) -> SnowGlobeTurnRead:
    """Выдать уникальный номер из `1..N`, не выбирая и не тратя приз.

    Обязательный заголовок `X-Snow-Globe-Draw: 1`; если передан `Origin`, он
    должен точно входить в разрешённый список `CORS_ORIGINS`. Иначе — `403`
    `snow_globe_draw_forbidden` без изменений.

    Новый ход — `201`; если у источника уже есть ожидающий ход, повтор
    возвращает `200` с тем же номером без второго резервирования. Нет
    активных призов — `409 snow_globe_not_ready`; нулевые остатки —
    `409 snow_globe_sold_out`; исчерпаны все N номеров —
    `409 snow_globe_numbers_exhausted`. При ошибке номер не выдаётся.
    """

    _verify_draw_request(request, settings)
    result, created = snow_globe_service.start_turn(db, settings, runtime)
    response.status_code = status.HTTP_201_CREATED if created else status.HTTP_200_OK
    return result


@router.post(
    "/turns/{turn_id}/reveal",
    response_model=SnowGlobeRevealResult,
    status_code=status.HTTP_201_CREATED,
    summary="Второй этап: встряхнуть шар и получить приз",
)
def reveal_snow_globe_prize_endpoint(
    turn_id: str,
    request: Request,
    response: Response,
    db: DbSession,
    settings: AppSettings,
    runtime: SnowGlobeRuntimeDep,
) -> SnowGlobeRevealResult:
    """Выбрать приз для уже выданного номера и завершить ход.

    Обязательный заголовок `X-Snow-Globe-Draw: 1` и проверка `Origin` — как
    у первого этапа. Приз выбирается из тиража источника, закреплённого за
    ходом, только здесь. Успех — `201`: номер, снимок приза, время и
    источник. Повтор уже завершённого хода — `200` с тем же результатом без
    повторного списания и записи в историю.

    Неизвестный или оставшийся от прошлого запуска `turn_id` —
    `409 snow_globe_turn_not_current`; ожидающий ход при этом не меняется.
    Если приз выбрать нельзя — `409 snow_globe_not_ready` /
    `409 snow_globe_sold_out`, а номер остаётся занятым до перезапуска.
    """

    _verify_draw_request(request, settings)
    result, created = snow_globe_service.reveal_prize(db, runtime, turn_id)
    response.status_code = status.HTTP_201_CREATED if created else status.HTTP_200_OK
    return result
