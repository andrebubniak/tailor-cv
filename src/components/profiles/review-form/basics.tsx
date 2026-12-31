"use client";

import { useTranslations } from "next-intl";

import { TextField } from "@/components/ui/field";

import { useReviewForm } from "./context";
import { fieldId, LIMITS, type Contact } from "./form-state";
import { FormSection } from "./section";

type BasicsProps = {
  name: string;
  tagline: string;
  contact: Contact;
  onChange: (
    change: Partial<{ name: string; tagline: string; contact: Contact }>,
  ) => void;
};

const LINKS = ["linkedin", "github", "portfolio"] as const;

/** Contact details, then the profile's own name and tagline (never in a CV). */
export function Basics({ name, tagline, contact, onChange }: BasicsProps) {
  const t = useTranslations("profileForm.basics");
  const { errorFor } = useReviewForm();
  const setContact = (change: Partial<Contact>) =>
    onChange({ contact: { ...contact, ...change } });
  const contactPath = (field: string) => `content.contact.${field}`;

  return (
    <FormSection path="content.contact" title={t("title")}>
      <TextField
        id={fieldId(contactPath("fullName"))}
        label={t("fullName")}
        value={contact.fullName}
        maxLength={LIMITS.fullName}
        required
        autoComplete="name"
        error={errorFor(contactPath("fullName"))}
        onChange={(event) => setContact({ fullName: event.target.value })}
      />
      <div className="grid gap-4 md:grid-cols-2">
        <TextField
          id={fieldId(contactPath("email"))}
          label={t("email")}
          type="email"
          value={contact.email}
          maxLength={LIMITS.email}
          required
          autoComplete="email"
          error={errorFor(contactPath("email"))}
          onChange={(event) => setContact({ email: event.target.value })}
        />
        <TextField
          id={fieldId(contactPath("phone"))}
          label={t("phone")}
          type="tel"
          value={contact.phone}
          maxLength={LIMITS.phone}
          autoComplete="tel"
          error={errorFor(contactPath("phone"))}
          onChange={(event) => setContact({ phone: event.target.value })}
        />
      </div>
      {LINKS.map((link) => (
        <TextField
          key={link}
          id={fieldId(contactPath(`links.${link}`))}
          label={t(link)}
          hint={t("linkHint")}
          type="url"
          inputMode="url"
          value={contact[link]}
          maxLength={LIMITS.link}
          autoComplete="url"
          error={errorFor(contactPath(`links.${link}`))}
          onChange={(event) => setContact({ [link]: event.target.value })}
        />
      ))}
      <div className="grid gap-4 md:grid-cols-2">
        <TextField
          id={fieldId("name")}
          label={t("profileName")}
          hint={t("profileNameHint")}
          value={name}
          maxLength={LIMITS.name}
          required
          autoComplete="off"
          error={errorFor("name")}
          onChange={(event) => onChange({ name: event.target.value })}
        />
        <TextField
          id={fieldId("tagline")}
          label={t("tagline")}
          hint={t("taglineHint")}
          value={tagline}
          maxLength={LIMITS.tagline}
          autoComplete="off"
          error={errorFor("tagline")}
          onChange={(event) => onChange({ tagline: event.target.value })}
        />
      </div>
    </FormSection>
  );
}
