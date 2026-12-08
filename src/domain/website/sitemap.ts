export type SitemapPage = {
  id: string;
  pageKey: string;
  pageType: string;
  pageName: string;
  status: string;
  updatedAt: Date;
};

// The usual order of a small business site's menu; anything else goes after,
// and Contact closes the menu.
const ORDER = [
  "HOME",
  "ABOUT",
  "SERVICES",
  "PRODUCTS",
  "PRICING",
  "TESTIMONIALS",
  "FAQ",
  "CUSTOM",
  "CONTACT",
];
const MAIN_MENU_LIMIT = 6;

export function pagePath(page: Pick<SitemapPage, "pageKey" | "pageType">) {
  return page.pageType === "HOME" ? "/" : `/${page.pageKey}`;
}

export function buildSitemap(pages: readonly SitemapPage[]) {
  const sorted = [...pages].sort(
    (a, b) =>
      ((ORDER.indexOf(a.pageType) + 99) % 99) -
        ((ORDER.indexOf(b.pageType) + 99) % 99) ||
      a.pageName.localeCompare(b.pageName),
  );
  const nonHome = sorted.filter((page) => page.pageType !== "HOME");
  const contact = nonHome.find((page) => page.pageType === "CONTACT");
  const others = nonHome.filter((page) => page !== contact);
  const main = [
    ...others.slice(0, MAIN_MENU_LIMIT - (contact ? 1 : 0)),
    ...(contact ? [contact] : []),
  ];
  const footer = nonHome.filter((page) => !main.includes(page));
  const paths = new Map<string, string[]>();
  for (const page of sorted) {
    const path = pagePath(page);
    paths.set(path, [...(paths.get(path) ?? []), page.pageName]);
  }
  const duplicates = [...paths.entries()]
    .filter(([, names]) => names.length > 1)
    .map(([path, names]) => ({ path, names }));
  return {
    tree: sorted.map((page) => ({ ...page, path: pagePath(page) })),
    mainMenu: main.map((page) => ({
      label: page.pageName,
      path: pagePath(page),
    })),
    footerMenu: footer.map((page) => ({
      label: page.pageName,
      path: pagePath(page),
    })),
    hasHome: sorted.some((page) => page.pageType === "HOME"),
    hasContact: Boolean(contact),
    duplicates,
  };
}

const escapeXml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** sitemap.xml for the approved and published pages. */
export function sitemapXml(baseUrl: string, pages: readonly SitemapPage[]) {
  const base = baseUrl.replace(/\/+$/, "");
  const live = pages.filter((page) =>
    ["APPROVED", "SCHEDULED", "PUBLISHED"].includes(page.status),
  );
  const urls = live
    .map(
      (page) =>
        `  <url>\n    <loc>${escapeXml(base + pagePath(page))}</loc>\n    <lastmod>${page.updatedAt.toISOString().slice(0, 10)}</lastmod>\n  </url>`,
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}
