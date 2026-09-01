"""Supabase client factory — two client strategies for the three-tier security model.

- admin_client: service role key, bypasses RLS.
  Used by: Tier 2 (system/webhooks), Tier 3 (admin), and provisioning in Tier 1.

- user_client(jwt): anon key + postgrest.auth(jwt), RLS enforced in PostgreSQL.
  Used by: Tier 1 (tenant endpoints) ONLY.
"""

from functools import lru_cache

from supabase import Client, create_client

from ai_platform_api.config import settings


@lru_cache(maxsize=1)
def get_admin_client() -> Client:
    """Service role client — bypasses RLS.

    Used by Tier 2 (webhooks), Tier 3 (admin), and workspace provisioning.
    NEVER expose this to Tier 1 tenant endpoint handlers.
    """
    return create_client(settings.supabase_url, settings.supabase_service_role_key)


def get_user_client(access_token: str) -> Client:
    """Per-request client scoped to user JWT — RLS enforced in PostgreSQL.

    Creates a client with the publishable (anon) key, then sets the user's
    access token via postgrest.auth(). PostgREST sends this JWT in the
    Authorization header, and PostgreSQL RLS evaluates auth.uid() from it.

    This is the ONLY client type that Tier 1 endpoint handlers receive.
    Even if handler code forgets .eq("workspace_id", ...), the database
    still blocks cross-tenant access via RLS policies.
    """
    client = create_client(settings.supabase_url, settings.supabase_publishable_key)
    client.postgrest.auth(access_token)
    return client
