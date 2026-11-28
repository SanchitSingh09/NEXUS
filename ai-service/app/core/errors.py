from typing import Any

from fastapi import HTTPException, Request
from fastapi.responses import JSONResponse


class AIServiceError(HTTPException):
    def __init__(
        self,
        code: str,
        message: str,
        status_code: int = 400,
        details: Any = None,
    ) -> None:
        super().__init__(status_code=status_code, detail=message)
        self.code = code
        self.message = message
        self.details = details


async def ai_error_handler(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, AIServiceError)
    request_id = getattr(request.state, "request_id", None)
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "error": {
                "code": exc.code,
                "message": exc.message,
                "details": exc.details,
                "requestId": request_id,
            }
        },
        headers={"X-Request-ID": request_id} if request_id else {},
    )


async def unhandled_error_handler(request: Request, exc: Exception) -> JSONResponse:
    request_id = getattr(request.state, "request_id", None)
    return JSONResponse(
        status_code=500,
        content={
            "error": {
                "code": "INTERNAL_ERROR",
                "message": "An unexpected error occurred in the AI service",
                "details": None,
                "requestId": request_id,
            }
        },
        headers={"X-Request-ID": request_id} if request_id else {},
    )
