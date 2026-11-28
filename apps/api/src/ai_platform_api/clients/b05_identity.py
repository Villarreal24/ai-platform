"""Provider account and resource identity for assisted connections."""

from dataclasses import dataclass

from ai_platform_api.security.b05_credentials import Provider


@dataclass(frozen=True)
class ProviderIdentity:
    external_account_id: str
    phone_number_id: str | None = None
    calendar_id: str | None = None

    def validate(self, provider: Provider) -> None:
        if provider == Provider.WHATSAPP_CLOUD and self.calendar_id is None:
            resource = self.phone_number_id
        elif provider == Provider.GOOGLE_CALENDAR and self.phone_number_id is None:
            resource = self.calendar_id
        else:
            raise ValueError("Invalid provider identity")
        for value in (self.external_account_id, resource):
            if not isinstance(value, str) or not value or value.strip() != value or not value.isprintable():
                raise ValueError("Invalid provider identity")
