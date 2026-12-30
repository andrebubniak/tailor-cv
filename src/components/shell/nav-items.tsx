import { IconFilePlus, IconFiles, IconUsers } from "@/components/icons";

export const NAV_ITEMS = [
  { key: "profiles", href: "/profiles", Icon: IconUsers },
  { key: "newCv", href: "/cvs/new", Icon: IconFilePlus },
  { key: "myCvs", href: "/cvs", Icon: IconFiles },
] as const;

type NavHref = (typeof NAV_ITEMS)[number]["href"];

function isWithin(pathname: string, section: string): boolean {
  return pathname === section || pathname.startsWith(`${section}/`);
}

export function isActive(pathname: string, href: NavHref): boolean {
  // "/cvs/new" sits under "/cvs" but is its own section.
  if (href === "/cvs" && isWithin(pathname, "/cvs/new")) return false;

  return isWithin(pathname, href);
}
