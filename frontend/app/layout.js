import "../styles/globals.css";
import { AuthProvider } from "../features/auth/AuthProvider";

export const metadata = {
  title: "APPZEON Project Management Platform",
  description: "Project and Team Management Platform",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
