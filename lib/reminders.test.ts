import { describe, expect, it } from "vitest";

import {
  bucketFor,
  describeDue,
  describeInterval,
  isDue,
  ODOMETER_TOLERANCE_KM,
  reminderMessage,
  reminderWhatsAppUrl,
  suggestReminders,
  type MatchableRule,
} from "@/lib/reminders";

/** The three rules the system ships with. */
const RULES: MatchableRule[] = [
  {
    id: "r1",
    matchText: "oil",
    label: "Engine oil change",
    type: "service",
    intervalKm: 5000,
    intervalMonths: 6,
  },
  {
    id: "r2",
    matchText: "filter",
    label: "Filter change",
    type: "service",
    intervalKm: 10000,
    intervalMonths: 12,
  },
  {
    id: "r3",
    matchText: "brake",
    label: "Brake check",
    type: "inspection",
    intervalKm: 15000,
    intervalMonths: 12,
  },
];

describe("suggestReminders", () => {
  it("offers an oil change at +5,000 km or +6 months", () => {
    const [suggestion, ...rest] = suggestReminders({
      descriptions: ["Engine oil change 5W30"],
      rules: RULES,
      deliveredOn: "2026-08-27",
      odometerKm: 48_000,
    });

    expect(rest).toHaveLength(0);
    expect(suggestion).toMatchObject({
      label: "Engine oil change",
      dueDate: "2027-02-27",
      dueOdometer: 53_000,
    });
  });

  it("matches case-insensitively anywhere in the description", () => {
    const labels = suggestReminders({
      descriptions: ["REPLACED OIL FILTER"],
      rules: RULES,
      deliveredOn: "2026-08-27",
      odometerKm: 10_000,
    }).map((s) => s.label);

    expect(labels).toEqual(["Engine oil change", "Filter change"]);
  });

  it("raises one reminder per rule, not one per matching line", () => {
    const suggestions = suggestReminders({
      // Three lines all mentioning oil; the customer needs telling once.
      descriptions: ["Engine oil", "Oil filter", "OIL CHANGE"],
      rules: [RULES[0]!],
      deliveredOn: "2026-08-27",
      odometerKm: 10_000,
    });

    expect(suggestions).toHaveLength(1);
  });

  it("still raises a date reminder when the job card has no odometer", () => {
    const [suggestion] = suggestReminders({
      descriptions: ["Engine oil change"],
      rules: RULES,
      deliveredOn: "2026-08-27",
      odometerKm: null,
    });

    expect(suggestion?.dueDate).toBe("2027-02-27");
    expect(suggestion?.dueOdometer).toBeNull();
  });

  it("drops a km-only rule when there is no odometer to count from", () => {
    // Otherwise this produces a row with neither target, which the
    // database check constraint refuses.
    const suggestions = suggestReminders({
      descriptions: ["Tyre rotation"],
      rules: [
        {
          matchText: "tyre",
          label: "Tyre rotation",
          type: "service",
          intervalKm: 10_000,
          intervalMonths: null,
        },
      ],
      deliveredOn: "2026-08-27",
      odometerKm: null,
    });

    expect(suggestions).toEqual([]);
  });

  it("suggests nothing for a job that matches no rule", () => {
    expect(
      suggestReminders({
        descriptions: ["Headlight bulb", "Wiper blades"],
        rules: RULES,
        deliveredOn: "2026-08-27",
        odometerKm: 20_000,
      }),
    ).toEqual([]);
  });

  it("clamps a month interval that would land on a missing day", () => {
    const [suggestion] = suggestReminders({
      descriptions: ["Oil"],
      rules: [
        { matchText: "oil", label: "Oil", type: "service", intervalKm: null, intervalMonths: 1 },
      ],
      // 31 January + 1 month has no 31st to land on.
      deliveredOn: "2026-01-31",
      odometerKm: null,
    });

    expect(suggestion?.dueDate).toBe("2026-02-28");
  });
});

describe("isDue", () => {
  const at = (today: string, km: number | null) => ({
    today,
    latestOdometerKm: km,
  });

  it("is due once the date has passed, even if the car never came back", () => {
    // The odometer only moves when the car visits, so a car that has
    // vanished can only ever trigger on date. That is the case most worth
    // catching.
    expect(
      isDue({ dueDate: "2026-08-01", dueOdometer: 90_000 }, at("2026-08-27", 40_000)),
    ).toBe(true);
  });

  it("is due on the date itself, not the day after", () => {
    expect(isDue({ dueDate: "2026-08-27", dueOdometer: null }, at("2026-08-27", null))).toBe(true);
    expect(isDue({ dueDate: "2026-08-28", dueOdometer: null }, at("2026-08-27", null))).toBe(false);
  });

  it("is due when the latest odometer is within 500 km of the target", () => {
    expect(isDue({ dueDate: null, dueOdometer: 53_000 }, at("2026-08-27", 52_500))).toBe(true);
    expect(isDue({ dueDate: null, dueOdometer: 53_000 }, at("2026-08-27", 52_499))).toBe(false);
    expect(ODOMETER_TOLERANCE_KM).toBe(500);
  });

  it("is due once the odometer is past the target", () => {
    expect(isDue({ dueDate: null, dueOdometer: 53_000 }, at("2026-08-27", 61_000))).toBe(true);
  });

  it("needs only one of the two targets to be reached", () => {
    // Distance reached long before the date — a taxi doing 3,000 km a month.
    expect(
      isDue({ dueDate: "2027-02-27", dueOdometer: 53_000 }, at("2026-10-01", 53_200)),
    ).toBe(true);
  });

  it("ignores an odometer target when no reading exists", () => {
    expect(isDue({ dueDate: null, dueOdometer: 53_000 }, at("2026-08-27", null))).toBe(false);
  });
});

