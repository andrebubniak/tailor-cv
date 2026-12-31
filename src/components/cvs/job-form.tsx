"use client";

import { useTranslations } from "next-intl";
import { useId, useState, type FormEvent } from "react";

import { IconAlert, IconFilePlus } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { TextArea } from "@/components/ui/field";
import type { ProfileContent } from "@/core/schemas/profile";
import { cn } from "@/lib/cn";

// The generate route's limits, counted on the text exactly as pasted.
export const MIN_JOB_DESCRIPTION = 50;
export const MAX_JOB_DESCRIPTION = 20_000;

/** A profile to tailor from: the card's text, and the facts for the preview. */
export type NewCvProfile = {
  id: string;
  name: string;
  tagline: string;
  content: ProfileContent;
};

export type JobInput = { profileId: string; jobDescription: string };

type Errors = { profile?: string; description?: string };

type JobFormProps = {
  profiles: NewCvProfile[];
  /** The inputs to start from, e.g. after "Back to job details". */
  initial?: JobInput;
  onGenerate: (input: JobInput) => void;
};

/**
 * Step 1: a profile and the job description. With no profiles, a link to
 * create one instead.
 */
export function JobForm({ profiles, initial, onGenerate }: JobFormProps) {
  const t = useTranslations("newCv");
  const [profileId, setProfileId] = useState(
    initial?.profileId ??
      (profiles.length === 1 ? (profiles[0]?.id ?? "") : ""),
  );
  const [description, setDescription] = useState(initial?.jobDescription ?? "");
  const [errors, setErrors] = useState<Errors>({});
  const profileErrorId = useId();

  if (profiles.length === 0) return <NoProfiles />;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: Errors = {};
    if (!profiles.some(({ id }) => id === profileId)) {
      next.profile = t("form.profileRequired");
    }
    if (description.trim() === "" || description.length < MIN_JOB_DESCRIPTION) {
      next.description = t("form.descriptionTooShort");
    } else if (description.length > MAX_JOB_DESCRIPTION) {
      next.description = t("form.descriptionTooLong");
    }
    setErrors(next);
    if (next.profile !== undefined || next.description !== undefined) return;
    onGenerate({ profileId, jobDescription: description });
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-6">
      <fieldset
        aria-describedby={errors.profile ? profileErrorId : undefined}
        className="flex flex-col gap-3"
      >
        <legend className="text-label text-ink mb-1.5">
          {t("form.profileLegend")}
        </legend>
        <div className="grid gap-3 md:grid-cols-2">
          {profiles.map((profile) => (
            <ProfileOption
              key={profile.id}
              profile={profile}
              checked={profile.id === profileId}
              onChange={() => {
                setProfileId(profile.id);
                setErrors(({ description }) => ({ description }));
              }}
            />
          ))}
        </div>
        {errors.profile && (
          <p
            id={profileErrorId}
            className="text-body-s text-danger flex gap-1.5"
          >
            <IconAlert className="mt-0.5 size-4 shrink-0" />
            {errors.profile}
          </p>
        )}
      </fieldset>

      <TextArea
        label={t("form.descriptionLabel")}
        hint={t("form.counter", {
          count: description.length,
          max: MAX_JOB_DESCRIPTION,
        })}
        error={errors.description}
        value={description}
        maxLength={MAX_JOB_DESCRIPTION}
        rows={12}
        onChange={(event) => setDescription(event.target.value)}
      />

      <div className="flex justify-end">
        <Button type="submit">{t("form.generate")}</Button>
      </div>
    </form>
  );
}

function ProfileOption({
  profile,
  checked,
  onChange,
}: {
  profile: NewCvProfile;
  checked: boolean;
  onChange: () => void;
}) {
  const t = useTranslations("newCv.form");
  const skills = t("skills", { count: profile.content.skills.length });
  const meta = profile.tagline.trim()
    ? t("profileMeta", { tagline: profile.tagline, skills })
    : skills;

  return (
    <label
      className={cn(
        "bg-surface flex cursor-pointer gap-3 rounded-xl border p-4",
        // The chosen card gets a thicker border, not just a colour.
        checked
          ? "border-primary bg-primary-subtle outline-primary outline-1"
          : "border-border",
      )}
    >
      <input
        type="radio"
        name="profile"
        value={profile.id}
        checked={checked}
        onChange={onChange}
        className="accent-primary mt-1 size-4 shrink-0"
      />
      {/* One phrase for screen readers: "Frontend — React + Next.js · 11 skills". */}
      <span className="sr-only">
        {t("profileOption", { name: profile.name, meta })}
      </span>
      <span aria-hidden="true" className="flex min-w-0 flex-col">
        <span className="text-title-s text-ink break-words">
          {profile.name}
        </span>
        <span className="text-body-s text-ink-muted break-words">{meta}</span>
      </span>
    </label>
  );
}

function NoProfiles() {
  const t = useTranslations("newCv.empty");
  return (
    <Card className="flex flex-col items-start gap-3">
      <h2 className="text-title-m text-ink">{t("title")}</h2>
      <p className="text-body text-ink-muted">{t("text")}</p>
      <Button href="/profiles/new">
        <IconFilePlus className="size-5" />
        {t("action")}
      </Button>
    </Card>
  );
}
