# Scheduling rules and acceptance examples

[Integration plan](README.md) · [Storage](database.md) · [API contract](api.md)

## Membership and availability

Members freely join teams. The team API currently persists memberships and displays them in People. Admins can add and remove a person’s memberships through the Teams checkboxes in their profile. Recurring definitions are available to admins in Services. Members see available segments for their joined teams in Serving preferences under My account, grouped by recurring service, and select none by default. The admin profile uses the same service groups. Each opted-in fixed-headcount segment has a relative frequency of 5% to 150% in increments of 5, with 100% the standard rotation. All-available segments use an opt-in with a standard frequency value. Admins can edit preferences with team memberships in People. All active members can view the recurring segment opt-in badges in People, and serving frequencies are visible to the account holder and admins. Opt-ins and relative frequency apply to individual recurring segments, including distinct services with similar segment names. Opting out preserves existing commitments. A user with zero teams can view the published schedule.

Team membership changes create audit records and leaving or removal clears the affected preferences. Once assignments are integrated, explain the future assignments that will be removed before leaving and suggest opting out of segments to stop future rotations while staying on the team. On confirmation or admin removal, remove future team assignments in addition to the existing preference reset, and retain history. Notify admins in-app when a departure or removal affects scheduled assignments. Rejoining starts empty. Team deletion is blocked by members and live recurring segment references. Deletion also checks uncanceled upcoming dated segments.

Whole-day unavailable dates apply across teams. Members edit their own dates under Serving preferences in My account. Admins can include dates in the same save as other changes to a person's People profile. A single calendar accepts one date or two dates for an inclusive range. Select **Add** to put the selection in the draft. The editor expands ranges of up to 366 days per addition, merges overlaps and lets the user remove individual days. It stores church-local calendar dates without a time or offset. Generation checks the current dates when choosing volunteers. Removing existing future commitments and notifying admins is part of assignment reconciliation.

Planned sabbaticals have a current or future start and optional inclusive end. After confirmation, remove assignments in the affected window, preserve memberships and preferences, notify admins and resume eligibility automatically after the end. A member may subsequently volunteer during sabbatical. Admins may manage these settings on behalf of members.

## Eligibility by action

| Condition | Automatic | Admin assigning manually | Member volunteering |
|---|---|---|---|
| Inactive account or outside team | Block | Block | Block |
| On sabbatical | Block | Block | Allow |
| Unavailable on any covered day | Block | Warn and confirm | Block |
| Time overlaps another assignment | Block | Warn and confirm | Block |
| Missing recurring segment opt-in | Block | Warn and confirm | Allow |
| Previously withdrew from this occurrence segment | Block | Confirm | Allow |
| Target already reached | Stop filling | Allow | Allow |

For a date-specific segment without a recurring source, team membership suffices for the opt-in check. Volunteers may join all-available segments too. Only published, upcoming, uncanceled segments accept member actions. A user cannot hold two active assignments on the same segment. Reassigning a recurring segment to another team or archiving it clears existing opt-ins; switching staffing to all-available preserves opt-ins and resets frequencies to 100%.

## Recurrence and time

- Keep the preview's selected ordinal weekdays (first through fifth), monthly calendar date and conditional segment weeks. Intersect segment and service weeks. Proposed default skips a missing fifth weekday or month day.
- Recurring definitions store the service wall-clock start time, signed segment start offsets and durations of 1 to 1,440 minutes. The current editor permits segment starts on the service day and the duration can extend into the next day. For occurrences, store the service's local date and start time. No service end time. UI converts editable times to signed offsets from the service, with explicit day offsets for overnight edits. Shared conversion functions let NestJS independently compute actual intervals in the occurrence timezone.
- Check half-open intervals across all teams and services, including adjacent dates. A shift ending at 09:00 can precede one starting at 09:00. A shift ending exactly at midnight occupies only the preceding day. A 23:30–00:30 assignment must check both dates.
- Proposed DST policy uses local wall times, rejects nonexistent times and prompts for clarification on ambiguous times. Check affected drafts before changing the workspace timezone. Preserve published instants.

## Service notes

Each dated service, including one-offs, has a shared note for details such as hymn selections and rehearsal instructions. Active members can open a service in Schedule to view, add, edit or clear its note. The note preserves line breaks and links. A service with a current note shows a note icon in the service list. **View history** appears after the original note is changed or cleared and shows the editor and time for each version.

Saving a note before staffing materializes the recurring service for that date. The note follows that occurrence if the service moves and survives roster edits and regeneration. A concurrent save asks the editor to review the latest version while preserving their draft.

**Notify assigned people** is checked by default. A changed or cleared note alerts active people assigned to uncanceled segments in the current published roster, excluding the editor. Each recipient has one service notes item per occurrence. Later notified edits make it unread again. The bell and push use the same title and body and open the dated service. Recipients read the note itself in Gather. Notes saved before roster publication are visible in service details when assignees follow the ordinary publication notification. Notes notifications are hidden for canceled services and expire at service end.

## Assigning and publishing

