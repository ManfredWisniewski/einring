import { fireEvent, render, screen, within } from "@testing-library/react";
import type { EinpillMedication } from "~/api/types";
import i18n from "~/i18n";
import { EinpillPage } from "./EinpillPage";

const mocks = vi.hoisted(() => ({ useMedications: vi.fn(), create: vi.fn() }));

vi.mock("~/api/hooks", () => ({
  useEinpillMedications: mocks.useMedications,
  useEinpillCreateMedication: () => ({ mutate: mocks.create, isPending: false, error: null }),
  useEinpillDeleteMedication: () => ({ mutate: vi.fn(), isPending: false, error: null }),
  useEinpillPatchMedication: () => ({ mutate: vi.fn(), isPending: false, error: null }),
  useEinpillPutRevision: () => ({ mutate: vi.fn(), isPending: false, error: null }),
  useEinpillAddPackage: () => ({ mutate: vi.fn(), isPending: false, error: null }),
  useEinpillDeletePackage: () => ({ mutate: vi.fn(), isPending: false, error: null }),
  useEinpillPatchPackage: () => ({ mutate: vi.fn(), isPending: false, error: null }),
  useEinpillPausePackage: () => ({ mutate: vi.fn(), isPending: false, error: null }),
  useEinpillResumePackage: () => ({ mutate: vi.fn(), isPending: false, error: null }),
}));

function medication(input: Partial<EinpillMedication>): EinpillMedication {
  const projection: EinpillMedication["projection"] = {
    state: "untracked",
    currentPackageId: null,
    currentStartedDate: null,
    currentRemainingPills: 0,
    sparePackages: 0,
    totalRemainingPills: 0,
    remainingDays: 0,
    runoutDate: null,
  };
  return {
    id: input.id ?? "id",
    name: input.name ?? "Medication",
    pillsPerPackage: input.pillsPerPackage ?? 10,
    dailyUsage: input.dailyUsage ?? 1,
    intervalDays: input.intervalDays ?? 1,
    archived: input.archived ?? false,
    cycleDays: input.cycleDays ?? null,
    revisions: input.revisions ?? [],
    packages: input.packages ?? [],
    projection: input.projection ?? projection,
  };
}

const rows = [
  medication({
    id: "early",
    name: "Early",
    dailyUsage: 1.5,
    projection: {
      state: "active",
      currentPackageId: "pkg-1",
      currentStartedDate: "2026-01-01",
      currentRemainingPills: 3.5,
      sparePackages: 2,
      totalRemainingPills: 23.5,
      remainingDays: 12,
      runoutDate: "2026-01-13",
    },
  }),
  medication({
    id: "empty",
    name: "NoPackage",
    projection: {
      state: "untracked",
      currentPackageId: null,
      currentStartedDate: null,
      currentRemainingPills: 0,
      sparePackages: 0,
      totalRemainingPills: 0,
      remainingDays: 0,
      runoutDate: null,
    },
  }),
  medication({
    id: "out",
    name: "Out",
    projection: {
      state: "exhausted",
      currentPackageId: null,
      currentStartedDate: null,
      currentRemainingPills: 0,
      sparePackages: 0,
      totalRemainingPills: 0,
      remainingDays: 0,
      runoutDate: "2026-01-01",
    },
  }),
  medication({ id: "archived", name: "Archived", archived: true }),
];

function setMedications(result: unknown) {
  mocks.useMedications.mockReturnValue(result);
}

describe("EinpillPage", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
    mocks.useMedications.mockReset();
    mocks.create.mockReset();
  });

  it("renders the required table columns, server order and explicit stock states", () => {
    setMedications({
      data: { medications: rows },
      isPending: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });
    const { container } = render(<EinpillPage />);

    for (const column of [
      "Name",
      "Per day",
      "Interval",
      "Pills per package",
      "Current since",
      "Available",
      "Spares",
      "Run-out date",
      "Remaining time",
    ]) {
      expect(screen.getByRole("columnheader", { name: column })).toBeInTheDocument();
    }
    const rowOrder = [...container.querySelectorAll("tbody tr")].map((tr) =>
      tr.querySelector("td button")?.textContent?.trim(),
    );
    expect(rowOrder).toEqual(["Early", "NoPackage", "Out", "Archived"]);
    expect(screen.getByText("3.5")).toBeInTheDocument();
    expect(screen.getByText("12 days")).toBeInTheDocument();
    expect(screen.getAllByText(/no package recorded/)).toHaveLength(2);
    expect(screen.getByText(/exhausted/)).toBeInTheDocument();
    expect(screen.getByText("archived")).toBeInTheDocument();
  });

  it("renders loading and empty states", () => {
    setMedications({
      data: undefined,
      isPending: true,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });
    const loading = render(<EinpillPage />);
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    loading.unmount();

    setMedications({
      data: { medications: [] },
      isPending: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });
    render(<EinpillPage />);
    expect(screen.getByText("No medications yet.")).toBeInTheDocument();
  });

  it("shows validation when an edited medication name contains only whitespace", () => {
    setMedications({
      data: { medications: [medication({ id: "name-check", name: "Medication" })] },
      isPending: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });
    render(<EinpillPage />);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const name = screen.getByRole("textbox", { name: "Name" });
    fireEvent.change(name, { target: { value: "   " } });
    const form = name.closest("form");
    if (!form) throw new Error("medication name form not found");
    fireEvent.submit(form);
    expect(screen.getByText("Enter a name from 1 to 120 characters.")).toBeInTheDocument();
  });

  it("opens the created medication's edit session and closes the previous one", () => {
    const existing = medication({ id: "existing", name: "Existing" });
    const created = medication({ id: "created", name: "Created" });
    setMedications({
      data: { medications: [existing, created] },
      isPending: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });
    mocks.create.mockImplementation(
      (
        _input: unknown,
        options: { onSuccess: (response: { medication: EinpillMedication }) => void },
      ) => options.onSuccess({ medication: created }),
    );
    render(<EinpillPage />);

    const editButton = screen.getAllByRole("button", { name: "Edit" })[0];
    if (!editButton) throw new Error("medication edit button not found");
    fireEvent.click(editButton);
    expect(screen.getByDisplayValue("Existing")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Add medication" }));
    const createForm = screen.getByRole("heading", { name: "Add medication" }).closest("form");
    if (!createForm) throw new Error("medication create form not found");
    fireEvent.change(within(createForm).getByRole("textbox", { name: "Name" }), {
      target: { value: "Created" },
    });
    fireEvent.submit(createForm);

    expect(mocks.create).toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: "Add medication" })).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue("Existing")).not.toBeInTheDocument();
    expect(screen.getByDisplayValue("Created")).toBeInTheDocument();
    expect(
      screen.getAllByRole("heading", { name: "Dosage or package-format change" }),
    ).toHaveLength(1);
  });
});
