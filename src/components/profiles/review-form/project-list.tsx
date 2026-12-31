"use client";

import { useTranslations } from "next-intl";

import { TextArea, TextField } from "@/components/ui/field";

import { useReviewForm } from "./context";
import {
  emptyProject,
  fieldId,
  LIMITS,
  type EditorProject,
} from "./form-state";
import { ItemCard } from "./item-card";
import { AddButton, FormSection } from "./section";
import { TagsEditor } from "./skills-editor";

const PATH = "content.projects";
const ADD_ID = `${fieldId(PATH)}-add`;

export function ProjectList({
  items,
  onChange,
}: {
  items: EditorProject[];
  onChange: (items: EditorProject[]) => void;
}) {
  const t = useTranslations("profileForm.projects");
  const { errorFor, clearErrors, focusLater, setExpanded } = useReviewForm();

  const update = (key: string, change: Partial<EditorProject>) =>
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
            const technologiesPath = at("technologies");
            return (
              <ItemCard
                key={item.key}
                itemKey={item.key}
                path={path}
                title={item.name.trim() || t("item", { n: index + 1 })}
                details={item.technologies.join(", ")}
                firstFieldId={fieldId(at("name"))}
                afterDeleteId={ADD_ID}
                onDelete={() => {
                  clearErrors(PATH);
                  onChange(items.filter(({ key }) => key !== item.key));
                }}
              >
                <TextField
                  id={fieldId(at("name"))}
                  label={t("name")}
                  value={item.name}
                  maxLength={LIMITS.title}
                  error={errorFor(at("name"))}
                  onChange={(event) =>
                    update(item.key, { name: event.target.value })
                  }
                />
                <TagsEditor
                  path={technologiesPath}
                  label={t("technologies")}
                  inputLabel={t("addTechnology")}
                  items={item.technologies}
                  max={LIMITS.technologies}
                  onAdd={(name) => {
                    clearErrors(technologiesPath);
                    update(item.key, {
                      technologies: [...item.technologies, name],
                    });
                  }}
                  onRemove={(removed) => {
                    clearErrors(technologiesPath);
                    update(item.key, {
                      technologies: item.technologies.filter(
                        (_, i) => i !== removed,
                      ),
                    });
                  }}
                />
                <TextArea
                  id={fieldId(at("description.text"))}
                  label={t("description")}
                  value={item.description}
                  maxLength={LIMITS.bullet}
                  error={errorFor(at("description.text"))}
                  onChange={(event) =>
                    update(item.key, { description: event.target.value })
                  }
                />
              </ItemCard>
            );
          })}
        </ul>
      )}
      <AddButton
        id={ADD_ID}
        label={t("add")}
        disabled={items.length >= LIMITS.projects}
        onClick={() => {
          const item = emptyProject();
          clearErrors(PATH);
          onChange([...items, item]);
          setExpanded(item.key, true);
          focusLater(fieldId(`${PATH}.${items.length}.name`));
        }}
      />
    </FormSection>
  );
}
