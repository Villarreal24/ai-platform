"""Unit and integration tests for errors and exception handlers in ai_platform_api.errors."""

import pytest
from fastapi import FastAPI, HTTPException, status
from httpx import ASGITransport, AsyncClient
from pydantic import BaseModel

from ai_platform_api.errors import (
    AppException,
    ForbiddenException,
    NotFoundException,
    PaymentRequiredException,
    UnauthorizedException,
    register_error_handlers,
)


class DummyPayload(BaseModel):
    name: str
    amount: float


def create_test_app() -> FastAPI:
    test_app = FastAPI()
    register_error_handlers(test_app)

    @test_app.post("/test-validation")
    async def endpoint_validation(data: DummyPayload):
        return {"ok": True, "data": data.model_dump()}

    @test_app.get("/test-app-exception")
    async def endpoint_app_exception():
        raise AppException(
            code="custom_business_error",
            message="Something went wrong",
            status_code=status.HTTP_400_BAD_REQUEST,
            details={"field": "test"},
        )

    @test_app.get("/test-unauthorized")
    async def endpoint_unauthorized():
        raise UnauthorizedException("Auth token missing", details="re-login required")

    @test_app.get("/test-forbidden")
    async def endpoint_forbidden():
        raise ForbiddenException("Insufficient permissions")

    @test_app.get("/test-not-found")
    async def endpoint_not_found():
        raise NotFoundException("User profile not found")

    @test_app.get("/test-payment-required")
    async def endpoint_payment_required():
        raise PaymentRequiredException("Subscription expired")

    @test_app.get("/test-http-dict")
    async def endpoint_http_dict():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "custom_http_code", "message": "Custom HTTP detail", "details": [1, 2]},
        )

    @test_app.get("/test-http-status/{code}")
    async def endpoint_http_status(code: int):
        raise HTTPException(status_code=code, detail="Standard error string")

    return test_app


@pytest.mark.asyncio
async def test_validation_exception_handler():
    app = create_test_app()
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res = await ac.post("/test-validation", json={"amount": "not-a-float"})

    assert res.status_code == status.HTTP_422_UNPROCESSABLE_ENTITY
    body = res.json()
    assert body["ok"] is False
    assert body["error"]["code"] == "validation_error"
    assert "Request validation failed" in body["error"]["message"]
    assert isinstance(body["error"]["details"], list)


@pytest.mark.asyncio
async def test_app_exception_handler():
    app = create_test_app()
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res = await ac.get("/test-app-exception")

    assert res.status_code == status.HTTP_400_BAD_REQUEST
    body = res.json()
    assert body["ok"] is False
    assert body["error"]["code"] == "custom_business_error"
    assert body["error"]["message"] == "Something went wrong"
    assert body["error"]["details"] == {"field": "test"}


@pytest.mark.asyncio
async def test_domain_subclasses():
    app = create_test_app()
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res_unauth = await ac.get("/test-unauthorized")
        assert res_unauth.status_code == status.HTTP_401_UNAUTHORIZED
        assert res_unauth.json()["error"]["code"] == "unauthorized"

        res_forbidden = await ac.get("/test-forbidden")
        assert res_forbidden.status_code == status.HTTP_403_FORBIDDEN
        assert res_forbidden.json()["error"]["code"] == "forbidden"

        res_nf = await ac.get("/test-not-found")
        assert res_nf.status_code == status.HTTP_404_NOT_FOUND
        assert res_nf.json()["error"]["code"] == "not_found"

        res_pay = await ac.get("/test-payment-required")
        assert res_pay.status_code == status.HTTP_402_PAYMENT_REQUIRED
        assert res_pay.json()["error"]["code"] == "workspace_inactive"


@pytest.mark.asyncio
async def test_http_exception_with_dict_detail():
    app = create_test_app()
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res = await ac.get("/test-http-dict")

    assert res.status_code == status.HTTP_400_BAD_REQUEST
    body = res.json()
    assert body["ok"] is False
    assert body["error"]["code"] == "custom_http_code"
    assert body["error"]["message"] == "Custom HTTP detail"
    assert body["error"]["details"] == [1, 2]


@pytest.mark.asyncio
async def test_http_exception_status_code_mappings():
    app = create_test_app()
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res_401 = await ac.get("/test-http-status/401")
        assert res_401.json()["error"]["code"] == "unauthorized"

        res_403 = await ac.get("/test-http-status/403")
        assert res_403.json()["error"]["code"] == "forbidden"

        res_404 = await ac.get("/test-http-status/404")
        assert res_404.json()["error"]["code"] == "not_found"

        res_402 = await ac.get("/test-http-status/402")
        assert res_402.json()["error"]["code"] == "workspace_inactive"

        res_500 = await ac.get("/test-http-status/500")
        assert res_500.json()["error"]["code"] == "http_error"
