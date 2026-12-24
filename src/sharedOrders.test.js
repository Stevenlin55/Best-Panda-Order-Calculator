import { businessDate, businessDayBounds, getTeamLink } from "./sharedOrders";

test("distinguishes an explicit team link, the default desk and an invalid link", () => {
  const deskId = "0123456789abcdef0123456789abcdef";
  expect(getTeamLink(`#team=${deskId}`)).toEqual({ deskId, invalid: false });
  expect(getTeamLink("")).toEqual({ deskId: null, invalid: false });
  expect(getTeamLink("#team=short")).toEqual({ deskId: null, invalid: true });
});

test("uses the restaurant's Central calendar day on every phone", () => {
  expect(businessDate(Date.parse("2026-01-02T05:59:59Z"))).toBe("2026-01-01");
  expect(businessDate(Date.parse("2026-01-02T06:00:00Z"))).toBe("2026-01-02");
});

test("uses the correct day boundaries when daylight saving time changes", () => {
  expect(businessDayBounds("2026-03-08").map((date) => date.toISOString())).toEqual([
    "2026-03-08T06:00:00.000Z", "2026-03-09T05:00:00.000Z",
  ]);
  expect(businessDayBounds("2026-11-01").map((date) => date.toISOString())).toEqual([
    "2026-11-01T05:00:00.000Z", "2026-11-02T06:00:00.000Z",
  ]);
});
