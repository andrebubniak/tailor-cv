import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import en from "../../../messages/en.json";
import ptBR from "../../../messages/pt-BR.json";
import { AtsBadge } from "./ats-badge";
import { Button } from "./button";
import { Card } from "./card";
import { Chip } from "./chip";
import { ConfirmDialog } from "./confirm-dialog";
import { SelectField, TextArea, TextField } from "./field";
import { ProgressList } from "./progress-list";
import { StatusBadge } from "./status-badge";
import { Stepper } from "./stepper";

function renderWithIntl(ui: ReactNode, locale: "en" | "pt-BR" = "en") {
  return render(
    <NextIntlClientProvider
      locale={locale}
      messages={locale === "en" ? en : ptBR}
    >
      {ui}
    </NextIntlClientProvider>,
  );
}

function hiddenIcon(element: HTMLElement) {
  const icon = element.querySelector("svg");
  expect(icon).not.toBeNull();
  expect(icon).toHaveAttribute("aria-hidden", "true");
  return icon;
}

describe("Button", () => {
  it("is a plain button by default, so it never submits a form by accident", () => {
    renderWithIntl(<Button>Save profile</Button>);

    expect(
      screen.getByRole("button", { name: "Save profile" }),
    ).toHaveAttribute("type", "button");
  });

  it("keeps an explicit submit type", () => {
    renderWithIntl(<Button type="submit">Generate CV</Button>);

    expect(screen.getByRole("button")).toHaveAttribute("type", "submit");
  });

  it.each([
    ["primary", ["bg-primary", "text-on-primary"]],
    ["secondary", ["border-secondary", "text-secondary"]],
    ["ghost", ["text-primary"]],
    ["danger", ["bg-danger", "text-on-primary"]],
  ] as const)("styles the %s variant from the tokens", (variant, classes) => {
    renderWithIntl(<Button variant={variant}>Go</Button>);

    expect(screen.getByRole("button")).toHaveClass(...classes);
  });

  it("is at least 44 px tall", () => {
    renderWithIntl(<Button>Go</Button>);

    expect(screen.getByRole("button")).toHaveClass("min-h-11");
  });

  it("renders a link when href is set", () => {
    renderWithIntl(
      <Button href="/cvs/new" variant="secondary">
        New CV
      </Button>,
    );

    const link = screen.getByRole("link", { name: "New CV" });
    expect(link).toHaveAttribute("href", "/cvs/new");
    expect(link).toHaveClass("border-secondary");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("leaves a disabled button out of the tab order", async () => {
    renderWithIntl(
      <>
        <Button disabled>Analyze CV</Button>
        <Button>Cancel</Button>
      </>,
    );

    await userEvent.tab();

    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    expect(screen.getByRole("button", { name: "Analyze CV" })).toBeDisabled();
  });
});

describe("Card", () => {
  it("renders its content inside a bordered surface", () => {
    renderWithIntl(<Card>Registered nurse</Card>);

    expect(screen.getByText("Registered nurse")).toHaveClass(
      "border-border",
      "bg-surface",
    );
  });

  it("can render as a list item", () => {
    renderWithIntl(
      <ul>
        <Card as="li">Frontend</Card>
      </ul>,
    );

    expect(screen.getByRole("listitem")).toHaveTextContent("Frontend");
  });
});

describe("StatusBadge", () => {
  it.each([
    ["met", "Met", "text-success"],
    ["partial", "Partial", "text-warning"],
    ["missing", "Missing", "text-danger"],
  ] as const)("shows an icon and the text for %s", (status, text, color) => {
    renderWithIntl(<StatusBadge status={status} />);

    const badge = screen.getByText(text);
    expect(badge).toBeVisible();
    expect(badge).toHaveClass(color);
    hiddenIcon(badge);
  });

  it("is translated", () => {
    renderWithIntl(<StatusBadge status="missing" />, "pt-BR");

    expect(screen.getByText("Ausente")).toBeInTheDocument();
  });
});

describe("AtsBadge", () => {
  it.each([
    [86, "86 ATS · Strong", "text-success"],
    [85, "85 ATS · Strong", "text-success"],
    [84, "84 ATS · Good", "text-warning"],
    [70, "70 ATS · Good", "text-warning"],
    [69, "69 ATS · Needs work", "text-danger"],
    [0, "0 ATS · Needs work", "text-danger"],
  ])("labels %i as %s", (score, text, color) => {
    renderWithIntl(<AtsBadge score={score} />);

    const badge = screen.getByText(text);
    expect(badge).toHaveClass(color);
    hiddenIcon(badge);
  });

  it("is translated", () => {
    renderWithIntl(<AtsBadge score={90} />, "pt-BR");

    expect(screen.getByText("90 ATS · Forte")).toBeInTheDocument();
  });
});

describe("Stepper", () => {
  const steps = ["Upload", "Analyze", "Review"];

  it("marks only the current step", () => {
    renderWithIntl(<Stepper steps={steps} current={1} />);

    const current = screen
      .getAllByRole("listitem")
      .filter((item) => item.getAttribute("aria-current") === "step");
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent("Analyze");
  });

  it("numbers the steps", () => {
    renderWithIntl(<Stepper steps={steps} current={0} />);

    expect(
      screen.getAllByRole("listitem").map((item) => item.textContent),
    ).toEqual(["1Upload", "2Analyze", "3Review"]);
  });

  it("says where you are for the mobile layout", () => {
    renderWithIntl(<Stepper steps={steps} current={2} />);

    expect(screen.getByText("Step 3 of 3 · Review")).toBeInTheDocument();
  });

  it("tells screen readers which steps are completed", () => {
    renderWithIntl(<Stepper steps={steps} current={2} />);

    expect(
      screen.getAllByRole("listitem").map((item) => item.textContent),
    ).toEqual(["1UploadCompleted", "2AnalyzeCompleted", "3Review"]);
    expect(screen.getAllByText("Completed")[0]).toHaveClass("sr-only");
  });

  it.each([
    [5, "Step 3 of 3 · Review", "Review"],
    [-1, "Step 1 of 3 · Upload", "Upload"],
  ])("clamps current=%i into range", (current, text, marked) => {
    renderWithIntl(<Stepper steps={steps} current={current} />);

    expect(screen.getByText(text)).toBeInTheDocument();
    const currentItems = screen
      .getAllByRole("listitem")
      .filter((item) => item.getAttribute("aria-current") === "step");
    expect(currentItems).toHaveLength(1);
    expect(currentItems[0]).toHaveTextContent(marked);
  });

  it("is translated", () => {
    renderWithIntl(
      <Stepper steps={["Vaga", "Gerando", "Resultado"]} current={0} />,
      "pt-BR",
    );

    expect(screen.getByText("Etapa 1 de 3 · Vaga")).toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: "Etapa 1 de 3 · Vaga" }),
    ).toBeInTheDocument();
  });

  it("is a group named after the current step, focusable from code only", () => {
    renderWithIntl(<Stepper steps={steps} current={1} />);

    const group = screen.getByRole("group", { name: "Step 2 of 3 · Analyze" });
    expect(group).toHaveAttribute("tabindex", "-1");
  });

  it("keeps the desktop steps compact: short fixed connectors, no stretching", () => {
    renderWithIntl(<Stepper steps={steps} current={0} />);

    const items = screen.getAllByRole("listitem");
    for (const item of items) expect(item).not.toHaveClass("flex-1");
    const connectors = items
      .map((item) => item.querySelector('[aria-hidden="true"]'))
      .filter((connector) => connector !== null);
    expect(connectors).toHaveLength(2);
    for (const connector of connectors) {
      expect(connector).toHaveClass("w-8");
      expect(connector).not.toHaveClass("flex-1");
    }
  });

  it("translates the completed text", () => {
    renderWithIntl(
      <Stepper steps={["Vaga", "Gerando", "Resultado"]} current={1} />,
      "pt-BR",
    );

    expect(screen.getByText("Concluída")).toHaveClass("sr-only");
  });
});

