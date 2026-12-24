"""Server-side Keycloak Admin REST API client."""

import time
from typing import List, Optional, Tuple

import httpx

from app.core.config import settings
from app.schemas.user import ALLOWED_REALM_ROLES


class KeycloakAdminError(Exception):
    """Raised when a Keycloak Admin API operation fails."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.status_code = status_code


def _split_full_name(full_name: str) -> Tuple[str, str]:
    parts = full_name.strip().split(maxsplit=1)
    first_name = parts[0] if parts else full_name
    last_name = parts[1] if len(parts) > 1 else ""
    return first_name, last_name


class KeycloakAdminClient:
    """Client for managing users and realm roles in Keycloak."""

    def __init__(self) -> None:
        self.base_url = settings.KEYCLOAK_SERVER_URL.rstrip("/")
        self.realm = settings.KEYCLOAK_REALM
        self._admin_token: Optional[str] = None
        self._admin_token_expires_at: float = 0.0

    def _get_admin_token(self) -> str:
        now = time.monotonic()
        if self._admin_token and now < self._admin_token_expires_at:
            return self._admin_token

        if not settings.KEYCLOAK_ADMIN or not settings.KEYCLOAK_ADMIN_PASSWORD:
            raise KeycloakAdminError(
                "Keycloak admin credentials are not configured.",
                status_code=500,
            )
        try:
            response = httpx.post(
                f"{self.base_url}/realms/master/protocol/openid-connect/token",
                data={
                    "client_id": "admin-cli",
                    "username": settings.KEYCLOAK_ADMIN,
                    "password": settings.KEYCLOAK_ADMIN_PASSWORD,
                    "grant_type": "password",
                },
                timeout=10.0,
            )
            response.raise_for_status()
            data = response.json()
            token = data["access_token"]
            expires_in = float(data.get("expires_in", 60))
            self._admin_token = token
            self._admin_token_expires_at = now + max(10.0, expires_in - 15.0)
            return token
        except httpx.HTTPError as exc:
            self._admin_token = None
            self._admin_token_expires_at = 0.0
            raise KeycloakAdminError(
                "Failed to authenticate with Keycloak Admin API.",
                status_code=502,
            ) from exc

    def _headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self._get_admin_token()}"}

    def create_user(
        self,
        *,
        full_name: str,
        email: str,
        password: str,
        is_active: bool = True,
    ) -> str:
        """Create a user in Keycloak and return its subject UUID."""
        first_name, last_name = _split_full_name(full_name)
        payload = {
            "username": email,
            "email": email,
            "firstName": first_name,
            "lastName": last_name,
            "enabled": is_active,
            "emailVerified": True,
            "credentials": [
                {
                    "type": "password",
                    "value": password,
                    "temporary": False,
                }
            ],
        }
        try:
            response = httpx.post(
                f"{self.base_url}/admin/realms/{self.realm}/users",
                json=payload,
                headers=self._headers(),
                timeout=10.0,
            )
        except httpx.HTTPError as exc:
            raise KeycloakAdminError(
                "Unable to reach Keycloak while creating user.",
                status_code=502,
            ) from exc

        if response.status_code == 409:
            raise KeycloakAdminError(
                "A user with this email already exists in Keycloak.",
                status_code=409,
            )
        if response.status_code not in (201, 204):
            raise KeycloakAdminError(
                f"Keycloak user creation failed with status {response.status_code}.",
                status_code=502,
            )

        location = response.headers.get("Location", "")
        user_id = location.rstrip("/").split("/")[-1]
        if not user_id:
            raise KeycloakAdminError(
                "Keycloak did not return a user ID.",
                status_code=502,
            )
        return user_id

    def delete_user(self, keycloak_user_id: str) -> None:
        """Delete a user in Keycloak (used for compensating rollback)."""
        try:
            httpx.delete(
                f"{self.base_url}/admin/realms/{self.realm}/users/{keycloak_user_id}",
                headers=self._headers(),
                timeout=10.0,
            )
        except httpx.HTTPError:
            pass

    def update_user_profile(
        self,
        keycloak_user_id: str,
        *,
        full_name: Optional[str] = None,
        email: Optional[str] = None,
    ) -> None:
        """Update user profile attributes in Keycloak."""
        headers = self._headers()
        try:
            get_resp = httpx.get(
                f"{self.base_url}/admin/realms/{self.realm}/users/{keycloak_user_id}",
                headers=headers,
                timeout=10.0,
            )
            if get_resp.status_code == 404:
                raise KeycloakAdminError("User not found in Keycloak.", status_code=404)
            get_resp.raise_for_status()
            user_rep = get_resp.json()

            if full_name is not None:
                first_name, last_name = _split_full_name(full_name)
                user_rep["firstName"] = first_name
                user_rep["lastName"] = last_name
            if email is not None:
                user_rep["email"] = email

            put_resp = httpx.put(
                f"{self.base_url}/admin/realms/{self.realm}/users/{keycloak_user_id}",
                json=user_rep,
                headers=headers,
                timeout=10.0,
            )
            if put_resp.status_code == 409:
                raise KeycloakAdminError(
                    "Email is already in use in Keycloak.",
                    status_code=409,
                )
            put_resp.raise_for_status()
        except KeycloakAdminError:
            raise
        except httpx.HTTPError as exc:
            raise KeycloakAdminError(
                "Failed to update user profile in Keycloak.",
                status_code=502,
            ) from exc

    def set_user_enabled(self, keycloak_user_id: str, enabled: bool) -> None:
        """Enable or disable a user account in Keycloak."""
        try:
            response = httpx.put(
                f"{self.base_url}/admin/realms/{self.realm}/users/{keycloak_user_id}",
                json={"enabled": enabled},
                headers=self._headers(),
                timeout=10.0,
            )
            if response.status_code == 404:
                raise KeycloakAdminError("User not found in Keycloak.", status_code=404)
            response.raise_for_status()
        except KeycloakAdminError:
            raise
        except httpx.HTTPError as exc:
            raise KeycloakAdminError(
                "Failed to update user status in Keycloak.",
                status_code=502,
            ) from exc

    def get_role_member_ids(self, role_name: str) -> Optional[set[str]]:
        """Return Keycloak user IDs assigned to a realm role, or None on lookup failure."""
        if role_name not in ALLOWED_REALM_ROLES:
            return set()
        try:
            response = httpx.get(
                f"{self.base_url}/admin/realms/{self.realm}/roles/{role_name}/users",
                params={"max": 1000},
                headers=self._headers(),
                timeout=10.0,
            )
            if response.status_code == 404:
                return set()
            response.raise_for_status()
            return {str(u["id"]) for u in response.json() if u.get("id")}
        except (httpx.HTTPError, KeycloakAdminError):
            return None

    def get_user_realm_roles(self, keycloak_user_id: str) -> List[str]:
        """Return APPZEON realm roles assigned to a Keycloak user."""
        try:
            response = httpx.get(
                f"{self.base_url}/admin/realms/{self.realm}/users/{keycloak_user_id}/role-mappings/realm",
                headers=self._headers(),
                timeout=10.0,
            )
            if response.status_code == 404:
                return []
            response.raise_for_status()
            return [
                r["name"]
                for r in response.json()
                if r.get("name") in ALLOWED_REALM_ROLES
            ]
        except httpx.HTTPError:
            return []

    def set_user_realm_role(self, keycloak_user_id: str, role_name: str) -> List[str]:
        """Replace APPZEON realm roles for a user with the specified role."""
        if role_name not in ALLOWED_REALM_ROLES:
            raise KeycloakAdminError(f"Invalid realm role: {role_name}", status_code=400)

        headers = self._headers()
        try:
            # Fetch target role representation
            role_resp = httpx.get(
                f"{self.base_url}/admin/realms/{self.realm}/roles/{role_name}",
                headers=headers,
                timeout=10.0,
            )
            if role_resp.status_code == 404:
                raise KeycloakAdminError(
                    f"Realm role {role_name} does not exist in Keycloak.",
                    status_code=400,
                )
            role_resp.raise_for_status()
            target_role = role_resp.json()

            # Remove existing APPZEON realm roles
            current_resp = httpx.get(
                f"{self.base_url}/admin/realms/{self.realm}/users/{keycloak_user_id}/role-mappings/realm",
                headers=headers,
                timeout=10.0,
            )
            current_resp.raise_for_status()
            existing_appzeon_roles = [
                r for r in current_resp.json() if r.get("name") in ALLOWED_REALM_ROLES
            ]
            if existing_appzeon_roles:
                del_resp = httpx.request(
                    "DELETE",
                    f"{self.base_url}/admin/realms/{self.realm}/users/{keycloak_user_id}/role-mappings/realm",
                    json=existing_appzeon_roles,
                    headers=headers,
                    timeout=10.0,
                )
                del_resp.raise_for_status()

            # Assign the new role
            add_resp = httpx.post(
                f"{self.base_url}/admin/realms/{self.realm}/users/{keycloak_user_id}/role-mappings/realm",
                json=[target_role],
                headers=headers,
                timeout=10.0,
            )
            add_resp.raise_for_status()
            return [role_name]
        except KeycloakAdminError:
            raise
        except httpx.HTTPError as exc:
            raise KeycloakAdminError(
                "Failed to assign realm role in Keycloak.",
                status_code=502,
            ) from exc


keycloak_admin = KeycloakAdminClient()
