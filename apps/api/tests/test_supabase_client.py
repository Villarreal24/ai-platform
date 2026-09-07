"""Unit tests for Supabase client factories in ai_platform_api.clients.supabase."""

from unittest.mock import MagicMock, patch

from ai_platform_api.clients.supabase import get_admin_client, get_user_client
from ai_platform_api.config import settings


def test_get_admin_client():
    mock_client = MagicMock()
    with patch("ai_platform_api.clients.supabase.create_client", return_value=mock_client) as mock_create:
        get_admin_client.cache_clear()
        client = get_admin_client()

        assert client == mock_client
        mock_create.assert_called_once_with(
            settings.supabase_url, settings.supabase_service_role_key
        )


def test_get_user_client():
    mock_client = MagicMock()
    mock_client.postgrest = MagicMock()

    with patch("ai_platform_api.clients.supabase.create_client", return_value=mock_client) as mock_create:
        token = "test-bearer-token-xyz"
        client = get_user_client(token)

        assert client == mock_client
        mock_create.assert_called_once_with(
            settings.supabase_url, settings.supabase_publishable_key
        )
        mock_client.postgrest.auth.assert_called_once_with(token)
