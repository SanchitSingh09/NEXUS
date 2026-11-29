import hmac

from fastapi import Header

from app.config import get_settings
from app.core.errors import AIServiceError


async def verify_service_token(
    x_service_token: str | None = Header(default=None, alias="X-Service-Token"),
    x_service_secret: str | None = Header(default=None, alias="X-Service-Secret"),
) -> None:
    settings = get_settings()
    token = x_service_token or x_service_secret
    if not token or not hmac.compare_digest(
        token.encode("utf-8"),
        settings.SERVICE_SHARED_SECRET.encode("utf-8"),
    ):
        raise AIServiceError(
            code="UNAUTHORIZED_SERVICE",
            message="Invalid or missing service authentication token",
            status_code=401,
        )