Assignment reminders are timed from a member's first uncanceled assigned segment in each service. Members can set one or more reminders from 5 minutes to 3 days ahead. The scheduler checks the published roster and notification preferences when a reminder is due. Moving a service changes its reminder times. Canceling a service or removing an assignment affects subsequent scans. Tapping a reminder opens the service.

Active accounts can open **Print schedule** on Schedule. The dialog starts at the displayed month and shows up to three months of current published rosters across all teams. Dates use the church calendar. Each recurring service has its own table, with dates down the left and segments across the top in start-time order. A segment gets a column if it occurs in at least one printed service. Optional print names from the recurring segment editor shorten the headers. Identical print names still get separate columns.

Cells show abbreviated names for fixed staffing, **All** for a staffed all-available segment, **Open** for a vacancy and a dash when a segment is absent or canceled. Partially staffed segments show both the names and remaining vacancies. Gather generates a landscape Letter PDF in the browser. The preview, **Open PDF to print** and **Download PDF** all use the same file.

**Highlight my assignments** starts checked each time the dialog opens. Gather matches the signed-in person by account ID and highlights their published assignments. In a shared cell, only their name is bold. An **All** cell is highlighted only when the person is on that segment’s roster. Clear the checkbox for a general copy. The choice stays in effect while changing dates in the same dialog.

Column widths follow the headings and assignments. Names stay together where possible, and cells with multiple assignees wrap between people. Smaller service tables can share a row. Gather reduces padding, wraps headings and uses type as small as 9 points to fit a page. Wide services continue in separate tables with the date column repeated. Longer schedules continue on new pages with their headers repeated.

The calendar expands recurring definitions for the requested dates. A saved occurrence overrides its template for its original date, including when the service moves or is canceled. Assigning people or editing a date saves the occurrence snapshot as needed. Members can open services before staffing begins.

An occurrence can have one working draft and one current published roster. Members see the current published roster during edits. Starting a manual edit copies the published roster into a draft when needed. Admins can assign eligible team members without an opt-in after confirming the warning. Availability conflicts and previous withdrawals also require confirmation. Draft overlaps can be reviewed and must be resolved before publishing.

**Today’s commitments** appears first on Overview. It lists the signed-in person’s own published segments in start-time order, with the service, team and segment start time. Today follows the church timezone and includes overnight segments that overlap the day. Commitments remain visible until the service finishes. They disappear automatically once the last uncanceled segment has ended and the scheduled service start has been reached. Both members and admins see their own assignments from the current published roster. The standalone demo uses its saved assignments and the browser’s local time. Demo segments without a saved duration use the default five minutes.

Overview highlights the signed-in person’s serving dates and lists their upcoming services with their assigned segment names. Schedule shows all services and highlights a date if the person has at least one current published assignment on a service that day. The highlight follows the service’s local date. The team filter scopes service rows, roster markers and serving highlights to the selected team. The standalone demo uses its saved assignments for the same views.

On the admin Schedule calendar, a red outlined diamond marks an unassigned service, an amber square marks a draft, and a green circle marks a published roster. A gray dash marks a canceled service. A date shows one marker for each status present, and each service row displays its own status badge. A service with a working draft shows as Draft for admins. Its **You’re serving** line and date highlight still reflect the current published roster. Canceled services, canceled segments and removed assignments are excluded from personal highlights.

- **Fill vacancies** keeps existing assignments and adds eligible people. For a service with a published roster, it proposes additions in a working draft.
- **Regenerate** rebuilds automatic assignments while preserving manual and volunteer assignments. **Start over** rebuilds all assignments in the working draft. Both modes skip services with only a published roster.
- **Publish roster** promotes a single draft. **Publish schedule** promotes the reviewed drafts in an inclusive date range atomically. A changed draft revision requires another review. Publishing retains the superseded version and records a notice for anyone whose segment assignments changed. A range publication groups changed services in one bell item per person. On first publication only assigned people receive the notice. A later publication alerts anyone added, reassigned or removed. An unchanged assignment triggers no notice. Publishing services individually produces separate items. The latest change replaces any earlier alert about that service. Notices use the same end time as Today’s commitments, including overnight segments. A cancellation stays visible until the scheduled end, unless the service is restored first. **Discard draft** retains the draft in history and restores the current published or unassigned view.

Members who enabled push receive one alert per eligible device when a publication changes their assignments. This includes removals. Tapping a range alert opens the first affected service. Draft saves and discarded drafts are silent.

Moving, canceling or restoring a service alerts members on its published roster. The push uses the same wording as the bell. It opens the service at its new date after a move and shows the canceled status after a cancellation. A name-only edit leaves notifications unchanged.

The [assignment engine](../../apps/api/src/scheduling/generate-drafts.ts) processes all-available segments first, then fixed targets. Within each group it sorts by start time and stable IDs, delaying linked targets until their sources are processed. The engine checks availability, overlaps and withdrawals and reports shortages. Repeated or nonexistent local times block automatic assignment until resolved. Saving rechecks the preview inside a workspace-locked transaction.