describe("ProgressList", () => {
  const items = [
    { label: "Reading the job description", state: "done" as const },
    {
      label: "Matching your experience",
      detail: "Wound care, triage",
      state: "active" as const,
    },
    { label: "Scoring the CV", state: "pending" as const },
  ];

  it("announces changes politely", () => {
    renderWithIntl(<ProgressList items={items} percent={40} />);

    expect(screen.getByRole("list").closest("[aria-live]")).toHaveAttribute(
      "aria-live",
      "polite",
    );
  });

  it("shows each item with its state", () => {
    renderWithIntl(<ProgressList items={items} percent={40} />);

    const rows = screen.getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual([
      "DoneReading the job description",
      "In progressMatching your experienceWound care, triage",
      "PendingScoring the CV",
    ]);
  });

  it("reports the percentage", () => {
    renderWithIntl(<ProgressList items={items} percent={40} />);

    const bar = screen.getByRole("progressbar", { name: "Progress" });
    expect(bar).toHaveAttribute("aria-valuenow", "40");
    expect(screen.getByText("40%")).toBeInTheDocument();
  });

  it.each([
    [140, "100"],
    [-5, "0"],
    [33.4, "33"],
  ])("clamps and rounds %d to %s", (percent, shown) => {
    renderWithIntl(<ProgressList items={items} percent={percent} />);

    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      shown,
    );
    expect(screen.getByText(`${shown}%`)).toBeInTheDocument();
  });

  it("spins only when motion is allowed", () => {
    renderWithIntl(<ProgressList items={items} percent={40} />);

    const active = screen.getAllByRole("listitem")[1];
    const spinner = active?.querySelector("svg");
    expect(spinner).toHaveClass("motion-safe:animate-spin");
    expect(spinner).not.toHaveClass("animate-spin");
  });
});

