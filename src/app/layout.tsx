import type { Metadata } from "next";
import { Instrument_Sans } from "next/font/google";
import Link from "next/link";
import { ClientSwitcher } from "@/components/ClientSwitcher";
import { MenuDismiss } from "@/components/MenuDismiss";
import { UserMenu } from "@/components/UserMenu";
import { currentUser } from "@/lib/auth/session";
import { liveReady } from "@/lib/providers/openrouter";
import { listModels } from "@/lib/settings";
import "@/styles/tokens.css";
import "@/styles/base.css";
import "@/styles/app.css";

const instrumentSans = Instrument_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
  variable: "--font-body",
  display: "swap",
});

export const metadata: Metadata = {
  title: "AI Visibility Tracker · EfficiaLabs",
  description: "Research how AI answers recommend your clients and turn the gaps into work.",
};

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  const live = user ? liveReady() : null;
  const models = user ? listModels({ enabledOnly: true }) : [];
  return (
    <html lang="en" className={instrumentSans.variable}>
      {/* Browser extensions (e.g. ColorZilla) add attributes to <body>; ignore those mismatches. */}
      <body suppressHydrationWarning>
        <MenuDismiss />
        <header className="site-header">
          <div className="wrap site-header__inner">
            <Link href="/" className="wordmark" aria-label="AI Visibility Tracker home">
              <img src="/brand/logo-on-light.svg" alt="EfficiaLabs" width={459} height={72} />
              <span className="wordmark__product">AI Visibility Tracker</span>
            </Link>
            {user && live && (
              <nav className="site-nav" aria-label="Main">
                <Link href="/" className="site-nav__link">
                  Portfolio
                </Link>
                <ClientSwitcher />
                {user.role === "admin" && (
                  <Link href="/settings" className="site-nav__link">
                    Settings
                  </Link>
                )}
                <span
                  className={`pill ${live.ready ? "pill--live" : "pill--sample"}`}
                  title={live.ready ? `Live via OpenRouter: ${models.map((m) => m.slug).join(", ")}` : (live.reason ?? "Sample data only")}
                >
                  {live.ready ? `Live ready · ${models.length} model${models.length === 1 ? "" : "s"}` : "Sample mode"}
                </span>
                {user.role === "viewer" && <span className="pill pill--waiting">View only</span>}
                <UserMenu user={user} />
              </nav>
            )}
          </div>
        </header>
        <main>
          <div className="wrap">{children}</div>
        </main>
        <footer className="site-footer">
          <div className="wrap row row--between">
            <span>
              AI Visibility Tracker: an open-source starter from{" "}
              <a href="https://efficialabs.com/g/ai-visibility-tracker" target="_blank" rel="noopener">
                EfficiaLabs
              </a>
              .
            </span>
            <span>Demo brands are fictional. Metrics describe sampled answers only.</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
