from typing import List, Optional

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    APP_NAME: str = "APPZEON Project Management Platform"
    APP_VERSION: str = "0.1.0"
    ENVIRONMENT: str = "development"
    DEBUG: bool = False

    CORS_ORIGINS: str = "http://localhost:3000"

    DATABASE_URL: Optional[str] = None

    KEYCLOAK_SERVER_URL: str = "http://localhost:8080"
    KEYCLOAK_REALM: str = "appzeon"
    KEYCLOAK_CLIENT_ID: str = "appzeon-frontend"
    KEYCLOAK_AUDIENCE: str = "appzeon-backend"
    KEYCLOAK_ADMIN: Optional[str] = None
    KEYCLOAK_ADMIN_PASSWORD: Optional[str] = None

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )

    @property
    def cors_origins_list(self) -> List[str]:
        """Return parsed list of allowed CORS origins."""
        return [
            origin.strip()
            for origin in self.CORS_ORIGINS.split(",")
            if origin.strip()
        ]

    @property
    def keycloak_issuer(self) -> str:
        """Return the expected Keycloak OIDC issuer URL."""
        return f"{self.KEYCLOAK_SERVER_URL.rstrip('/')}/realms/{self.KEYCLOAK_REALM}"

    @property
    def keycloak_jwks_url(self) -> str:
        """Return the Keycloak JWKS endpoint URL."""
        return f"{self.keycloak_issuer}/protocol/openid-connect/certs"


settings = Settings()
