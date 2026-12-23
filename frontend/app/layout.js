import "../styles/globals.css";

export const metadata = {
  title: "APPZEON Project Management Platform",
  description: "Project and Team Management Platform",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
