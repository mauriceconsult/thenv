// components/footer.tsx
// Used in two contexts:
//   1. Writer/article layout — rendered inside <main> below article content
//   2. Marketing pages (/about, /services, /contact) — rendered in the page layout
//
// Usage:
//   <Footer />                      — default (light bg, full links)
//   <Footer variant="minimal" />    — single line, for tight spaces

import Link from "next/link";
import { Logo } from "@/components/logo";

// ─── Types ────────────────────────────────────────────────────────────────────

type FooterVariant = "full" | "minimal";

interface FooterProps {
  variant?: FooterVariant;
}

// ─── Link columns ─────────────────────────────────────────────────────────────

const PLATFORM = [
  { label: "InstaSkul",  href: "https://instaskul.com",        external: true  },
  { label: "Studio AI",  href: "https://studio.maxnovate.com", external: true  },
  { label: "Maxintel",   href: "https://maxintel.maxnovate.com", external: true },
  { label: "Vendly",     href: "https://vendly.maxnovate.com", external: true  },
  { label: "The Editorial", href: "/news",                     external: false },
];

const COMPANY = [
  { label: "About",    href: "/about"    },
  { label: "Services", href: "/services" },
  { label: "Contact",  href: "/contact"  },
];

const LEGAL = [
  { label: "Privacy policy",    href: "/privacy"    },
  { label: "Terms of service",  href: "/terms"      },
];

const year = new Date().getFullYear();

// ─── Component ────────────────────────────────────────────────────────────────

export function Footer({ variant = "full" }: FooterProps) {

  if (variant === "minimal") {
    return (
      <footer className="border-t border-border px-6 py-4">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <p className="font-mono text-[9px] tracking-widest uppercase text-muted-foreground">
            © {year} Maxnovate Consultancy Company Limited
          </p>
          <div className="flex items-center gap-4">
            {LEGAL.map(({ label, href }) => (
              <Link
                key={label}
                href={href}
                className="font-mono text-[9px] tracking-widest uppercase text-muted-foreground hover:text-foreground transition-colors"
              >
                {label}
              </Link>
            ))}
          </div>
        </div>
      </footer>
    );
  }

  return (
    <footer className="border-t border-border mt-auto">

      {/* ── Main grid ── */}
      <div className="px-6 py-12 max-w-5xl mx-auto grid grid-cols-2 md:grid-cols-4 gap-8">

        {/* Brand column */}
        <div className="col-span-2 md:col-span-1">
          <Logo variant="light" size="sm" className="mb-4" />
          <p className="text-xs text-muted-foreground leading-relaxed max-w-[200px]">
            Strategy, technology, and investment advisory for African businesses.
          </p>
          <p className="font-mono text-[9px] tracking-wide text-muted-foreground/60 mt-3 leading-relaxed">
            P.O. Box 208803<br />
            Kampala GPO, Uganda
          </p>
        </div>

        {/* Company links */}
        <div>
          <p className="font-mono text-[8px] tracking-[0.2em] uppercase text-muted-foreground mb-4">
            Company
          </p>
          <ul className="space-y-2.5">
            {COMPANY.map(({ label, href }) => (
              <li key={label}>
                <Link
                  href={href}
                  className="text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        {/* Platform links */}
        <div>
          <p className="font-mono text-[8px] tracking-[0.2em] uppercase text-muted-foreground mb-4">
            Platform
          </p>
          <ul className="space-y-2.5">
            {PLATFORM.map(({ label, href, external }) => (
              <li key={label}>
                <Link
                  href={href}
                  target={external ? "_blank" : undefined}
                  rel={external ? "noopener noreferrer" : undefined}
                  className="text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        {/* Contact / legal */}
        <div>
          <p className="font-mono text-[8px] tracking-[0.2em] uppercase text-muted-foreground mb-4">
            Contact
          </p>
          <ul className="space-y-2.5">
            <li>
              <a
                href="mailto:info@maxnovate.com"
                className="text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                info@maxnovate.com
              </a>
            </li>
            <li>
              <a
                href="tel:+256000000000"
                className="text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                +256 [number]
              </a>
            </li>
          </ul>

          <p className="font-mono text-[8px] tracking-[0.2em] uppercase text-muted-foreground mt-6 mb-4">
            Legal
          </p>
          <ul className="space-y-2.5">
            {LEGAL.map(({ label, href }) => (
              <li key={label}>
                <Link
                  href={href}
                  className="text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

      </div>

      {/* ── Bottom bar ── */}
      <div className="border-t border-border px-6 py-4">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <p className="font-mono text-[9px] tracking-widest uppercase text-muted-foreground">
            © {year} Maxnovate Consultancy Company Limited · Incorporated in Uganda
          </p>
          <p className="font-mono text-[9px] text-muted-foreground/50 tracking-wide">
            Reg. No. [URSB Number] · P.O. Box 208803 Kampala GPO
          </p>
        </div>
      </div>

    </footer>
  );
}
