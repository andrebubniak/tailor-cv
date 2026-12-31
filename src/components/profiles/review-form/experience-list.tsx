"use client";

import { useFormatter, useTranslations } from "next-intl";

import { IconArrowDown, IconArrowUp, IconX } from "@/components/icons";
import { TextArea, TextField } from "@/components/ui/field";

import { useReviewForm } from "./context";
import { DateField } from "./date-field";
import {
  emptyExperience,
  fieldId,
  LIMITS,
  move,
  newKey,
  type DateParts,
  type EditorBullet,
  type EditorExperience,
} from "./form-state";
import { ItemCard } from "./item-card";
import { AddButton, FormSection } from "./section";

const PATH = "content.experience";
const ADD_ID = `${fieldId(PATH)}-add`;

const ICON_BUTTON =
  "text-ink-muted hover:bg-primary-subtle flex size-11 shrink-0 items-center justify-center rounded-lg disabled:cursor-not-allowed disabled:opacity-40";

/** "Mar 2023 – Present" for the collapsed card; unknown parts are left out. */
function useDateRange() {
  const t = useTranslations("profileForm.dates");
  const format = useFormatter();
  const show = ({ month, year }: DateParts) =>
    /^\d{4}$/.test(year) && month !== ""
      ? format.dateTime(new Date(Date.UTC(Number(year), Number(month) - 1)), {
          month: "short",
          year: "numeric",
          timeZone: "UTC",
        })
      : "";
  return (item: EditorExperience) =>
    [show(item.start), item.present ? t("present") : show(item.end)]
      .filter(Boolean)
      .join(" – ");
}

function Bullets({
  path,
  bullets,
  onChange,
}: {
  path: string;
  bullets: EditorBullet[];
  onChange: (bullets: EditorBullet[]) => void;
}) {
  const t = useTranslations("profileForm.experience");
  const { errorFor, clearErrors, focusLater } = useReviewForm();
  const listPath = `${path}.bullets`;
  const addId = `${fieldId(listPath)}-add`;
  const bulletId = (index: number) => fieldId(`${listPath}.${index}.text`);

  function reorder(index: number, to: number, button: "up" | "down") {
    clearErrors(listPath);
    onChange(move(bullets, index, to));
    // Stay on the same button of the moved bullet while it can still move.
    const canMove = button === "up" ? to > 0 : to < bullets.length - 1;
    focusLater(canMove ? `${bulletId(to)}-${button}` : bulletId(to));
  }

  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="text-label text-ink mb-1.5">{t("bullets")}</legend>
      {errorFor(listPath) && (
        <p className="text-body-s text-danger">{errorFor(listPath)}</p>
      )}
      <ol className="flex flex-col gap-3">
        {bullets.map((bullet, index) => {
          const n = index + 1;
          const id = bulletId(index);
          return (
            <li key={bullet.key} className="flex items-start gap-1">
              <div className="min-w-0 flex-1">
                <TextArea
                  id={id}
                  label={t("bullet", { n })}
                  value={bullet.text}
                  maxLength={LIMITS.bullet}
                  rows={2}
                  className="min-h-20"
                  error={errorFor(`${listPath}.${index}.text`)}
                  onChange={(event) =>
                    onChange(
                      bullets.map((item) =>
                        item.key === bullet.key
                          ? { ...item, text: event.target.value }
                          : item,
                      ),
                    )
                  }
                />
              </div>
              <div className="mt-6 flex flex-col sm:flex-row">
                <button
                  id={`${id}-up`}
                  type="button"
                  aria-label={t("moveUp", { n })}
                  disabled={index === 0}
                  onClick={() => reorder(index, index - 1, "up")}
                  className={ICON_BUTTON}
                >
                  <IconArrowUp className="size-5" />
                </button>
                <button
                  id={`${id}-down`}
                  type="button"
                  aria-label={t("moveDown", { n })}
                  disabled={index === bullets.length - 1}
                  onClick={() => reorder(index, index + 1, "down")}
                  className={ICON_BUTTON}
                >
                  <IconArrowDown className="size-5" />
                </button>
                <button
                  type="button"
                  aria-label={t("removeBullet", { n })}
                  onClick={() => {
                    clearErrors(listPath);
                    onChange(bullets.filter((item) => item.key !== bullet.key));
                    focusLater(addId);
                  }}
                  className={ICON_BUTTON}
                >
                  <IconX className="size-5" />
                </button>
              </div>
            </li>
          );
        })}
      </ol>
      <AddButton
        id={addId}
        label={t("addBullet")}
        disabled={bullets.length >= LIMITS.bullets}
        onClick={() => {
          clearErrors(listPath);
          onChange([...bullets, { key: newKey(), text: "" }]);
          focusLater(bulletId(bullets.length));
        }}
      />
    </fieldset>
  );
}

