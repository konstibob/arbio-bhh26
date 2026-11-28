import { Toaster } from "@my-better-t-app/ui/components/sonner";
import { HeadContent, Outlet, createRootRouteWithContext } from "@tanstack/react-router";
import { TanStackRouterDevtools } from "@tanstack/react-router-devtools";

import { AppShell } from "@/ui/app-shell";
import { ThemeProvider } from "@/components/theme-provider";
import { SensarbioProvider } from "@/domain/store";

import "../index.css";

export interface RouterAppContext {}

export const Route = createRootRouteWithContext<RouterAppContext>()({
  component: RootComponent,
  head: () => ({
    meta: [
      {
        title: "sensarbio by arbio",
      },
      {
        name: "description",
        content: "WLAN-Überwachung und Tickets für arbio-Apartments",
      },
    ],
    links: [
      {
        rel: "icon",
        href: "/logo-mark.svg",
        type: "image/svg+xml",
      },
    ],
  }),
});

function RootComponent() {
  return (
    <>
      <HeadContent />
      <ThemeProvider attribute="class" forcedTheme="light" disableTransitionOnChange>
        <SensarbioProvider>
          <AppShell>
            <Outlet />
          </AppShell>
        </SensarbioProvider>
        <Toaster richColors />
      </ThemeProvider>
      <TanStackRouterDevtools position="bottom-right" />
    </>
  );
}
