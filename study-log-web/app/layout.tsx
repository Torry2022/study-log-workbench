import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { logReloadInitializer } from "@/lib/log-reload-restore";
import "../public/ui/theme.css";
import "../public/ui/controls.css";
import "./fonts.css";
import "./globals.css";
import "./diagnostics.css";
import { DiagnosticsLifecycle } from "@/components/DiagnosticsPanel";
import "./log-reload.css";
import "../public/scrollbars/overlay-scrollbars.css";
import "./login.css";
import "katex/dist/katex.min.css";

const themeInitializer = `
(() => {
  try {
    const preference = window.localStorage.getItem("study-log-theme");
    const systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const theme = preference === "dark" || (preference !== "light" && systemDark) ? "dark" : "light";
    document.documentElement.dataset.theme = theme;
  } catch {
    document.documentElement.dataset.theme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
})();
`;

export const metadata: Metadata = {
  title: "学习日志工作台",
  description: "自部署 Markdown 学习日志工作台",
  icons: {
    icon: [
      { url: "/study-log/icon.svg", type: "image/svg+xml", media: "(prefers-color-scheme: light)" },
      { url: "/study-log/icon-dark.svg", type: "image/svg+xml", media: "(prefers-color-scheme: dark)" }
    ]
  }
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitializer }} />
        <script dangerouslySetInnerHTML={{ __html: logReloadInitializer }} />
      </head>
      <body><DiagnosticsLifecycle />{children}<Script src="/study-log/scrollbars/overlay-scrollbars.js" strategy="afterInteractive" /></body>
    </html>
  );
}
