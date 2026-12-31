"use client";

import { unstable_rethrow } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";

import { deleteProfile } from "@/app/actions/profiles";
import { IconAlert, IconSpinner, IconTrash } from "@/components/icons";
import { useErrorMessage } from "@/components/stream/error-message";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

import { ProfileWizard, type EditedProfile } from "./profile-wizard";

/** Edit mode: the saved profile in the review form, and Delete profile. */
export function EditProfile({ profile }: { profile: EditedProfile }) {
  return (
    <ProfileWizard
      profile={profile}
      reviewFooter={<DeleteProfile id={profile.id} name={profile.name} />}
    />
  );
}

/** "Delete profile" at the bottom of the page, behind a confirm dialog. */
function DeleteProfile({ id, name }: { id: string; name: string }) {
  const t = useTranslations("editProfile");
  const errorMessage = useErrorMessage();
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);
  // Set at once, so a second confirm before React re-renders does nothing.
  const deleting = useRef(false);

  function confirm() {
    if (deleting.current) return;
    deleting.current = true;
    setFailed(false);
    startTransition(async () => {
      try {
        // Goes to Profiles when done.
        await deleteProfile(id);
      } catch (error) {
        // The redirect itself arrives as an error; let Next handle it.
        unstable_rethrow(error);
        deleting.current = false;
        setFailed(true);
      }
    });
  }

  return (
    <section className="border-divider flex flex-col items-start gap-3 border-t pt-6">
      <ConfirmDialog
        title={t("deleteTitle", { name })}
        description={t("deleteDescription")}
        confirmLabel={t("deleteConfirm")}
        onConfirm={confirm}
        triggerLabel={
          <>
            <IconTrash className="size-5" />
            {t("delete")}
          </>
        }
      />
      <div role="status" className="text-body text-ink-muted">
        {pending && (
          <span className="flex items-center gap-2">
            <IconSpinner className="size-5 shrink-0 motion-safe:animate-spin" />
            {t("deleting")}
          </span>
        )}
      </div>
      {failed && (
        <div
          role="alert"
          className="border-danger bg-danger-subtle text-body text-danger flex gap-2 rounded-lg border p-3"
        >
          <IconAlert className="mt-0.5 size-5 shrink-0" />
          <p>{errorMessage("unknown")}</p>
        </div>
      )}
    </section>
  );
}
