import type { Metadata } from "next";
import { Instrument_Sans } from "next/font/google";
import Link from "next/link";
import { ClientSwitcher } from "@/components/ClientSwitcher";
import { hasLiveCredentials, liveModel } from "@/lib/providers/openai";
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

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const live = hasLiveCredentials();
  return (
    <html lang="en" className={instrumentSans.variable}>
      <body>
        <header className="site-header">
          <div className="wrap site-header__inner">
            <Link href="/" className="wordmark" aria-label="AI Visibility Tracker home">
              <img src="/brand/logo-on-light.svg" alt="EfficiaLabs" width={459} height={72} />
              <span className="wordmark__product">AI Visibility Tracker</span>
            </Link>
            <nav className="site-nav" aria-label="Main">
              <Link href="/" className="site-nav__link">
                Portfolio
              </Link>
              <ClientSwitcher />
              <span className={`pill ${live ? "pill--live" : "pill--sample"}`} title={live ? `Live provider: OpenAI (${liveModel()})` : "No OPENAI_API_KEY set: sample data only"}>
                {live ? "Live ready" : "Sample mode"}
              </span>
            </nav>
          </div>
        </header>
        <main>
          <div className="wrap">{children}</div>
        </main>
        <footer className="site-footer">
          <div className="wrap row row--between">
            <span>AI Visibility Tracker: an open-source starter from EfficiaLabs.</span>
            <span>Demo brands are fictional. Metrics describe sampled answers only.</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