describe("ConfirmDialog", () => {
  function renderDialog(onConfirm = vi.fn()) {
    renderWithIntl(
      <ConfirmDialog
        title="Delete “Wound care”?"
        description="Saved CVs are not affected."
        confirmLabel="Delete profile"
        onConfirm={onConfirm}
        triggerLabel="Delete profile"
      />,
    );
    return onConfirm;
  }

  async function open() {
    const trigger = screen.getByRole("button", { name: "Delete profile" });
    await userEvent.click(trigger);
    const dialog = screen.getByRole("dialog", {
      name: "Delete “Wound care”?",
    });
    return { trigger, dialog };
  }

  it("keeps a disabled trigger from opening the dialog", async () => {
    renderWithIntl(
      <ConfirmDialog
        title="Delete “Wound care”?"
        onConfirm={vi.fn()}
        triggerLabel="Delete profile"
        disabled
      />,
    );
    const trigger = screen.getByRole("button", { name: "Delete profile" });

    expect(trigger).toBeDisabled();
    await userEvent.click(trigger);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens on the trigger, named after the item", async () => {
    renderDialog();

    const { dialog } = await open();

    expect(dialog).toHaveAttribute("open");
    expect(dialog).toHaveAccessibleDescription("Saved CVs are not affected.");
    expect(
      within(dialog).getByRole("button", { name: "Cancel" }),
    ).toHaveFocus();
  });

  it("closes with Esc and returns focus to the trigger", async () => {
    const onConfirm = renderDialog();
    const { trigger, dialog } = await open();

    await userEvent.keyboard("{Escape}");

    expect(dialog).not.toHaveAttribute("open");
    expect(trigger).toHaveFocus();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("closes with Cancel and returns focus to the trigger", async () => {
    const onConfirm = renderDialog();
    const { trigger, dialog } = await open();

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Cancel" }),
    );

    expect(dialog).not.toHaveAttribute("open");
    expect(trigger).toHaveFocus();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("confirms, closes and returns focus to the trigger", async () => {
    const onConfirm = renderDialog();
    const { trigger, dialog } = await open();

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Delete profile" }),
    );

    expect(onConfirm).toHaveBeenCalledOnce();
    expect(dialog).not.toHaveAttribute("open");
    expect(trigger).toHaveFocus();
  });

  it("returns focus to the trigger even if a click did not focus it", () => {
    renderDialog();
    const trigger = screen.getByRole("button", { name: "Delete profile" });

    // Safari and Firefox on macOS do not focus a button on click.
    fireEvent.click(trigger);
    expect(trigger).not.toHaveFocus();
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: "Escape",
    });

    expect(trigger).toHaveFocus();
  });

  it("takes rich trigger content and a trigger class", () => {
    renderWithIntl(
      <ConfirmDialog
        title="Delete “Wound care”?"
        onConfirm={vi.fn()}
        triggerClassName="w-full"
        triggerLabel={
          <>
            <svg aria-hidden="true" />
            Delete profile
          </>
        }
      />,
    );

    const trigger = screen.getByRole("button", { name: "Delete profile" });
    expect(trigger).toHaveClass("w-full", "bg-danger");
    expect(trigger.querySelector("svg")).not.toBeNull();
  });

  it("styles the trigger as a danger button by default", () => {
    renderDialog();

    expect(screen.getByRole("button", { name: "Delete profile" })).toHaveClass(
      "bg-danger",
    );
  });

  it("falls back to translated button labels", async () => {
    renderWithIntl(
      <ConfirmDialog
        title="Excluir “Curativos”?"
        onConfirm={vi.fn()}
        triggerLabel="Excluir"
      />,
      "pt-BR",
    );

    await userEvent.click(screen.getByRole("button", { name: "Excluir" }));
    const dialog = screen.getByRole("dialog");

    expect(
      within(dialog).getByRole("button", { name: "Cancelar" }),
    ).toBeVisible();
    expect(
      within(dialog).getByRole("button", { name: "Confirmar" }),
    ).toBeVisible();
  });
});

