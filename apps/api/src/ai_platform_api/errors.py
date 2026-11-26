"""Domain exceptions and FastAPI exception handlers mapping to ApiResponse envelope."""

from typing import Any

from fastapi import FastAPI, HTTPException, Request, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from ai_platform_api.envelope import ErrorPayload


class AppException(Exception):
    """Base application exception with stable error code and HTTP status."""

    def __init__(
        self,
        code: str,
        message: str,
        status_code: int = status.HTTP_400_BAD_REQUEST,
        details: Any = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code
        self.details = details


class UnauthorizedException(AppException):
    def __init__(
        self,
        message: str = "Unauthorized",
        details: Any = None,
        code: str = "unauthorized",
    ) -> None:
        super().__init__(
            code=code,
            message=message,
            status_code=status.HTTP_401_UNAUTHORIZED,
            details=details,
        )


class ForbiddenException(AppException):
    def __init__(
        self,
        message: str = "Forbidden",
        details: Any = None,
        code: str = "forbidden",
    ) -> None:
        super().__init__(
            code=code,
            message=message,
            status_code=status.HTTP_403_FORBIDDEN,
            details=details,
        )


class ConflictException(AppException):
    def __init__(
        self,
        message: str = "Conflict",
        details: Any = None,
        code: str = "conflict",
    ) -> None:
        super().__init__(
            code=code,
            message=message,
            status_code=status.HTTP_409_CONFLICT,
            details=details,
        )


class NotFoundException(AppException):
    def __init__(
        self,
        message: str = "Resource not found",
        details: Any = None,
        code: str = "not_found",
    ) -> None:
        super().__init__(
            code=code,
            message=message,
            status_code=status.HTTP_404_NOT_FOUND,
            details=details,
        )


class PaymentRequiredException(AppException):
    def __init__(
        self,
        message: str = "Payment required / workspace inactive",
        details: Any = None,
    ) -> None:
        super().__init__(
            code="workspace_inactive",
            message=message,
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            details=details,
        )


def register_error_handlers(app: FastAPI) -> None:
    """Register custom exception handlers on the FastAPI application."""

    @app.exception_handler(AppException)
    async def app_exception_handler(
        _request: Request, exc: AppException
    ) -> JSONResponse:
        payload = ErrorPayload(
            code=exc.code,
            message=exc.message,
            details=exc.details,
        )
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "ok": False,
                "data": None,
                "error": payload.model_dump(),
                "meta": None,
            },
        )

    @app.exception_handler(HTTPException)
    async def http_exception_handler(
        _request: Request, exc: HTTPException
    ) -> JSONResponse:
        code = "http_error"
        message = str(exc.detail)
        details = None

        if isinstance(exc.detail, dict):
            code = str(exc.detail.get("code", "http_error"))
            message = str(exc.detail.get("message", message))
            details = exc.detail.get("details")
        elif exc.status_code == status.HTTP_401_UNAUTHORIZED:
            code = "unauthorized"
        elif exc.status_code == status.HTTP_403_FORBIDDEN:
            code = "forbidden"
        elif exc.status_code == status.HTTP_404_NOT_FOUND:
            code = "not_found"
        elif exc.status_code == status.HTTP_402_PAYMENT_REQUIRED:
            code = "workspace_inactive"

        payload = ErrorPayload(code=code, message=message, details=details)
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "ok": False,
                "data": None,
                "error": payload.model_dump(),
                "meta": None,
            },
        )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        _request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        payload = ErrorPayload(
            code="validation_error",
            message="Request validation failed",
            details=jsonable_encoder(exc.errors()),
        )
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            content={
                "ok": False,
                "data": None,
                "error": payload.model_dump(),
                "meta": None,
            },
        )
