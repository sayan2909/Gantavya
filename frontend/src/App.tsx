import { BrowserRouter, Route, Routes } from "react-router-dom";
import { AppFooter } from "@/components/AppFooter";
import { AppHeader } from "@/components/AppHeader";
import { InstallPrompt } from "@/components/InstallPrompt";
import { LaunchIntro } from "@/components/LaunchIntro";
import { OfflineBanner } from "@/components/OfflineBanner";
import { Providers } from "@/components/Providers";
import { I18nProvider } from "@/i18n/I18nProvider";
import { AboutPage } from "@/pages/AboutPage";
import { AdminPage } from "@/pages/AdminPage";
import { ContributePage } from "@/pages/ContributePage";
import { HelpPage } from "@/pages/HelpPage";
import { HomePage } from "@/pages/HomePage";
import { HubsPage } from "@/pages/HubsPage";
import { JourneyPage } from "@/pages/JourneyPage";
import { LoginPage } from "@/pages/LoginPage";
import { MePage } from "@/pages/MePage";
import { OfflinePage } from "@/pages/OfflinePage";
import { PrivacyPage } from "@/pages/PrivacyPage";
import { ResultsPage } from "@/pages/ResultsPage";
import { RouteSlugPage } from "@/pages/RouteSlugPage";
import { SavedTripsPage } from "@/pages/SavedTripsPage";
import { SearchPage } from "@/pages/SearchPage";
import { SharedJourneyPage } from "@/pages/SharedJourneyPage";
import { StopDetailPage } from "@/pages/StopDetailPage";
import { TermsPage } from "@/pages/TermsPage";

export function App() {
  return (
    <BrowserRouter>
      <I18nProvider>
        <Providers>
          <LaunchIntro />
          <OfflineBanner />
          <AppHeader />
          <InstallPrompt />
          <div className="flex-1">
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/search" element={<SearchPage />} />
              <Route path="/results" element={<ResultsPage />} />
              <Route path="/journey" element={<JourneyPage />} />
              <Route path="/hubs" element={<HubsPage />} />
              <Route path="/stop/:id" element={<StopDetailPage />} />
              <Route path="/route/:slug" element={<RouteSlugPage />} />
              <Route path="/s/:code" element={<SharedJourneyPage />} />
              <Route path="/contribute" element={<ContributePage />} />
              <Route path="/trips" element={<SavedTripsPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/me" element={<MePage />} />
              <Route path="/admin" element={<AdminPage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/help" element={<HelpPage />} />
              <Route path="/privacy" element={<PrivacyPage />} />
              <Route path="/terms" element={<TermsPage />} />
              <Route path="/offline" element={<OfflinePage />} />
              <Route path="*" element={<HomePage />} />
            </Routes>
          </div>
          <AppFooter />
        </Providers>
      </I18nProvider>
    </BrowserRouter>
  );
}
