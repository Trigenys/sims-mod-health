import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const baseUrl = process.env.VISUAL_BASE_URL ?? "http://127.0.0.1:4173";
const outputDir = process.env.VISUAL_OUTPUT_DIR ?? "visual-evidence";

const cases = [
  { name: "onboarding-fr-1024x700", width: 1024, height: 700, path: "/?visual=onboarding", active: "Vue d’ensemble", locale: "fr" },
  { name: "onboarding-fr-1440x900", width: 1440, height: 900, path: "/?visual=onboarding", active: "Vue d’ensemble", locale: "fr" },
  { name: "setup-1024x700", width: 1024, height: 700, path: "/?visual=setup", active: "Overview", locale: "en" },
  { name: "setup-1440x900", width: 1440, height: 900, path: "/?visual=setup", active: "Overview", locale: "en" },
  { name: "setup-fr-1024x700", width: 1024, height: 700, path: "/?visual=setup", active: "Vue d’ensemble", locale: "fr" },
  { name: "setup-fr-1440x900", width: 1440, height: 900, path: "/?visual=setup", active: "Vue d’ensemble", locale: "fr" },
  { name: "health-fr-1024x700", width: 1024, height: 700, path: "/?surface=health&visual=health", active: "Santé", locale: "fr" },
  { name: "health-fr-1440x900", width: 1440, height: 900, path: "/?surface=health&visual=health", active: "Santé", locale: "fr" },
  { name: "overview-1024x700", width: 1024, height: 700, path: "/?visual=overview", active: "Overview", locale: "en" },
  { name: "overview-1440x900", width: 1440, height: 900, path: "/?visual=overview", active: "Overview", locale: "en" },
  { name: "overview-fr-1024x700", width: 1024, height: 700, path: "/?visual=overview", active: "Vue d’ensemble", locale: "fr" },
  { name: "overview-fr-1440x900", width: 1440, height: 900, path: "/?visual=overview", active: "Vue d’ensemble", locale: "fr" },
  { name: "overview-partial-1024x700", width: 1024, height: 700, path: "/?visual=overview-partial", active: "Overview", locale: "en" },
  { name: "overview-partial-1440x900", width: 1440, height: 900, path: "/?visual=overview-partial", active: "Overview", locale: "en" },
  { name: "overview-partial-fr-1024x700", width: 1024, height: 700, path: "/?visual=overview-partial", active: "Vue d’ensemble", locale: "fr" },
  { name: "overview-partial-fr-1440x900", width: 1440, height: 900, path: "/?visual=overview-partial", active: "Vue d’ensemble", locale: "fr" },
  { name: "library-fr-1024x700", width: 1024, height: 700, path: "/?surface=library&visual=library", active: "Bibliothèque", locale: "fr" },
  { name: "library-fr-1440x900", width: 1440, height: 900, path: "/?surface=library&visual=library", active: "Bibliothèque", locale: "fr" },
  { name: "library-1024x700", width: 1024, height: 700, path: "/?surface=library&visual=library", active: "Library" },
  { name: "library-1440x900", width: 1440, height: 900, path: "/?surface=library&visual=library", active: "Library" },
  { name: "detail-1024x700", width: 1024, height: 700, path: "/?surface=detail&mod=rpo&visual=detail", active: "Library" },
  { name: "detail-1280x800", width: 1280, height: 800, path: "/?surface=detail&mod=rpo&visual=detail", active: "Library" },
  { name: "detail-1440x900", width: 1440, height: 900, path: "/?surface=detail&mod=rpo&visual=detail", active: "Library" },
  { name: "detail-1920x1080", width: 1920, height: 1080, path: "/?surface=detail&mod=rpo&visual=detail", active: "Library" },
  { name: "library-1280x800", width: 1280, height: 800, path: "/?surface=library&visual=library", active: "Library" },
  { name: "library-1920x1080", width: 1920, height: 1080, path: "/?surface=library&visual=library", active: "Library" },
  { name: "health-recovery-fr-1280x800", width: 1280, height: 800, path: "/?surface=health&tab=recovery&visual=health", active: "Santé", locale: "fr" },
  {
    name: "library-offline-1024x700",
    width: 1024,
    height: 700,
    path: "/?surface=library&state=offline&visual=library",
    active: "Library"
  },
  {
    name: "health-1024x700",
    width: 1024,
    height: 700,
    path: "/?surface=health&tab=updates&visual=health",
    active: "Health"
  },
  {
    name: "health-1440x900",
    width: 1440,
    height: 900,
    path: "/?surface=health&tab=updates&visual=health",
    active: "Health"
  },
  {
    name: "health-pack-detail-1024x700",
    width: 1024,
    height: 700,
    path: "/?surface=health&tab=updates&visual=health-pack",
    active: "Health"
  },
  {
    name: "health-pack-detail-1440x900",
    width: 1440,
    height: 900,
    path: "/?surface=health&tab=updates&visual=health-pack",
    active: "Health"
  },
  {
    name: "health-conflicts-detail-1024x700",
    width: 1024,
    height: 700,
    path: "/?surface=health&tab=conflicts&visual=health-conflicts",
    active: "Health"
  },
  {
    name: "health-conflicts-detail-1440x900",
    width: 1440,
    height: 900,
    path: "/?surface=health&tab=conflicts&visual=health-conflicts",
    active: "Health"
  },
  {
    name: "discover-1024x700",
    width: 1024,
    height: 700,
    path: "/?surface=discover&visual=discover",
    active: "Discover"
  },
  {
    name: "discover-1440x900",
    width: 1440,
    height: 900,
    path: "/?surface=discover&visual=discover",
    active: "Discover"
  },
  {
    name: "discover-blocked-1024x700",
    width: 1024,
    height: 700,
    path: "/?surface=discover&visual=discover-blocked",
    active: "Discover",
    locale: "en"
  },
  {
    name: "discover-blocked-1440x900",
    width: 1440,
    height: 900,
    path: "/?surface=discover&visual=discover-blocked",
    active: "Discover",
    locale: "en"
  },
  {
    name: "discover-blocked-fr-1024x700",
    width: 1024,
    height: 700,
    path: "/?surface=discover&visual=discover-blocked",
    active: "Découvrir",
    locale: "fr"
  },
  {
    name: "discover-blocked-fr-1440x900",
    width: 1440,
    height: 900,
    path: "/?surface=discover&visual=discover-blocked",
    active: "Découvrir",
    locale: "fr"
  },
  {
    name: "settings-1024x700",
    width: 1024,
    height: 700,
    path: "/?surface=settings",
    active: "Settings"
  },
  {
    name: "settings-1440x900",
    width: 1440,
    height: 900,
    path: "/?surface=settings",
    active: "Settings"
  }
];

