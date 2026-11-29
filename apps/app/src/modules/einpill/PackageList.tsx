import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "~/api/client";
import {
  useEinpillAddPackage,
  useEinpillDeletePackage,
  useEinpillPatchPackage,
  useEinpillPausePackage,
  useEinpillResumePackage,
} from "~/api/hooks";
import type { EinpillMedication, EinpillPackage } from "~/api/types";
import { todayInputValue } from "./format";

const statusOf = (e: unknown) => (e instanceof ApiError ? e.status : "?");

function remainingInput(value: string) {
  const trimmed = value.trim();
  if (trimmed === "") return { value: null, valid: true };
  const parsed = Number(trimmed);
  return {
    value: parsed,
    valid: Number.isInteger(parsed) && parsed > 0,
  };
}

function PackageRow({ pkg, current }: { pkg: EinpillPackage; current: boolean }) {
  const { t } = useTranslation();
  const patch = useEinpillPatchPackage();
  const del = useEinpillDeletePackage();
  const pause = useEinpillPausePackage();
  const resume = useEinpillResumePackage();
  const [date, setDate] = useState(pkg.addedDate);
  const initialRemaining = pkg.remainingPills?.toString() ?? "";
  const [remaining, setRemaining] = useState(initialRemaining);
  const [remainingAutoDated, setRemainingAutoDated] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const today = todayInputValue();
  const paused = pkg.pauses.some((p) => p.endDate === null);
  const error = patch.error ?? del.error ?? pause.error ?? resume.error;
  const remainingState = remainingInput(remaining);
  const unchanged = date === pkg.addedDate && remainingState.value === (pkg.remainingPills ?? null);
  const invalid = !date || date > today || !remainingState.valid || unchanged;

  const changeRemaining = (value: string) => {
    setRemaining(value);
    if (!remainingAutoDated && value !== initialRemaining) {
      setDate(today);
      setRemainingAutoDated(true);
    }
  };

  return (
    <tr>
      <td>
        <Input
          type="date"
          value={date}
          max={today}
          onChange={(e) => setDate(e.target.value)}
          aria-label={t("modules.einpill.addedDate")}
        />
      </td>
      <td>
        <Input
          type="number"
          min={1}
          step={1}
          value={remaining}
          placeholder={t("modules.einpill.fullPackage")}
          onChange={(e) => changeRemaining(e.target.value)}
          aria-label={t("modules.einpill.remainingPills")}
        />
        {!remainingState.valid && (
          <div className="alert alert--danger">{t("modules.einpill.packageValidation")}</div>
        )}
        {paused && <div className="muted">{t("modules.einpill.paused")}</div>}
      </td>
      <td>
        <span className="row">
          <Button
            type="button"
            variant="outlined"
            size="sm"
            disabled={patch.isPending || invalid}
            onClick={() =>
              patch.mutate({
                id: pkg.id,
                addedDate: date,
                remainingPills: remainingState.value,
              })
            }
          >
            {t("modules.einpill.save")}
          </Button>
          {paused ? (
            <Button
              type="button"
              variant="outlined"
              size="sm"
              disabled={resume.isPending}
              onClick={() => resume.mutate(pkg.id)}
            >
              {t("modules.einpill.resume")}
            </Button>
          ) : (
            current && (
              <Button
                type="button"
                variant="outlined"
                size="sm"
                disabled={pause.isPending}
                onClick={() => pause.mutate(pkg.id)}
              >
                {t("modules.einpill.pause")}
              </Button>
            )
          )}
          {confirm ? (
            <>
              <Button
                type="button"
                variant="filled"
                size="sm"
                className="bg-destructive text-destructive-foreground shadow-xs hover:bg-destructive/90"
                disabled={del.isPending}
                onClick={() => del.mutate(pkg.id)}
              >
                {t("modules.einpill.confirmDelete")}
              </Button>
              <Button type="button" variant="text" size="sm" onClick={() => setConfirm(false)}>
                {t("modules.einpill.cancel")}
              </Button>
            </>
          ) : (
            <Button type="button" variant="text" size="sm" onClick={() => setConfirm(true)}>
              {t("modules.einpill.deletePackage")}
            </Button>
          )}
        </span>
        {error && (
          <div className="alert alert--danger">
            {t("modules.einpill.actionError", { status: statusOf(error) })}
          </div>
        )}
      </td>
    </tr>
  );
}

export function PackageList({ medication }: { medication: EinpillMedication }) {
  const { t } = useTranslation();
  const add = useEinpillAddPackage();
  const [date, setDate] = useState(todayInputValue());
  const [remaining, setRemaining] = useState("");
  const today = todayInputValue();
  const error = add.error;
  const remainingState = remainingInput(remaining);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!date || date > today || !remainingState.valid) return;
    add.mutate({
      id: medication.id,
      addedDate: date,
      remainingPills: remainingState.value,
    });
  };

  return (
    <section className="stack">
      <h3>{t("modules.einpill.packageTitle")}</h3>
      <form className="row" onSubmit={submit}>
        <Label>
          {t("modules.einpill.addedDate")}
          <Input
            type="date"
            value={date}
            max={today}
            onChange={(e) => setDate(e.target.value)}
            required
          />
        </Label>
        <Label>
          {t("modules.einpill.remainingPills")}
          <Input
            type="number"
            min={1}
            step={1}
            value={remaining}
            placeholder={t("modules.einpill.fullPackage")}
            onChange={(e) => setRemaining(e.target.value)}
          />
        </Label>
        <Button
          type="submit"
          variant="outlined"
          disabled={add.isPending || !date || date > today || !remainingState.valid}
        >
          {t("modules.einpill.addPackage")}
        </Button>
      </form>
      {!remainingState.valid && (
        <div className="alert alert--danger">{t("modules.einpill.packageValidation")}</div>
      )}
      {error && (
        <div className="alert alert--danger">
          {t("modules.einpill.actionError", { status: statusOf(error) })}
        </div>
      )}
      {medication.packages.length === 0 ? (
        <p className="muted">{t("modules.einpill.packageEmpty")}</p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">{t("modules.einpill.addedDate")}</th>
                <th scope="col">{t("modules.einpill.remainingPills")}</th>
                <th scope="col">
                  <span className="sr-only">{t("modules.einpill.actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {medication.packages.map((pkg) => (
                <PackageRow
                  key={`${pkg.id}-${pkg.addedDate}-${pkg.remainingPills ?? "full"}`}
                  pkg={pkg}
                  current={medication.projection.currentPackageId === pkg.id}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
