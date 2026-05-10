const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const TARGET_URL = "http://localhost:5500/01-laith-kb-portal-v5-complete-13-(2).html";
const OUTPUT_DIR = path.join(__dirname, "playwright-audit-output");

const viewports = [
  { name: "mobile", width: 390, height: 844 },
  { name: "tablet", width: 820, height: 1180 },
  { name: "desktop", width: 1440, height: 900 },
];

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

async function runViewportAudit(browser, viewport) {
  const context = await browser.newContext({ viewport });
  await context.addInitScript(() => {
    try {
      localStorage.setItem("laith_portal_role", "admin");
      localStorage.setItem("laith_portal_name", "Automation Admin");
      localStorage.setItem("laith_portal_scope", "QA");
      localStorage.setItem("laith_portal_login_ts", new Date().toISOString());
      localStorage.setItem("laith_access_profile_v1", "admin");
    } catch (_) {}
  });
  const page = await context.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];
  const interactionFailures = [];
  const linkFailures = [];
  const screenshots = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(String(err)));
  page.on("dialog", async (dialog) => {
    try {
      await dialog.dismiss();
    } catch (_) {}
  });
  page.on("requestfailed", (req) => {
    failedRequests.push({
      url: req.url(),
      method: req.method(),
      error: req.failure()?.errorText || "unknown",
    });
  });

  const started = Date.now();
  const response = await page.goto(TARGET_URL, { waitUntil: "networkidle", timeout: 60000 });
  const loadMs = Date.now() - started;

  const navButtons = page.locator(".hn");
  const navCount = Math.min(await navButtons.count(), 12);
  for (let i = 0; i < navCount; i++) {
    try {
      await navButtons.nth(i).click({ timeout: 900 });
      await page.waitForTimeout(80);
    } catch (e) {
      interactionFailures.push(`nav-${i}: ${String(e.message || e)}`);
    }
  }

  const buttonLocator = page.locator("button");
  const buttonCount = Math.min(await buttonLocator.count(), 40);
  for (let i = 0; i < buttonCount; i++) {
    const btn = buttonLocator.nth(i);
    try {
      if (await btn.isVisible()) {
        await btn.click({ timeout: 700 });
        await page.waitForTimeout(40);
      }
    } catch (e) {
      interactionFailures.push(`button-${i}: ${String(e.message || e)}`);
    }
  }

  const fillText = async (selector, value) => {
    const items = page.locator(selector);
    const count = await items.count();
    for (let i = 0; i < count; i++) {
      const el = items.nth(i);
      try {
        if (await el.isVisible()) {
          await el.fill(value, { timeout: 1200 });
        }
      } catch (e) {
        interactionFailures.push(`${selector}-${i}: ${String(e.message || e)}`);
      }
    }
  };

  await fillText('input[type="text"]', "test text");
  await fillText('input[type="search"]', "sim replacement");
  await fillText('input[type="email"]', "agent@portal.local");
  await fillText('input[type="password"]', "Test@123456");
  await fillText("textarea", "automated feedback");

  const selectLocator = page.locator("select");
  const selectCount = await selectLocator.count();
  for (let i = 0; i < selectCount; i++) {
    try {
      const sel = selectLocator.nth(i);
      if (await sel.isVisible()) {
        const opts = await sel.locator("option").count();
        if (opts > 1) await sel.selectOption({ index: 1 });
      }
    } catch (e) {
      interactionFailures.push(`select-${i}: ${String(e.message || e)}`);
    }
  }

  const hrefs = await page.$$eval("a[href]", (anchors) =>
    anchors
      .map((a) => a.getAttribute("href"))
      .filter(Boolean)
      .filter((href) => !href.startsWith("#") && !href.startsWith("javascript:"))
  );
  for (const href of hrefs) {
    try {
      const absolute = new URL(href, TARGET_URL).toString();
      const host = new URL(absolute).host;
      if (host && !host.includes("localhost")) continue;
      const res = await context.request.get(absolute, { timeout: 10000 });
      if (res.status() >= 400) linkFailures.push({ href: absolute, status: res.status() });
    } catch (e) {
      linkFailures.push({ href, error: String(e.message || e) });
    }
  }

  const seo = await page.evaluate(() => {
    const title = document.querySelector("title")?.textContent?.trim() || "";
    const metaDescription = document
      .querySelector('meta[name="description"]')
      ?.getAttribute("content")
      ?.trim() || "";
    const h1Count = document.querySelectorAll("h1").length;
    const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute("href") || "";
    return { title, metaDescription, h1Count, canonical };
  });

  const accessibility = await page.evaluate(() => {
    const missingAlt = [...document.querySelectorAll("img")].filter((img) => !img.hasAttribute("alt")).length;
    const unlabeledInputs = [...document.querySelectorAll("input, textarea, select")].filter((el) => {
      const id = el.getAttribute("id");
      const aria = el.getAttribute("aria-label");
      const lbl = id ? document.querySelector(`label[for="${id}"]`) : null;
      return !aria && !lbl;
    }).length;
    const unnamedButtons = [...document.querySelectorAll("button")].filter((b) => {
      const text = (b.textContent || "").trim();
      const aria = b.getAttribute("aria-label");
      return !text && !aria;
    }).length;
    return { missingAlt, unlabeledInputs, unnamedButtons };
  });

  const perf = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0];
    return {
      domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
      loadEventMs: nav ? Math.round(nav.loadEventEnd) : null,
      resourceCount: performance.getEntriesByType("resource").length,
    };
  });

  if (consoleErrors.length || pageErrors.length || failedRequests.length || interactionFailures.length || linkFailures.length) {
    const shot = path.join(OUTPUT_DIR, `issues-${viewport.name}.png`);
    await page.screenshot({ path: shot, fullPage: true });
    screenshots.push(shot);
  }

  await context.close();

  return {
    viewport: viewport.name,
    status: response?.status() ?? null,
    loadMs,
    consoleErrors,
    pageErrors,
    failedRequests,
    interactionFailures,
    linkFailures,
    seo,
    accessibility,
    perf,
    screenshots,
  };
}

async function main() {
  ensureDir(OUTPUT_DIR);
  const browser = await chromium.launch({ headless: true });
  const report = { target: TARGET_URL, generatedAt: new Date().toISOString(), results: [] };
  try {
    for (const viewport of viewports) {
      const result = await runViewportAudit(browser, viewport);
      report.results.push(result);
    }
  } finally {
    await browser.close();
  }
  const outputPath = path.join(OUTPUT_DIR, "report.json");
  fs.writeFileSync(outputPath, JSON.stringify(report, null, 2), "utf8");
  console.log(`Audit complete. Report: ${outputPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

