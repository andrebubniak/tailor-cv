"use client";

import { useTranslations } from "next-intl";

import { TextField } from "@/components/ui/field";

import { useReviewForm } from "./context";
import {
  emptyEducation,
  fieldId,
  LIMITS,
  type EditorEducation,
} from "./form-state";
import { ItemCard } from "./item-card";
import { AddButton, FormSection } from "./section";

const PATH = "content.education";
const ADD_ID = `${fieldId(PATH)}-add`;

export function EducationList({
  items,
  onChange,
}: {
  items: EditorEducation[];
  onChange: (items: EditorEducation[]) => void;
}) {
  const t = useTranslations("profileForm.education");
  const td = useTranslations("profileForm.dates");
  const { errorFor, clearErrors, focusLater, setExpanded } = useReviewForm();

  const update = (key: string, change: Partial<EditorEducation>) =>
    onChange(
      items.map((item) => (item.key === key ? { ...item, ...change } : item)),
    );

  return (
    <FormSection path={PATH} title={t("title")}>
      {errorFor(PATH) && (
        <p className="text-body-s text-danger">{errorFor(PATH)}</p>
      )}
      {items.length === 0 ? (
        <p className="text-body text-ink-muted">{t("empty")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((item, index) => {
            const path = `${PATH}.${index}`;
            const at = (field: string) => `${path}.${field}`;
            const years = [item.startYear, item.endYear]
              .map((year) => year.trim())
              .filter(Boolean)
              .join(" – ");
            return (
              <ItemCard
                key={item.key}
                itemKey={item.key}
                path={path}
                title={
                  [item.degree, item.institution]
                    .filter((s) => s.trim())
                    .join(" · ") || t("item", { n: index + 1 })
                }
                details={years}
                firstFieldId={fieldId(at("degree"))}
                afterDeleteId={ADD_ID}
                onDelete={() => {
                  clearErrors(PATH);
                  onChange(items.filter(({ key }) => key !== item.key));
                }}
              >
                <div className="grid gap-4 md:grid-cols-2">
                  <TextField
                    id={fieldId(at("degree"))}
                    label={t("degree")}
                    value={item.degree}
                    maxLength={LIMITS.title}
                    error={errorFor(at("degree"))}
                    onChange={(event) =>
                      update(item.key, { degree: event.target.value })
                    }
                  />
                  <TextField
                    id={fieldId(at("institution"))}
                    label={t("institution")}
                    value={item.institution}
                    maxLength={LIMITS.title}
                    error={errorFor(at("institution"))}
                    onChange={(event) =>
                      update(item.key, { institution: event.target.value })
                    }
                  />
                  <TextField
                    id={fieldId(at("startYear"))}
                    label={t("startYear")}
                    hint={td("unknownHint")}
                    value={item.startYear}
                    inputMode="numeric"
                    maxLength={4}
                    autoComplete="off"
                    error={errorFor(at("startYear"))}
                    onChange={(event) =>
                      update(item.key, { startYear: event.target.value })
                    }
                  />
                  <TextField
                    id={fieldId(at("endYear"))}
                    label={t("endYear")}
                    hint={td("unknownHint")}
                    value={item.endYear}
                    inputMode="numeric"
                    maxLength={4}
                    autoComplete="off"
                    error={errorFor(at("endYear"))}
                    onChange={(event) =>
                      update(item.key, { endYear: event.target.value })
                    }
                  />
                </div>
              </ItemCard>
            );
          })}
        </ul>
      )}
      <AddButton
        id={ADD_ID}
        label={t("add")}
        disabled={items.length >= LIMITS.education}
        onClick={() => {
          const item = emptyEducation();
          clearErrors(PATH);
          onChange([...items, item]);
          setExpanded(item.key, true);
          focusLater(fieldId(`${PATH}.${items.length}.degree`));
        }}
      />
    </FormSection>
  );
}
