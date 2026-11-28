import { fireEvent, render, screen } from "@testing-library/react";
import type { EinpillMedication } from "~/api/types";
import i18n from "~/i18n";
import { todayInputValue } from "./format";
import { PackageList } from "./PackageList";

const mocks = vi.hoisted(() => ({
  add: vi.fn(),
  patch: vi.fn(),
  del: vi.fn(),
}));

vi.mock("~/api/hooks", () => ({
  useEinpillAddPackage: () => ({ mutate: mocks.add, isPending: false, error: null }),
  useEinpillPatchPackage: () => ({ mutate: mocks.patch, isPending: false, error: null }),
  useEinpillDeletePackage: () => ({ mutate: mocks.del, isPending: false, error: null }),
}));

function medication(packages: EinpillMedication["packages"]): EinpillMedication {
  return {
    id: "med",
    name: "Medication",
    pillsPerPackage: 10,
    dailyUsage: 1,
    intervalDays: 1,
    archived: false,
    revisions: [],
    packages,
    projection: {
      state: "active",
      currentPackageId: null,
      currentStartedDate: null,
      currentRemainingPills: 0,
      sparePackages: 0,
      totalRemainingPills: 0,
      remainingDays: 0,
      runoutDate: null,
    },
  };
}

describe("PackageList", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
    mocks.add.mockReset();
    mocks.patch.mockReset();
    mocks.del.mockReset();
  });

  it("submits an optional remaining amount with a new package", () => {
    render(<PackageList medication={medication([])} />);
    fireEvent.change(screen.getByLabelText("Remaining pills"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Add package" }));
    expect(mocks.add).toHaveBeenCalledWith({
      id: "med",
      addedDate: todayInputValue(),
      remainingPills: 4,
    });
  });

  it("auto-dates an edited remaining amount to today and still allows changing the date", () => {
    render(
      <PackageList
        medication={medication([{ id: "pkg", addedDate: "2020-01-01", remainingPills: 4 }])}
      />,
    );
    const remainingInputs = screen.getAllByLabelText("Remaining pills");
    const rowRemaining = remainingInputs[1];
    if (!rowRemaining) throw new Error("package remaining input not found");
    fireEvent.change(rowRemaining, { target: { value: "5" } });

    const dateInputs = screen.getAllByLabelText("Added on");
    const rowDate = dateInputs[1];
    if (!rowDate) throw new Error("package date input not found");
    expect(rowDate).toHaveValue(todayInputValue());

    fireEvent.change(rowDate, { target: { value: "2020-01-02" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(mocks.patch).toHaveBeenCalledWith({
      id: "pkg",
      addedDate: "2020-01-02",
      remainingPills: 5,
    });
  });
});