describe("bucketFor", () => {
  const ctx = (today: string, km: number | null = null) => ({
    today,
    latestOdometerKm: km,
  });

  it("puts a past date in Overdue", () => {
    expect(bucketFor({ dueDate: "2026-08-01", dueOdometer: null }, ctx("2026-08-27"))).toBe(
      "overdue",
    );
  });

  it("puts today and the rest of this month in Due", () => {
    expect(bucketFor({ dueDate: "2026-08-27", dueOdometer: null }, ctx("2026-08-27"))).toBe("due");
    expect(bucketFor({ dueDate: "2026-08-31", dueOdometer: null }, ctx("2026-08-27"))).toBe("due");
  });

  it("puts next month in Upcoming", () => {
    expect(bucketFor({ dueDate: "2026-09-01", dueOdometer: null }, ctx("2026-08-27"))).toBe(
      "upcoming",
    );
  });

  it("puts an odometer-only reminder that has been reached in Due, not Upcoming", () => {
    // There is no date to sort it by and it is due now.
    expect(bucketFor({ dueDate: null, dueOdometer: 53_000 }, ctx("2026-08-27", 53_400))).toBe(
      "due",
    );
  });

  it("counts a far-off date as Due when the distance is already reached", () => {
    expect(
      bucketFor({ dueDate: "2027-02-27", dueOdometer: 53_000 }, ctx("2026-08-27", 53_100)),
    ).toBe("due");
  });
});

describe("describeDue", () => {
  it("reads naturally either side of the date", () => {
    expect(describeDue({ dueDate: "2026-08-27", dueOdometer: null }, "2026-08-27")).toBe(
      "due today",
    );
    expect(describeDue({ dueDate: "2026-08-28", dueOdometer: null }, "2026-08-27")).toBe(
      "due tomorrow",
    );
    expect(describeDue({ dueDate: "2026-09-08", dueOdometer: null }, "2026-08-27")).toBe(
      "due in 12 days",
    );
    expect(describeDue({ dueDate: "2026-08-26", dueOdometer: null }, "2026-08-27")).toBe(
      "1 day overdue",
    );
    expect(describeDue({ dueDate: "2026-08-24", dueOdometer: null }, "2026-08-27")).toBe(
      "3 days overdue",
    );
  });

  it("falls back to the odometer when there is no date", () => {
    expect(describeDue({ dueDate: null, dueOdometer: 53_000 }, "2026-08-27")).toBe("at 53,000 km");
  });
});

describe("describeInterval", () => {
  it("joins with or, because whichever lands first wins", () => {
    expect(describeInterval(5000, 6)).toBe("5,000 km or 6 months");
    expect(describeInterval(5000, null)).toBe("5,000 km");
    expect(describeInterval(null, 1)).toBe("1 month");
    expect(describeInterval(null, null)).toBe("no interval set");
  });
});

describe("reminderMessage", () => {
  const message = reminderMessage({
    customerName: "Ali Raza",
    make: "Toyota",
    model: "Corolla",
    registration: "MNA1234",
    label: "Engine oil change",
    workshopName: "Assembly Line",
    workshopPhone: "0322 4188020",
  });

  it("names the customer, the car and the service", () => {
    expect(message).toContain("Assalam o Alaikum Ali Raza, Assembly Line se.");
    expect(message).toContain("Aap ki Toyota Corolla (MNA-1234) ka Engine oil change due hai.");
    expect(message).toContain("Booking ke liye reply karein.");
    expect(message).toContain("0322 4188020");
  });

  it("falls back to the plate when the car has no make or model", () => {
    expect(
      reminderMessage({
        customerName: "Sana",
        make: null,
        model: null,
        registration: "LEB7788",
        label: "Brake check",
        workshopName: "Assembly Line",
        workshopPhone: "0322 4188020",
      }),
    ).toContain("Aap ki LEB-7788 ka Brake check due hai.");
  });

  it("builds a wa.me link with the number in international form", () => {
    const url = reminderWhatsAppUrl("0322-4188020", message);
    expect(url.startsWith("https://wa.me/923224188020?text=")).toBe(true);
    expect(decodeURIComponent(url.split("text=")[1]!)).toBe(message);
  });
});
