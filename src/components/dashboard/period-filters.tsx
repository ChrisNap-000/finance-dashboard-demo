"use client";

import type { MultiMonthPeriod, Period } from "@/types/filters";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MultiSelect } from "@/components/ui/multi-select";
import { MONTH_NAMES } from "@/config/constants";

function YearCell({
  year,
  options,
  onChange,
}: {
  year: number;
  options: number[];
  onChange: (year: number) => void;
}) {
  return (
    <div>
      <label className="mb-1 block text-xs text-muted-foreground">Year</label>
      <Select value={String(year)} onValueChange={(v) => onChange(Number(v))}>
        <SelectTrigger className="w-full text-sm">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((y) => (
            <SelectItem key={y} value={String(y)}>
              {y}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

// null means every day
function DayCell({
  dayCount,
  days,
  onChange,
}: {
  dayCount: number;
  days: number[] | null;
  onChange: (days: number[] | null) => void;
}) {
  const dayOptions = Array.from({ length: dayCount }, (_, i) => String(i + 1));
  return (
    <div>
      <label className="mb-1 block text-xs text-muted-foreground">Day</label>
      <MultiSelect
        label="Days"
        options={dayOptions}
        selected={days ? days.map(String) : dayOptions}
        onChange={(sel) =>
          onChange(
            sel.length === dayOptions.length
              ? null
              : sel.map(Number).sort((a, b) => a - b)
          )
        }
      />
    </div>
  );
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

interface PeriodFiltersProps {
  period: Period;
  yearOptions: number[];
  monthOptions: number[];
  onChange: (period: Period) => void;
}

// Year, Month and Day cells for a filter grid. Year and month pick one
// value; day picks any number of days in that month (e.g. a weekend).
export function PeriodFilters({
  period,
  yearOptions,
  monthOptions,
  onChange,
}: PeriodFiltersProps) {
  const { year, month, days } = period;

  return (
    <>
      <YearCell
        year={year}
        options={yearOptions}
        onChange={(y) => onChange({ year: y, month, days: null })}
      />

      <div>
        <label className="mb-1 block text-xs text-muted-foreground">Month</label>
        <Select
          value={String(month)}
          onValueChange={(v) => onChange({ year, month: Number(v), days: null })}
        >
          <SelectTrigger className="w-full text-sm">
            <SelectValue>{(v: string) => MONTH_NAMES[Number(v) - 1]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {monthOptions.map((m) => (
              <SelectItem key={m} value={String(m)}>
                {MONTH_NAMES[m - 1]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <DayCell
        dayCount={daysInMonth(year, month)}
        days={days}
        onChange={(d) => onChange({ year, month, days: d })}
      />
    </>
  );
}

interface MultiMonthPeriodFiltersProps {
  period: MultiMonthPeriod;
  yearOptions: number[];
  monthOptions: number[];
  onChange: (period: MultiMonthPeriod) => void;
}

// Same as PeriodFilters, but any number of months. The chosen days apply
// to each selected month.
export function MultiMonthPeriodFilters({
  period,
  yearOptions,
  monthOptions,
  onChange,
}: MultiMonthPeriodFiltersProps) {
  const { year, months, days } = period;
  const monthNames = monthOptions.map((m) => MONTH_NAMES[m - 1]);
  // Offer every day any selected month has (no months selected means all)
  const dayCount = Math.max(
    ...(months.length > 0 ? months : monthOptions).map((m) => daysInMonth(year, m)),
    0
  );

  return (
    <>
      <YearCell
        year={year}
        options={yearOptions}
        onChange={(y) => onChange({ year: y, months, days: null })}
      />

      <div>
        <label className="mb-1 block text-xs text-muted-foreground">Month</label>
        <MultiSelect
          label="Months"
          options={monthNames}
          selected={months.map((m) => MONTH_NAMES[m - 1])}
          onChange={(sel) =>
            onChange({
              year,
              months: sel
                .map((name) => (MONTH_NAMES as readonly string[]).indexOf(name) + 1)
                .sort((a, b) => a - b),
              days: null,
            })
          }
        />
      </div>

      <DayCell
        dayCount={dayCount}
        days={days}
        onChange={(d) => onChange({ year, months, days: d })}
      />
    </>
  );
}
