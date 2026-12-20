"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

export function AppFooter() {
  const tApp = useTranslations("app");
  const tNav = useTranslations("nav");
  const tAuth = useTranslations("auth");
  const tAbout = useTranslations("aboutPage");
  const tHome = useTranslations("home");

  return (
    <footer className="mt-auto">
      {/* Bottom Dark Navy Ready CTA Strip */}
      <section className="bg-[#061838] px-4 py-12 text-center text-white sm:px-6 lg:px-10 xl:px-14">
        <div className="mx-auto max-w-2xl space-y-4">
          <h2 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            {tHome("readyTitle")}
          </h2>
          <p className="text-sm leading-relaxed text-blue-100/85 sm:text-base">
            {tHome("readySubtitle")}
          </p>
          <div className="pt-2">
            <Link
              href="/#route-planner"
              className="tap-target inline-flex items-center gap-2 rounded-full bg-[#facc15] px-7 py-3 text-sm font-extrabold text-slate-950 shadow-md transition hover:-translate-y-0.5 hover:bg-[#eab308]"
            >
              <span>{tHome("readyCta")}</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Clean White Multi-Column Footer */}
      <div className="border-t border-slate-200 bg-white">
        <div className="mx-auto grid w-full gap-8 px-4 py-10 sm:grid-cols-2 sm:px-6 lg:grid-cols-12 lg:px-10 xl:px-14">
          <div className="space-y-3 lg:col-span-5">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#0d3b8c] to-[#1a65eb] text-base font-extrabold text-white shadow-sm">
                G
              </span>
              <span className="text-lg font-extrabold tracking-tight text-[#0b234d]">
                {tApp("name")}
              </span>
            </Link>
            <p className="max-w-sm text-xs leading-relaxed text-ink-muted">{tApp("tagline")}</p>
          </div>

          <div className="space-y-2.5 lg:col-span-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-ink">
              {tNav("search")}
            </h3>
            <ul className="space-y-2 text-xs font-medium text-ink-muted">
              <li>
                <Link href="/" className="transition hover:text-[#1a65eb]">
                  {tNav("search")}
                </Link>
              </li>
              <li>
                <Link href="/hubs" className="transition hover:text-[#1a65eb]">
                  {tNav("hubs")}
                </Link>
              </li>
              <li>
                <Link href="/trips" className="transition hover:text-[#1a65eb]">
                  {tNav("trips")}
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5 lg:col-span-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-ink">
              {tNav("about")}
            </h3>
            <ul className="space-y-2 text-xs font-medium text-ink-muted">
              <li>
                <Link href="/contribute" className="transition hover:text-[#1a65eb]">
                  {tNav("contribute")}
                </Link>
              </li>
              <li>
                <Link href="/about" className="transition hover:text-[#1a65eb]">
                  {tNav("about")}
                </Link>
              </li>
              <li>
                <Link href="/help" className="transition hover:text-[#1a65eb]">
                  {tAbout("helpLink")}
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5 lg:col-span-3">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-ink">
              {tAuth("termsTitle")}
            </h3>
            <ul className="space-y-2 text-xs font-medium text-ink-muted">
              <li>
                <Link href="/privacy" className="transition hover:text-[#1a65eb]">
                  {tAuth("privacyLink")}
                </Link>
              </li>
              <li>
                <Link href="/terms" className="transition hover:text-[#1a65eb]">
                  {tAuth("termsLink")}
                </Link>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </footer>
  );
}
