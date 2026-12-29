// ABOUTME: Tests the easy-win lane's keyboard triage map — which key press means which action.
// ABOUTME: Guards metered research against browser shortcuts such as Ctrl/Cmd+R.
import { describe, it, expect } from "vitest";
import { triageAction } from "../../src/app/queue/triage-keys";

const press = (key: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean; repeat: boolean }> = {}) => ({
  key, ctrlKey: false, metaKey: false, altKey: false, repeat: false, ...mods,
});

describe("triageAction", () => {
  it("maps the documented keys on a focused row", () => {
    expect(triageAction(press("ArrowDown"), "row")).toBe("next");
    expect(triageAction(press("j"), "row")).toBe("next");
    expect(triageAction(press("ArrowUp"), "row")).toBe("previous");
    expect(triageAction(press("k"), "row")).toBe("previous");
    expect(triageAction(press(" "), "row")).toBe("toggle");
    expect(triageAction(press("Enter"), "row")).toBe("toggle");
    expect(triageAction(press("r"), "row")).toBe("research");
    expect(triageAction(press("R"), "row")).toBe("research");
    expect(triageAction(press("x"), "row")).toBeNull();
  });

  it.each(["ctrlKey", "metaKey", "altKey"] as const)("leaves %s combinations to the browser", (mod) => {
    for (const key of ["r", "R", "ArrowDown", "k", "Enter", " "]) {
      expect(triageAction(press(key, { [mod]: true }), "row")).toBeNull();
    }
  });

  it("does not fire research or toggle again while the key is held down", () => {
    expect(triageAction(press("r", { repeat: true }), "row")).toBeNull();
    expect(triageAction(press(" ", { repeat: true }), "row")).toBeNull();
    expect(triageAction(press("ArrowDown", { repeat: true }), "row")).toBe("next");
  });

  it("keeps move and research working from a row's checkbox, which toggles itself natively", () => {
    expect(triageAction(press("ArrowDown"), "checkbox")).toBe("next");
    expect(triageAction(press("ArrowUp"), "checkbox")).toBe("previous");
    expect(triageAction(press("r"), "checkbox")).toBe("research");
    expect(triageAction(press(" "), "checkbox")).toBeNull();
    expect(triageAction(press("Enter"), "checkbox")).toBeNull();
  });

  it("leaves every key alone on links and buttons", () => {
    for (const key of ["Enter", " ", "r", "ArrowDown"]) expect(triageAction(press(key), "control")).toBeNull();
  });
});
