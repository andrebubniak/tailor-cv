"use client";

import { unstable_rethrow } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";

import { deleteProfile } from "@/app/actions/profiles";
import { IconAlert, IconSpinner, IconTrash } from "@/components/icons";
import { useErrorMessage } from "@/components/stream/error-message";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

import { ProfileWizard, type EditedProfile } from "./profile-wizard";

type Busy = "save" | "delete" | null;

/**
 * Edit mode: the saved profile in the review form, and Delete profile. Save
 * and delete lock each other out: a save that moves a new file in while the
 * profile is being deleted could leave a file no profile points to.
 */
export function EditProfile({ profile }: { profile: EditedProfile }) {
  const [busy, setBusy] = useState<Busy>(null);
  // The same, set at once, for a click that comes before React re-renders.
  const lock = useRef<Busy>(null);
  const set = (next: Busy) => {
    lock.current = next;
    setBusy(next);
  };

  return (
    <ProfileWizard
      profile={profile}
      reviewDisabled={busy === "delete"}
      onSavePendingChange={(pending) => set(pending ? "save" : null)}
      reviewFooter={
        <DeleteProfile
          id={profile.id}
          name={profile.name}
          disabled={busy !== null}
          deleting={busy === "delete"}
          onStart={() => {
            if (lock.current !== null) return false;
            set("delete");
            return true;
          }}
          onFailed={() => set(null)}
        />
      }
    />
  );
}

type DeleteProfileProps = {
  id: string;
  name: string;
  /** While saving or deleting. */
  disabled: boolean;
  deleting: boolean;
  /** Takes the lock; false when a save holds it. */
  onStart: () => boolean;
  onFailed: () => void;
};

/** "Delete profile" at the bottom of the page, behind a confirm dialog. */
function DeleteProfile({
  id,
  name,
  disabled,
  deleting,
  onStart,
  onFailed,
}: DeleteProfileProps) {
  const t = useTranslations("editProfile");
  const errorMessage = useErrorMessage();
  const [, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);

  function confirm() {
    if (!onStart()) return;
    setFailed(false);
    startTransition(async () => {
      try {
        // Goes to Profiles when done.
        await deleteProfile(id);
      } catch (error) {
        // The redirect itself arrives as an error; let Next handle it.
        unstable_rethrow(error);
        onFailed();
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
        disabled={disabled}
        triggerLabel={
          <>
            <IconTrash className="size-5" />
            {t("delete")}
          </>
        }
      />
      <div role="status" className="text-body text-ink-muted">
        {deleting && (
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