await mkdir(outputDir, { recursive: true });

const browser = await chromium.launch(
  process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : undefined
);
const page = await browser.newPage();

try {
  for (const testCase of cases) {
    await page.setViewportSize({ width: testCase.width, height: testCase.height });
    await page.goto(new URL("/", baseUrl).toString(), { waitUntil: "domcontentloaded" });
    await page.evaluate(
      ({ locale }) => localStorage.setItem("sims-mod-health.locale", locale),
      { locale: testCase.locale ?? "en" }
    );
    await page.goto(new URL(testCase.path, baseUrl).toString(), { waitUntil: "networkidle" });

    if (testCase.path.includes("visual=overview")) {
      await page.locator("#guided-overview-title").waitFor();
      if (await page.locator("#overview-title").count()) throw new Error("Overview still contains the legacy health dashboard");
    }
    if (testCase.path.includes("visual=setup")) {
      await page.locator("#setup-title").waitFor();
    }
    if (testCase.path.includes("surface=health")) {
      await page.locator("#health-title").waitFor();
    }
    if (testCase.path.includes("surface=discover")) {
      await page.locator("#discover-title").waitFor();
    }
    if (testCase.path.includes("surface=settings")) {
      await page.locator("#settings-title").waitFor();
    }

    if (testCase.path.includes("visual=onboarding")) {
      await page.locator("dialog[open]").waitFor();
      await page.locator("#guided-overview-title").waitFor();
      const bounds = await page.locator("dialog[open]").boundingBox();
      if (!bounds || bounds.width > testCase.width || bounds.height > testCase.height) throw new Error("Onboarding exceeds viewport");
    }
    const layout = await page.evaluate(() => ({
      viewportWidth: window.innerWidth,
      documentWidth: document.documentElement.scrollWidth,
      activeNavigation: document.querySelector('[aria-current="page"]')?.textContent?.trim()
    }));

    if ((testCase.locale ?? "en") === "fr") {
      const frenchToggle = page.getByRole("button", { name: "Français", includeHidden: true });
      if ((await frenchToggle.getAttribute("aria-pressed")) !== "true") {
        throw new Error(testCase.name + " did not persist the French locale");
      }
    }

    if (layout.documentWidth > layout.viewportWidth) {
      throw new Error(
        testCase.name + " has horizontal overflow: " +
          layout.documentWidth + "px document in " +
          layout.viewportWidth + "px viewport"
      );
    }

    if (!layout.activeNavigation?.includes(testCase.active)) {
      throw new Error(
        testCase.name + " does not expose " + testCase.active +
          " as the active navigation destination"
      );
    }

    if (testCase.path.includes("surface=library")) {
      const search = page.getByLabel((testCase.locale ?? "en") === "fr" ? "Rechercher un fichier local" : "Search local filename");
      if (await page.locator(".filter-control").count() !== 7) throw new Error(testCase.name + " missing a library filter");
      if (await page.locator(".library-heading .lede").count()) throw new Error("Redundant library intro returned");
      await search.focus();
      const focus = await search.evaluate((element) => ({
        active: document.activeElement === element,
        ring: getComputedStyle(element).boxShadow
      }));
      if (!focus.active || focus.ring === "none") {
        throw new Error(testCase.name + " does not expose a visible keyboard focus state");
      }
    }

    if (testCase.path.includes("visual=health-pack")) {
      await page.getByRole("dialog", { name: /EP17/ }).waitFor();
    }

    if (testCase.path.includes("visual=health-conflicts")) {
      await page.getByRole("button", { name: "Review evidence" }).first().click();
      const dialog = page.getByRole("dialog", { name: "Possible interaction evidence" });
      await dialog.waitFor();
      const closeEvidence = page.getByRole("button", { name: "Close evidence" });
      await closeEvidence.focus();
      const focus = await closeEvidence.evaluate((element) => ({
        active: document.activeElement === element,
        ring: getComputedStyle(element).boxShadow
      }));
      if (!focus.active || focus.ring === "none") {
        throw new Error(testCase.name + " does not expose a visible conflict-evidence focus state");
      }
    } else if (testCase.path.includes("surface=health")) {
      const updates = page.getByRole("button", { name: (testCase.locale ?? "en") === "fr" ? /Mises à jour/ : /Updates/ }).first();
      await updates.focus();
      const focus = await updates.evaluate((element) => ({
        active: document.activeElement === element,
        ring: getComputedStyle(element).boxShadow
      }));
      if (!focus.active || focus.ring === "none") {
        throw new Error(testCase.name + " does not expose a visible Health focus state");
      }
    }

    if (testCase.path.includes("surface=discover")) {
      const search = page.getByLabel(
        (testCase.locale ?? "en") === "fr"
          ? "Rechercher des recommandations"
          : "Search recommendations"
      );
      await search.focus();
      const focus = await search.evaluate((element) => ({
        active: document.activeElement === element,
        ring: getComputedStyle(element).boxShadow
      }));
      if (!focus.active || focus.ring === "none") {
        throw new Error(testCase.name + " does not expose a visible Discover focus state");
      }
    }

    if (testCase.path.includes("surface=settings")) {
      const paths = page.getByRole("button", { name: "Game & folders" });
      await paths.focus();
      const focus = await paths.evaluate((element) => ({
        active: document.activeElement === element,
        ring: getComputedStyle(element).boxShadow
      }));
      if (!focus.active || focus.ring === "none") {
        throw new Error(testCase.name + " does not expose a visible Settings focus state");
      }
    }

    if (testCase.path.includes("surface=detail")) {
      const back = page.getByRole("button", { name: "Back to Library" });
      await back.focus();
      const focus = await back.evaluate((element) => ({
        active: document.activeElement === element,
        ring: getComputedStyle(element).boxShadow
      }));
      if (!focus.active || focus.ring === "none") {
        throw new Error(testCase.name + " does not expose a visible detail focus state");
      }
      const overlap = await page.evaluate(() => {
        const main = document.querySelector(".detail-main")?.getBoundingClientRect();
        const side = document.querySelector(".detail-side")?.getBoundingClientRect();
        if (!main || !side) return false;
        const horizontal = main.right > side.left + 2 && side.right > main.left + 2;
        const vertical = main.bottom > side.top + 2 && side.bottom > main.top + 2;
        return horizontal && vertical;
      });
      if (overlap) {
        throw new Error(testCase.name + " has overlapping Mod Detail columns");
      }
    }

    if (testCase.path.includes("surface=health") && !testCase.path.includes("visual=health-pack") && !testCase.path.includes("visual=health-conflicts")) {
      const table = page.locator(".health-table");
      if (await table.count()) {
        const overflow = await table.evaluate(el => el.scrollWidth > el.clientWidth + 1);
        if (overflow) throw new Error(testCase.name + " findings table overflows");
      }
      const sticky = await page.locator(".topbar").evaluate(el => getComputedStyle(el).position);
      if (sticky !== "sticky") throw new Error("Topbar is not sticky");
      const tabsSticky = await page.locator(".health-tabs").evaluate(el => getComputedStyle(el).position);
      if (tabsSticky !== "sticky") throw new Error("Health tabs are not sticky");
      const offset = await page.evaluate(() => { window.scrollTo(0, 1000); return window.scrollY; });
      if (offset > 300) {
        const top = await page.locator(".topbar").boundingBox();
        const tabs = await page.locator(".health-tabs").boundingBox();
        if (!top || !tabs || Math.abs(top.y) > 2 || tabs.y < top.y + top.height - 2) throw new Error(testCase.name + " sticky bars overlap or disappear");
      }
      await page.evaluate(() => window.scrollTo(0, 0));
    }
    await page.screenshot({
      path: outputDir + "/" + testCase.name + ".png",
      fullPage: !testCase.path.includes("visual=onboarding")
    });
    if (testCase.path.includes("visual=onboarding")) {
      await page.getByRole("button", { name: "Commencer", exact: true }).click();
      await page.getByRole("heading", { name: "Connecter le jeu et analyser" }).waitFor();
      const setupOverflow = await page.locator("dialog[open]").evaluate(el => el.scrollWidth > el.clientWidth + 1);
      if (setupOverflow) throw new Error(testCase.name + " onboarding setup horizontally overflows");
      await page.screenshot({ path: outputDir + "/" + testCase.name + "-setup.png" });
      await page.getByRole("button", { name: "Passer pour l’instant" }).click();
      await page.locator("dialog[open]").waitFor({ state: "hidden" });
    }
  }
  // Effective CSS viewport + DPR stress: equivalent to 1920x1080 at 100/125/150%.
  // This is a browser layout test, not a native Windows display-setting test.
  for (const scale of [1, 1.25, 1.5]) {
    const context = await browser.newContext({ locale: "en-US", viewport: { width: Math.floor(1920 / scale), height: Math.floor(1080 / scale) }, deviceScaleFactor: scale });
    const stress = await context.newPage();
    try {
      for (const count of [2407, 10000]) {
        await stress.goto(new URL("/?surface=library&visual=library&fixtureCount=" + count, baseUrl).toString());
        const rows = stress.locator(".library-row");
        await rows.first().waitFor();
        if (await rows.count() !== 50) throw new Error("Large library must render 50 rows by default");
        await stress.getByLabel("Items per page").selectOption("100");
        if (await rows.count() !== 100) throw new Error("Page size not applied");
        await stress.getByRole("button", { name: "Next page" }).click();
        if (!(await rows.first().getAttribute("aria-label"))?.includes("00101")) throw new Error("Wrong second page");
        await stress.getByRole("button", { name: "Continuous scroll" }).click();
        await stress.locator(".library-virtual-viewport .library-row").first().waitFor();
        if (await rows.count() >= 100) throw new Error("Virtualized view rendered too many rows");
        const overlap = await rows.evaluateAll(items => items.slice(1).some((item, index) => items[index].getBoundingClientRect().bottom > item.getBoundingClientRect().top + 2));
        if (overlap) throw new Error("Virtual rows overlap");
        await stress.getByRole("button", { name: "Switch to pages" }).click();
        await stress.getByLabel("Search local filename").fill("Mod-" + String(count).padStart(5, "0"));
        await stress.waitForFunction(() => document.querySelectorAll(".library-row").length === 1);
        if (!(await rows.first().getAttribute("aria-label"))?.includes(String(count).padStart(5, "0"))) throw new Error("Last file not reachable");
        const overflow = await stress.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
        if (overflow) throw new Error("Large library horizontal overflow at scale " + scale);
        await stress.screenshot({path: `${outputDir}/library-${count}-dpr-${scale}.png`});
        console.log(`LARGE_LIBRARY_OK count=${count} dpr=${scale}`);
      }
    } finally { await context.close(); }
  }
} finally {
  await browser.close();
}
