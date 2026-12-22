import {
  type WebsiteDocument,
  WebsiteDocumentV1Schema,
} from "@/domain/website-studio/website-document";

// Fase 29 (Website Intelligence): a page map from the brief (WS-A1), and a
// link check that finds orphan pages (nothing links to them from the home
// page or the menu) and links to pages that do not exist.

export type SiteBrief = Readonly<{
  brandName: string;
  productOrService: string;
  valueProposition?: string;
  desiredCustomerAction?: string;
  selectedPages?: readonly (
    "about" | "services" | "products" | "pricing" | "faq" | "blog" | "contact"
  )[];
}>;

const TITLES: Record<string, string> = {
  about: "About",
  services: "Services",
  products: "Products",
  pricing: "Pricing",
  faq: "Questions",
  blog: "Journal",
  contact: "Contact",
};

export function sitePlanFromBrief(brief: SiteBrief): {
  document: WebsiteDocument;
  menu: string[];
} {
  const keys = [
    ...new Set(
      brief.selectedPages?.length
        ? brief.selectedPages
        : (["about", "services", "faq", "contact"] as const),
    ),
  ];
  if (!keys.includes("contact")) keys.push("contact");
  const menu = ["/", ...keys.filter((k) => k !== "blog").map((k) => `/${k}`)];
  const pages = [
    {
      id: "home",
      path: "/",
      title: brief.brandName,
      sections: [
        {
          id: "home-hero",
          type: "banner",
          heading: brief.brandName,
          subheading: (
            brief.valueProposition?.trim() || brief.productOrService
          ).slice(0, 300),
        },
        {
          id: "home-intro",
          type: "text",
          body: `${brief.productOrService.replace(/\.+$/, "")}. See [${TITLES[keys[0]!]}](/${keys[0]}).`,
        },
        {
          id: "home-cta",
          type: "cta",
          label: (brief.desiredCustomerAction ?? "Get in touch").slice(0, 80),
          href: "/contact",
        },
      ],
    },
    ...keys.map((key) => ({
      id: key,
      path: `/${key}`,
      title: TITLES[key],
      sections: [
        {
          id: `${key}-body`,
          type: "text",
          heading: TITLES[key],
          body: `${TITLES[key]} of ${brief.brandName}.${key === "contact" ? "" : " [Contact us](/contact)."}`,
        },
        ...(key === "contact"
          ? []
          : [
              {
                id: `${key}-cta`,
                type: "cta",
                label: "Contact us",
                href: "/contact",
              },
            ]),
      ],
    })),
  ];
  return {
    document: WebsiteDocumentV1Schema.parse({ schemaVersion: 1, pages }),
    menu,
  };
}

export function pageLinks(page: WebsiteDocument["pages"][number]) {
  const links: string[] = [];
  for (const section of page.sections) {
    if (section.type === "cta") links.push(section.href);
    if (section.type === "text")
      for (const match of section.body.matchAll(/\]\((\/[^)\s]*)\)/g))
        links.push(match[1]!);
  }
  return links
    .filter((href) => href.startsWith("/"))
    .map((href) => href.split(/[?#]/)[0]!.replace(/(.)\/$/, "$1"));
}

export function linkReport(
  document: WebsiteDocument,
  menu: readonly string[] = ["/"],
) {
  const routes = new Set(document.pages.map((page) => page.path));
  const byPath = new Map(document.pages.map((page) => [page.path, page]));
  const broken: { from: string; to: string }[] = [];
  for (const page of document.pages)
    for (const to of pageLinks(page))
      if (!routes.has(to)) broken.push({ from: page.path, to });
  // Reachable from the home page and the menu, following links.
  const seen = new Set<string>();
  const queue = ["/", ...menu].filter((path) => routes.has(path));
  while (queue.length) {
    const path = queue.shift()!;
    if (seen.has(path)) continue;
    seen.add(path);
    for (const to of pageLinks(byPath.get(path)!))
      if (routes.has(to) && !seen.has(to)) queue.push(to);
  }
  return {
    orphans: document.pages
      .map((page) => page.path)
      .filter((path) => !seen.has(path)),
    broken,
  };
}
