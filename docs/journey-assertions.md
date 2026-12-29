# Journey assertions that were changed, and why

The browser journey is the only place some behavior is checked, so an assertion that is wrong
quietly becomes a specification that is wrong. These are the ones changed while landing the
earnings work. Do not restore them without reading the reason first.

## `rider: cancelling a started trip is refused` - replaced

It clicked `.sheet .ghost.danger` during `IN_PROGRESS` and asserted the server's refusal text on
screen. That encodes a control whose only possible outcome is an error. The rider's cancel now
exists only while the ride is `ACCEPTED` - the backend's `RideStatus` has five values
(`REQUESTED`, `ACCEPTED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`), and `ACCEPTED` is the whole
cancellable set.

It is now two assertions:

- `rider: an accepted ride offers cancel` - the control is present where cancelling works, so the
  next assertion cannot pass because the control is missing everywhere.
- `rider: no cancel control once the trip is IN_PROGRESS` - and it is gone once it cannot work. This runs
  after the journey restores the rider's ride polling, because the journey aborts that GET on purpose to
  prove the socket carries the accept. With the abort in place the screen cannot leave `ACCEPTED`, so
  asserting there tests the abort rather than the rule.

  It sits behind the polling restore only because of a defect being fixed on its own branch: with polling
  aborted, the rider's screen stayed on "Driver on the way" with a cancel control for more than thirty
  seconds after the driver pressed Start trip while the API already reported `IN_PROGRESS`. The start
  transition does not reach the screen over the socket the way the accept does, and polling cannot be what
  keeps a live trip correct. When that is fixed, move this assertion back inside the abort window - it is
  the check that proves the socket carries the start.

The refusal itself is a fact about the server, so it is asserted against the API:
`PUT /api/rides/{id}/cancel` with the rider's own token must answer 4xx with the "already started"
reason. That is where the rule lives; the UI no longer has to display it.

If a future branch adds an `ARRIVING` status that can be cancelled, add it to the template's
condition and add an assertion that the control is offered there too.

## Style classes as selectors - replaced by test ids

`.sheet .ghost.danger` broke when the sheet was restyled, and the failure looked like a product
bug. The journey now clicks `[data-testid=cancel-ride]`. The same applies to the waiting-stage
cancel button, which carries the same test id. A selector made of a layout class is a bet that
nobody restyles the element.

## Driver-side cancel after start - unchanged, and deliberately so

`driver: a started trip offers End trip early instead of a Cancel that cannot work` stays. The
driver's sheet offers End trip early once the trip has started, and no cancel.

## The profile's member-since month - added

`ldate` now defaults to Latin digits in Arabic, so the month renders as `ديسمبر 2026` and not in
Arabic-Indic numerals. The check reads the profile's member-since value with no digit argument in
all four language and theme combinations, asserting Latin digits in Arabic and a non-empty value in
English. The English half is there so the Arabic half cannot pass on an empty element.

## The Arabic earnings screen - added

The no-Arabic-Indic-digit rule for the earnings list lived only in the mock harness, so main's CI
proved the English list and assumed the Arabic one. The journey now opens the earnings screen in
Arabic on the real stack and asserts three things about what it shows: that it renders in Arabic,
that no Arabic-Indic digit appears anywhere on the page, and that the total is a Latin-digit figure
with its currency. It restores the driver's language to English before the next step.

## The English earnings list - added

The defect that actually shipped was Arabic route labels on the English earnings list, and the
Arabic check above would not catch that coming back. The journey asserts the English earnings page
carries no Arabic character at all, naming the first one it finds.

## The journey's own floor - added

The mock harness fails when it runs fewer checks than the trunk. The journey, which is the suite CI
actually runs, had no such guard, and that is how a merge deleted assertions and still reported zero
problems. It now prints its count with the floor and fails below it: raise the number when you add
checks, never lower it to make a merge pass.

## Text helpers must not use strict locators

`locator(selector).innerText()` returns `''` when the selector matches more than one element, which
made two assertions vacuous - including the Arabic-Indic digit check. Text helpers take the first
match explicitly. An assertion that can pass on an empty string is not an assertion.
