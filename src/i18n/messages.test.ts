import { describe, expect, it } from "vitest";

import { ERROR_CODES } from "@/core/errors";

import en from "../../messages/en.json";
import ptBR from "../../messages/pt-BR.json";

/** Every leaf key path of a messages object, e.g. "nav.profiles". */
function keyPaths(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null) return [prefix];
  return Object.entries(value).flatMap(([key, child]) =>
    keyPaths(child, prefix ? `${prefix}.${key}` : key),
  );
}

describe("messages", () => {
  it("pt-BR has exactly the keys of en", () => {
    expect(keyPaths(ptBR).sort()).toEqual(keyPaths(en).sort());
  });

  it.each(ERROR_CODES)("has a message for the %s error code", (code) => {
    expect(en.errors[code]).toMatch(/\S/);
    expect(ptBR.errors[code]).toMatch(/\S/);
  });

  it("uses the reviewed pt-BR wording", () => {
    expect(ptBR.upload.nameHint).toBe(
      "Ajuda a diferenciar os perfis, ex.: Enfermagem ou Frontend.",
    );
    expect(ptBR.errors.invalid_input).toBe(
      "Algo na solicitação está faltando ou é inválido. Confira e tente de novo.",
    );
    expect(ptBR.errors.check_failed).toContain(
      "verificação de fidelidade ao perfil",
    );
  });

  it("asks for a year in the valid range in the date message", () => {
    expect(en.validation.date).toContain("1900 to 2100");
    expect(ptBR.validation.date).toContain("1900 a 2100");
  });

  it("has no message for a code that does not exist", () => {
    expect(Object.keys(en.errors).sort()).toEqual([...ERROR_CODES].sort());
  });
});