### Rotation for fixed staffing

Auto-assign and the standalone demo use the same [rotation rules](../../packages/shared/rotation.ts). Each recurring segment has its own history. With four equally weighted musicians and no earlier imbalance, four regular Hymns 1–3 dates should give each musician one turn when availability permits. Orchestra, Wednesday prayer meeting and Sunday evening assignments count toward workload, but they do not use up a Hymns 1–3 turn.

- For each opening, Gather looks back 90 church calendar days, including day 90. It uses earlier staffed dates from saved rosters and the current run, including manual and volunteer assignments. Canceled dates and vacancies earn no credit. A dated addition without a recurring source has no earlier segment history.
- For each past opportunity, Gather divides filled places among eligible people in proportion to their current frequencies, capped at one place each. It subtracts each person's actual assignments from their expected share. A turn 90 days ago carries half the weight of a new turn. Someone unavailable during a run of services returns without owing or being owed turns for those dates.
- The server uses the latest recorded opt-in time for each segment. For older signups without that record it uses the team join time. History is reconstructed from current preferences, saved unavailable dates, withdrawals and bookings. The standalone demo has no signup timestamps.
- Gather favors someone who has not served in that segment within seven days. It can repeat a person when alternatives run out or their weighted share exceeds half the dates. For example, a 150% and 50% pair should average about three turns to one. Very small shares get periodic priority by calendar week so the 90-day cutoff need not erase every chance to serve.
- The largest remaining shortfall plus the current share wins within each group. Same-day commitments reduce the current share's contribution. When scores tie, Gather favors the person with more time since their last team assignment, then rotates the starting position in stable volunteer order by week. Identical previews remain reproducible.

Each choice uses the eligible people at that point in the schedule. Percentages guide the rotation across months and do not guarantee a monthly quota. To rebalance an existing working draft, choose **Regenerate**. **Fill vacancies** preserves an already staffed roster.

### Linked assignments

In **Services**, edit a single-person segment and choose **Prefer the same person** or **Require the same person** under **Linked assignment**. Add single-person source segments from the same service in priority order. For each unfilled target, Auto-assign tries people assigned to each source on that occurrence. The person must have opted into the target and pass the usual eligibility checks. If every source is absent or has no eligible assignee, a preferred link uses the normal rotation and a required link leaves a vacancy.

- **Closing hymn** tries Communion first, then Hymns 1–3, then normal rotation. Orchestra is excluded as a source.
- **Postlude** tries the Closing hymn assignee first and uses normal rotation if that person is ineligible.
- Source segments use their normal rotation unless they have their own link. Downstream opt-ins do not affect who gets a source assignment. The scheduler groups the connected assignments it makes as one serving commitment for the same-day rotation penalty. Each segment still checks its own time for overlaps and appears separately on the roster.
- Auto-assign uses the current recurring rules with the segments present on each dated occurrence. Fill keeps existing assignments. After changing a source manually, use Regenerate to recalculate automatic assignments in the working draft. Manual target assignments remain in place unless explicitly edited or rebuilt with Start over. Publish the reviewed draft to update the member schedule.

## Withdrawals, open spots and volunteering

An immediate withdrawal opens any resulting count shortage and alerts admins with eligible suggestions. Notify eligible members in-app. Show a vacancy only while below target. All-available has no count shortage. Always notify admins of withdrawals even if staffing remains sufficient.

Proposed interaction for simultaneous claims: lock and recheck the segment and claimant. The first eligible claim for the last opening fills it. A second claim from a stale vacancy card receives a refreshed roster and a choice to volunteer as extra. A deliberate extra volunteer may proceed. A previous withdrawal prevents automatic assignment but allows a voluntary return. Close stale vacancy notices when filled and notify admins. Never auto-assign a suggested replacement on withdrawal.

## Changes after generation

| Operation | Expected result |
|---|---|
| Move or rename one occurrence | Implemented. Moves shift segment times and validate roster commitments. The original recurrence key stays the same. |
| Cancel a service | Implemented. A reversible cancellation suppresses the template date, releases commitments, and records notices for published assignees. Restoring revalidates commitments. |
| Add a segment | Implemented. The segment belongs to that date and remains in subsequent assignment runs. Dated segment cancellation is planned. |
| Change template timing or segments | Offer scope selection, defaulting to drafts. Preview effects before any explicit published update. Never regenerate published assignments. |
| Change recurrence pattern | Refresh unmodified future drafts, surface manually edited drafts for review, preserve history and leave published records alone by default. |
| Delete a template | Remove obsolete preferences and update future drafts. Preserve published occurrences and history. |
| Duplicate | Create a new independent one-off draft with copied segment definitions and zero assignments. |
| Create a one-off | Add segments directly. Require publishing for member visibility. |

Regression example: move Wednesday January 6, 2027 at 19:00 to Thursday January 7 at 20:00 and rename it. Setup at offset −60 now starts Thursday at 19:00. Generating Wednesday again must find the January 6 original key and create nothing. Filtering the Thursday schedule by one team must never discard the other teams' segments on save.
