import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { QueryProvider } from "@/components/providers/query-provider";
import { AuthProvider } from "@/components/providers/auth-provider";
import { DemoProvider } from "@/components/providers/demo-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppIconLink } from "@/components/layout/app-icon-link";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Finance Dashboard",
  description: "Personal finance tracking and analytics",
  // Name under the icon and status bar when added to an iPhone home screen
  appleWebApp: { title: "Finance", statusBarStyle: "black" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">
        <AppIconLink />
        <ThemeProvider>
          <QueryProvider>
            <AuthProvider>
              <DemoProvider>
                <TooltipProvider>{children}</TooltipProvider>
              </DemoProvider>
            </AuthProvider>
          </QueryProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