describe.each([
  ["TextField", TextField, "textbox"],
  ["TextArea", TextArea, "textbox"],
  ["SelectField", SelectField, "combobox"],
] as const)("%s", (_name, Field, role) => {
  const options =
    role === "combobox" ? <option value="">Choose one</option> : undefined;

  it("is labelled and uses 16 px text with the border token", () => {
    renderWithIntl(<Field label="Profile name">{options}</Field>);

    const control = screen.getByRole(role, { name: "Profile name" });
    expect(control).toHaveClass("text-body", "border-border");
    expect(control).not.toHaveAttribute("aria-invalid");
  });

  it("describes the control with its hint", () => {
    renderWithIntl(
      <Field label="Profile name" hint="Helps you tell profiles apart.">
        {options}
      </Field>,
    );

    expect(screen.getByRole(role)).toHaveAccessibleDescription(
      "Helps you tell profiles apart.",
    );
  });

  it("announces the error through aria-describedby, with an icon", () => {
    renderWithIntl(
      <Field
        label="Profile name"
        hint="Helps you tell profiles apart."
        error="Enter a profile name."
      >
        {options}
      </Field>,
    );

    const control = screen.getByRole(role);
    expect(control).toHaveAttribute("aria-invalid", "true");
    expect(control).toHaveAccessibleDescription(
      "Helps you tell profiles apart. Enter a profile name.",
    );
    hiddenIcon(screen.getByText("Enter a profile name."));
  });
});

describe("Chip", () => {
  it.each(["React", "Wound care"])(
    "names its remove button after %s",
    async (label) => {
      const onRemove = vi.fn();
      renderWithIntl(<Chip label={label} onRemove={onRemove} />);

      await userEvent.click(
        screen.getByRole("button", { name: `Remove ${label}` }),
      );

      expect(onRemove).toHaveBeenCalledOnce();
    },
  );

  it("is a plain tag without onRemove", () => {
    renderWithIntl(<Chip label="Triage" />);

    expect(screen.getByText("Triage")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("is translated", () => {
    renderWithIntl(<Chip label="Curativos" onRemove={vi.fn()} />, "pt-BR");

    expect(
      screen.getByRole("button", { name: "Remover Curativos" }),
    ).toBeInTheDocument();
  });
});
