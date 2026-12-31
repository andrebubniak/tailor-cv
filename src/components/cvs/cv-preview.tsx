import { useLocale, useTranslations } from "next-intl";
import { useId } from "react";

import type { CvDocument, CvLine } from "@/core/cv-document";
import { cn } from "@/lib/cn";

// The on-screen template of the CV view-model (see README: Architecture).
// The PDF renders the same CvDocument; only this preview marks the lines
// rewritten for the job.

/** The highlight of a rewritten line, also used by the legend's sample. */
export const REWRITTEN_CLASS = "bg-secondary-subtle";
const REWRITTEN = cn(
  REWRITTEN_CLASS,
  "border-secondary -ml-3 rounded-r border-l-4 pr-1 pl-2",
);

function Line({
  line,
  className,
  marker,
}: {
  line: CvLine;
  className?: string;
  /** Read out before a rewritten line, in the UI language. */
  marker: { text: string; lang: string };
}) {
  return (
    <p className={cn(className, line.rewritten && REWRITTEN)}>
      {line.rewritten && (
        <span className="sr-only" lang={marker.lang}>
          {`${marker.text}: `}
        </span>
      )}
      <span>{line.text}</span>
    </p>
  );
}

function Heading({ children }: { children: string }) {
  return (
    <h3 className="text-label text-ink border-divider border-b pb-1 tracking-wide uppercase">
      {children}
    </h3>
  );
}

/** The tailored CV on a white sheet, in the CV's own language. */
export function CvPreview({ doc }: { doc: CvDocument }) {
  const t = useTranslations("results.preview");
  const locale = useLocale();
  const headingId = useId();
  const marker = { text: t("rewritten"), lang: locale };

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={headingId} className="text-title-m text-ink">
          {t("title")}
        </h2>
        <p className="text-body-s text-ink-muted flex items-center gap-2">
          <span
            aria-hidden="true"
            className={cn(
              REWRITTEN_CLASS,
              "border-secondary inline-block h-4 w-6 rounded-r border-l-4",
            )}
          />
          {t("legend")}
        </p>
      </div>

      <article
        lang={doc.language}
        className="border-border bg-surface text-body-s text-ink flex flex-col gap-4 rounded-lg border px-6 py-8 shadow-sm md:px-12 md:py-10"
      >
        <div className="flex flex-col gap-1">
          <p className="text-title-l text-ink break-words">{doc.name}</p>
          <Line
            line={doc.headline}
            marker={marker}
            className="text-body text-ink"
          />
          {doc.contact.length > 0 && (
            <p className="text-ink-muted break-words">
              {doc.contact.join(" · ")}
            </p>
          )}
        </div>

        {doc.sections.map((section) => (
          <div key={section.kind} className="flex flex-col gap-2">
            <Heading>{doc.labels[section.kind]}</Heading>
            {section.kind === "summary" && (
              <Line line={section.line} marker={marker} />
            )}
            {section.kind === "experience" &&
              section.entries.map((entry, index) => (
                <div key={index} className="flex flex-col gap-1">
                  <p className="flex flex-wrap justify-between gap-x-3">
                    <span className="font-semibold break-words">
                      {entry.title}
                    </span>
                    {entry.dates && (
                      <span className="text-ink-muted">{entry.dates}</span>
                    )}
                  </p>
                  {entry.bullets.length > 0 && (
                    <ul className="flex list-disc flex-col gap-1 pl-5">
                      {entry.bullets.map((bullet) => (
                        <li key={bullet.path}>
                          <Line line={bullet} marker={marker} />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            {section.kind === "projects" &&
              section.entries.map((entry, index) => (
                <div key={index} className="flex flex-col gap-1">
                  <p className="font-semibold break-words">{entry.title}</p>
                  <Line line={entry.description} marker={marker} />
                </div>
              ))}
            {section.kind === "skills" && (
              <p className="break-words">{section.text}</p>
            )}
            {section.kind === "education" &&
              section.entries.map((entry, index) => (
                <p key={index} className="break-words">
                  {entry}
                </p>
              ))}
          </div>
        ))}
      </article>
    </section>
  );
}
