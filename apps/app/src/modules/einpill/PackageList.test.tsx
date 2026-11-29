import { fireEvent, render, screen } from "@testing-library/react";
import type { EinpillMedication } from "~/api/types";
import i18n from "~/i18n";
import { todayInputValue } from "./format";
import { PackageList } from "./PackageList";

const mocks = vi.hoisted(() => ({
  add: vi.fn(),
  patch: vi.fn(),
  del: vi.fn(),
  pause: vi.fn(),
  resume: vi.fn(),
}));

vi.mock("~/api/hooks", () => ({
  useEinpillAddPackage: () => ({ mutate: mocks.add, isPending: false, error: null }),
  useEinpillPatchPackage: () => ({ mutate: mocks.patch, isPending: false, error: null }),
  useEinpillDeletePackage: () => ({ mutate: mocks.del, isPending: false, error: null }),
  useEinpillPausePackage: () => ({ mutate: mocks.pause, isPending: false, error: null }),
  useEinpillResumePackage: () => ({ mutate: mocks.resume, isPending: false, error: null }),
}));

function medication(
  packages: EinpillMedication["packages"],
  projection: Partial<EinpillMedication["projection"]> = {},
): EinpillMedication {
  return {
    id: "med",
    name: "Medication",
    pillsPerPackage: 10,
    dailyUsage: 1,
    intervalDays: 1,
    cycleDays: null,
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
      ...projection,
    },
  };
}

describe("PackageList", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
    mocks.add.mockReset();
    mocks.patch.mockReset();
    mocks.del.mockReset();
    mocks.pause.mockReset();
    mocks.resume.mockReset();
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
        medication={medication([
          { id: "pkg", addedDate: "2020-01-01", remainingPills: 4, pauses: [] },
        ])}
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

  it("offers pause only on the current package and resume while paused", () => {
    const { rerender } = render(
      <PackageList
        medication={medication(
          [
            { id: "current", addedDate: "2020-01-01", remainingPills: null, pauses: [] },
            { id: "spare", addedDate: "2020-01-02", remainingPills: null, pauses: [] },
          ],
          { currentPackageId: "current" },
        )}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(mocks.pause).toHaveBeenCalledWith("current");
    expect(screen.getAllByRole("button", { name: "Pause" })).toHaveLength(1);

    rerender(
      <PackageList
        medication={medication(
          [
            {
              id: "current",
              addedDate: "2020-01-01",
              remainingPills: null,
              pauses: [{ id: "p1", startDate: todayInputValue(), endDate: null }],
            },
          ],
          { state: "paused", currentPackageId: "current" },
        )}
      />,
    );
    expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    expect(mocks.resume).toHaveBeenCalledWith("current");
    expect(screen.getByText("paused")).toBeTruthy();
  });
});
