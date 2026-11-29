import { expect, test } from "@playwright/test";

test("loads the sign-in callback after a cross-origin redirect with the app cached", async ({
  baseURL,
  context,
  page,
}) => {
  const callback = new URL("/?code=test-callback", baseURL).href;
  const providerReturn = "https://provider.example/return";
  // Reproduce Cloudflare's canonical HTML redirect on the local preview server.
  await context.route("**/index.html", (route) =>
    route.fulfill({ status: 307, headers: { location: "/" } }),
  );
  await page.route(providerReturn, (route) =>
    route.fulfill({ status: 302, headers: { location: callback } }),
  );

  await page.goto("/");
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const response = await page.goto(providerReturn);
  expect(response?.fromServiceWorker()).toBe(true);
  await expect(page).toHaveURL(callback);
  await expect(
    page.getByRole("button", { name: "Continue with Google" }),
  ).toBeVisible();
});
