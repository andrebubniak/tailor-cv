"use client";

import { useTranslations } from "next-intl";

import { TextArea } from "@/components/ui/field";

import { useReviewForm } from "./context";
import { fieldId, LIMITS } from "./form-state";
import { FormSection } from "./section";

const PATH = "content.summary.text";

export function Summary({
  text,
  onChange,
}: {
  text: string;
  onChange: (text: string) => void;
}) {
  const t = useTranslations("profileForm.summary");
  const { errorFor } = useReviewForm();
  return (
    <FormSection path="content.summary" title={t("title")}>
      <TextArea
        id={fieldId(PATH)}
        label={t("label")}
        value={text}
        maxLength={LIMITS.summary}
        error={errorFor(PATH)}
        onChange={(event) => onChange(event.target.value)}
      />
    </FormSection>
  );
}
