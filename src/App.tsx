import { useEffect, useRef, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { Onboarding, initialGuideStep, loadDurableOnboarding, persistOnboardingSeen, onboardingSeen } from "./features/setup/Onboarding";
import { AppShell } from "./components/layout/AppShell";
import { DiscoverPage } from "./features/discover/DiscoverPage";
import { HealthPage, type HealthTab } from "./features/health/HealthPage";
import { LibraryPage } from "./features/library/LibraryPage";
import { ModDetailPage } from "./features/library/ModDetailPage";
import { findLibraryItem } from "./features/library/library.gateway";
import type { LibraryItem } from "./features/library/library.fixture";
import type { LibraryRegistryState } from "./features/library/LibraryStateNotice";
import { OverviewPage } from "./features/overview/OverviewPage";
import { SettingsPage } from "./features/settings/SettingsPage";

type Surface =
  | "Overview"
  | "Library"
  | "Detail"
  | "Health"
  | "Discover"
  | "Settings";

function initialSurface(): Surface {
  const value = new URLSearchParams(window.location.search).get("surface");
  if (value === "library") return "Library";
  if (value === "detail") return "Detail";
  if (value === "health" || value === "diagnostics") return "Health";
  if (value === "discover") return "Discover";
  if (value === "settings") return "Settings";
  return "Overview";
}

function initialHealthTab(): HealthTab {
  const params = new URLSearchParams(window.location.search);
  if (params.get("surface") === "diagnostics") return "diagnostics";

  const value = params.get("tab");
  if (
    value === "updates" ||
    value === "conflicts" ||
    value === "diagnostics" ||
    value === "recovery" || value === "summary"
  ) {
    return value;
  }
  return "all";
}

function initialRegistryState(): LibraryRegistryState {
  const value = new URLSearchParams(window.location.search).get("state");
  if (value === "offline" || value === "partial" || value === "failure") {
    return value;
  }
  return "ready";
}

function App() {
  const params = new URLSearchParams(window.location.search);
  const [surface, setSurface] = useState<Surface>(initialSurface);
  const [selectedItem, setSelectedItem] = useState<LibraryItem | null>(
    params.get("visual") === "detail"
      ? findLibraryItem(params.get("mod") ?? "mccc")
      : null
  );
  const registryState = initialRegistryState();
  const [healthTab, setHealthTab] = useState(initialHealthTab);
  const [overviewRevision, setOverviewRevision] = useState(0);
  const [guideStep, setGuideStep] = useState<1 | 2>(1);
  const [guide, setGuide] = useState(() => params.get("visual") === "onboarding");
  const guideInteracted = useRef(false);
  useEffect(() => {
    if (!isTauri() || new URLSearchParams(window.location.search).has("visual")) return;
    let active = true;
    void loadDurableOnboarding().then(state => {
      if (!active || guideInteracted.current) return;
      const legacySeen = onboardingSeen();
      const step = initialGuideStep(state, legacySeen);
      if (step !== null) { setGuideStep(step); setGuide(true); }
      else if (!state.seen && (legacySeen || state.configured)) void persistOnboardingSeen().catch(error => console.error("Could not migrate guide state", error));
    }).catch(() => {
      if (active && !guideInteracted.current && !onboardingSeen()) setGuide(true);
    });
    return () => { active = false; };
  }, []);
  const openGuide = (step: 1 | 2 = 1) => { guideInteracted.current = true; setGuideStep(step); setGuide(true); };
  const closeGuide = async () => {
    guideInteracted.current = true;
    try { await persistOnboardingSeen(); }
    catch (error) { console.error("Could not save guide state", error); }
    setGuide(false); setOverviewRevision(n => n + 1);
  };
  const openHealth = (tab: HealthTab = "all") => { setHealthTab(tab); setSurface("Health"); };
  const finishGuide = async (destination: "Overview" | "Health" | "Updates") => {
    await closeGuide();
    if (destination === "Overview") setSurface("Overview");
    else openHealth(destination === "Updates" ? "updates" : "all");
  };

  const navigate = (label: string) => {
    if (
      label === "Overview" ||
      label === "Library" ||
      label === "Health" ||
      label === "Discover" ||
      label === "Settings"
    ) {
      setSurface(label);
    }
  };

  const openItem = (item: LibraryItem) => {
    setSelectedItem(item);
    setSurface("Detail");
  };

  const activeItem = surface === "Detail" ? "Library" : surface;

  return (
    <AppShell activeItem={activeItem} onNavigate={navigate}>
      {surface === "Overview" && <OverviewPage key={overviewRevision} onOpenSettings={() => setSurface("Settings")} onStartGuide={() => openGuide(2)} onOpenHealth={openHealth} onOpenDiscover={() => setSurface("Discover")} onOpenLibrary={() => setSurface("Library")} />}
      {surface === "Health" && (
        <HealthPage
          key={healthTab}
          initialTab={healthTab}
          onOpenLibrary={() => setSurface("Library")}
          onOpenSettings={() => setSurface("Settings")}
          onOpenDiscover={() => setSurface("Discover")}
        />
      )}
      {surface === "Discover" && (
        <DiscoverPage
          onOpenOverview={() => setSurface("Overview")}
          onOpenLibrary={() => setSurface("Library")}
          onOpenSettings={() => setSurface("Settings")}
        />
      )}
      {surface === "Settings" && <SettingsPage onStartGuide={() => openGuide()} />}
      {surface === "Library" && (
        <LibraryPage
          onOpenItem={openItem}
          registryState={registryState}
        />
      )}
      {surface === "Detail" && selectedItem && (
        <ModDetailPage
          item={selectedItem}
          onBack={() => setSurface("Library")}
        />
      )}
      {surface === "Detail" && !selectedItem && (
        <LibraryPage
          onOpenItem={openItem}
          registryState={registryState}
        />
      )}
      {guide && <Onboarding initialStep={guideStep} onClose={closeGuide} onFinish={finishGuide} />}
    </AppShell>
  );
}

export default App;
