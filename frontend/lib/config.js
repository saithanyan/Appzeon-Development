export const config = {
  appName: "APPZEON Project Management Platform",
  apiBaseUrl: process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000",
  keycloakUrl: process.env.NEXT_PUBLIC_KEYCLOAK_URL || "http://localhost:8080",
  keycloakRealm: process.env.NEXT_PUBLIC_KEYCLOAK_REALM || "appzeon",
  keycloakClientId:
    process.env.NEXT_PUBLIC_KEYCLOAK_CLIENT_ID || "appzeon-frontend",
};
