from typing import Literal

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

AppEnv = Literal["local", "staging", "production"]


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str = ""
    admin_token: str = ""
    internal_job_token: str = ""
    cors_origins: str = ""
    photon_url: str = ""
    ors_api_key: str = ""
    turnstile_secret: str = ""
    app_env: AppEnv = "local"
    jwt_secret: str = ""
    google_client_id: str = ""
    email_api_key: str = ""
    email_from: str = ""
    nodemailer_url: str = ""
    mailer_secret: str = ""
    admin_emails: str = ""

    @field_validator("app_env", mode="before")
    @classmethod
    def normalize_app_env(cls, value: object) -> str:
        """Default blank APP_ENV values to local."""
        if value is None:
            return "local"
        text = str(value).strip().lower()
        return text or "local"

    @property
    def cors_origin_list(self) -> list[str]:
        """Parse comma-separated CORS_ORIGINS into a clean list."""
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def admin_email_set(self) -> set[str]:
        """Parse comma-separated ADMIN_EMAILS into lowercase emails."""
        return {email.strip().lower() for email in self.admin_emails.split(",") if email.strip()}


def get_settings() -> Settings:
    """Return an application Settings instance."""
    return Settings()