export function ExperienceList({
  items,
  onChange,
}: {
  items: EditorExperience[];
  onChange: (items: EditorExperience[]) => void;
}) {
  const t = useTranslations("profileForm.experience");
  const td = useTranslations("profileForm.dates");
  const { errorFor, clearErrors, focusLater, setExpanded } = useReviewForm();
  const dateRange = useDateRange();

  const update = (key: string, change: Partial<EditorExperience>) =>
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
            const title =
              [item.role, item.company].filter((s) => s.trim()).join(" · ") ||
              t("item", { n: index + 1 });
            return (
              <ItemCard
                key={item.key}
                itemKey={item.key}
                path={path}
                title={title}
                details={dateRange(item)}
                firstFieldId={fieldId(at("role"))}
                afterDeleteId={ADD_ID}
                onDelete={() => {
                  clearErrors(PATH);
                  onChange(items.filter(({ key }) => key !== item.key));
                }}
              >
                <div className="grid gap-4 md:grid-cols-2">
                  <TextField
                    id={fieldId(at("role"))}
                    label={t("role")}
                    value={item.role}
                    maxLength={LIMITS.title}
                    error={errorFor(at("role"))}
                    onChange={(event) =>
                      update(item.key, { role: event.target.value })
                    }
                  />
                  <TextField
                    id={fieldId(at("company"))}
                    label={t("company")}
                    value={item.company}
                    maxLength={LIMITS.title}
                    error={errorFor(at("company"))}
                    onChange={(event) =>
                      update(item.key, { company: event.target.value })
                    }
                  />
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <DateField
                    legend={td("start")}
                    path={at("start")}
                    value={item.start}
                    error={errorFor(at("start"))}
                    onChange={(start) => update(item.key, { start })}
                  />
                  <div className="flex flex-col gap-2">
                    <DateField
                      legend={td("end")}
                      path={at("end")}
                      value={item.end}
                      disabled={item.present}
                      error={item.present ? undefined : errorFor(at("end"))}
                      onChange={(end) => update(item.key, { end })}
                    />
                    <label className="text-body text-ink flex min-h-11 items-center gap-3">
                      <input
                        id={`${fieldId(at("end"))}-present`}
                        type="checkbox"
                        checked={item.present}
                        onChange={(event) =>
                          update(item.key, { present: event.target.checked })
                        }
                        className="accent-primary size-5"
                      />
                      {td("present")}
                    </label>
                  </div>
                </div>
                <Bullets
                  path={path}
                  bullets={item.bullets}
                  onChange={(bullets) => update(item.key, { bullets })}
                />
              </ItemCard>
            );
          })}
        </ul>
      )}
      <AddButton
        id={ADD_ID}
        label={t("add")}
        disabled={items.length >= LIMITS.experience}
        onClick={() => {
          const item = emptyExperience();
          clearErrors(PATH);
          onChange([...items, item]);
          setExpanded(item.key, true);
          focusLater(fieldId(`${PATH}.${items.length}.role`));
        }}
      />
    </FormSection>
  );
}
