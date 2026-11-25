"""PostgREST response shapes for scalar workspace RPC results."""

import pytest

from ai_platform_api.services.workspace_mappers import extract_scalar_uuid

WORKSPACE_ID = "e91f7f20-578b-4fb7-a207-aa847e106115"


@pytest.mark.parametrize(
    ("result", "expected"),
    [
        (WORKSPACE_ID, WORKSPACE_ID),
        ([WORKSPACE_ID], WORKSPACE_ID),
        ([{"workspace_id": WORKSPACE_ID}], WORKSPACE_ID),
        ([{"workspace_id": None}], None),
        ([None], None),
    ],
)
def test_extract_scalar_workspace_id(result: object, expected: str | None) -> None:
    assert extract_scalar_uuid(result) == expected
