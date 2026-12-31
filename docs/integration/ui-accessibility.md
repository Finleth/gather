# UI styling and accessibility

Gather keeps its sage-green palette, DM Sans body typography, Manrope headings and illustrated authentication screens. The workspace and authentication layouts use the same text, action and form-control conventions.

The site header, sidebar and account screens use the two-person icon beside the **gather.** wordmark. Email headers use the wordmark alone. The favicon, PWA icons, installation card and [sender picture](hosting.md#sender-picture) use a forest green lowercase **g** and a terracotta dot on the warm canvas background. To change that artwork, edit the [icon generator](../../apps/web/scripts/generate-icons.mjs), run `npm run icons --workspace @gather/web` and commit the generated PNG, ICO and SVG files together. The maskable icon has extra room around the mark and the notification badge uses a single color.

## Styles

Use the palette in [globals.css](../../apps/web/app/globals.css) for text, focus indicators, control borders and primary actions. Decorative borders and card backgrounds can be lighter. Text intended for reading must meet a 4.5:1 contrast ratio for normal text or 3:1 for large text. Use 3:1 contrast for necessary control boundaries and meaningful non-text indicators. Editable fields use a near-white sage fill. Text, number, date and time inputs and editor dropdowns share a 1px muted edge with at least 3:1 contrast. Editor dropdowns keep a contrasting chevron. The native arrow returns in forced-colors mode. On keyboard focus, the fill deepens slightly and a single 1px sage outline identifies the focused field. Buttons, icon actions and filters with recognizable labels or chevrons use the lighter button border token. Buttons retain their standard keyboard focus outline.

| Element | Default size |
| --- | --- |
| Page heading | 2rem desktop, down to 1.625rem on mobile |
| Card heading | 1.125rem |
| Body, labels, navigation and action text | 0.875rem |
| Secondary metadata and badges | 0.75–0.8125rem |
| Form input | 1rem |
| Standard action and input | At least 44px high |
| Compact desktop action | At least 36px high |
| Primary authentication or modal submit | At least 48px high |
| Common icon action | 44px square |

Use primary green for completion and secondary white with a subtle outline for alternatives. Use dark red text on a pale warm surface for destructive action buttons, and solid red for their confirmations. Provide readable labels and names for icon actions. Serving overflow buttons match the size of segment badges, use bold labels, and keep the standard focus indicator. Their pointer target extends to at least 24px square. Mobile favors 44px controls wherever practical, while the calendar grid fits seven date columns within narrow screens.

## Keyboard and screen readers

- Workspace navigation and the main content use separate landmarks. The first keyboard link skips to the main content. Each workspace section and account or authentication screen provides a descriptive page title.
- The notification bell’s accessible name includes the unread count. Opening it preserves unread status. Each unread item has a text label and a visible marker. The main action opens the related view and a separate named dismiss button hides the notice. The native popover supports Escape and outside clicks.
- On Overview, **My upcoming assignments** and the calendar follow the named **Today’s commitments** region. The commitments list keeps the segment name, service, team and start time together. Start times appear below the segment details on narrow screens.
- The calendar date group uses a roving Tab stop. Arrow keys move by day or week, Home and End move within a week, and Page Up and Page Down move by month. Enter or Space selects the focused date. Date names include scheduled-service information. The admin calendar announces each roster status present for the date. Its legend pairs distinct shapes and colors with text, and the service rows use labeled status badges.
- Serving dates use a pale sage background and a bold date number. **You’re serving** appears in the legend and accessible date name. The selected date has a solid fill and today has an outline. Schedule keeps roster symbols visible below serving dates. Service rows show **You’re serving** with the person’s assigned segment names.
- Use native modal dialogs with a named heading and restore focus to their opening control on dismissal. Click or tap the backdrop, press Escape, or use the labeled close or cancel control to dismiss the dialog when dismissal is available.
- Auto-assign opens in a named dialog and focuses Start date. The preview moves focus to Review draft changes and lists shortages and time conflicts in text. Save results use a status announcement. Closing the dialog restores focus to Auto-assign. The Schedule layout reuses the existing calendar and service rows, including keyboard date navigation and scheduled-date labels. Publishing by range moves focus to the list of rosters under review. Manual assignment uses named checkboxes within the service dialog.
- The admin service details dialog places **Edit service** and **Add segment** in the header. **Edit assignments** sits below the staffing count in the segment details column and is available when an editable segment has zero assignments. The footer places **Cancel service** or **Restore service** on the left and groups **Discard draft** and **Publish roster** on the right of the same row when a draft exists. In a narrow dialog, the draft actions move to a second row and align with the left edge of the first row. Returning from a dated service form restores focus to its action when that action is still available.
- The recurring segment editor labels each linked source by priority and explains what Auto-assign does when no source matches. Source removal buttons name the priority they remove.
- Print schedule focuses Start date on open and restores focus to its Schedule button on close. The titled PDF preview displays the same landscape Letter file available from the print and download links. The dialog announces the page count, and the PDF repeats table headings across pages. Printed vacancies and omitted segments use text and symbols with a legend, and month separators use heavier borders.
- The **Highlight my assignments** checkbox controls the preview, print and download together. Highlighted cells have a light green fill, a thick black outline and a bold name or **All** label. Highlighted cells next to or above one another share one black border, even across a month divider. Verify that the outline and bold text remain distinct in black and white.
- Keep focus indicators visible. Mobile workspace navigation reserves space for scrolling focused controls into view.
- Associate password guidance, field-specific errors and preference instructions with their inputs. Announce frequency values as percentages and include the service name in the slider label.
- Use one named calendar dialog with 44px-high day buttons for unavailable dates. Announce the selected dates and explain how to confirm them. Show the range preview on hover and keyboard focus while choosing the end date. **Add** adds a single day or range to the draft, closes the calendar and restores focus to its trigger. The editor names the save button and announces when date edits are unsaved. Date removal buttons name the action and the full calendar date.
- Use visible labels for profile edit, cancel and save actions. Keep the profile fields mounted throughout the edit.
- In My account, label the profile photo picker and describe the file limits and audience. The square crop preview supports pointer dragging and the arrow keys, with a labeled Zoom slider. Cancel or Escape closes the crop without uploading and returns focus to the picker. Announce upload and removal outcomes, and return focus to the picker after removal. In People and on the admin edit user page, display photos beside the person’s name with empty alternative text and use initials if the photo is missing or fails to load.
- The service rows beside the calendar and on Overview use the same photo and initials fallback for up to three assigned people. The avatar stack is decorative. Keep the assigned person’s name or assignment count in the row’s accessible label.
- Display the saved note on a shaded surface without a border. Place the editor name, timestamp and actions outside it. Preserve line breaks and allow long links to wrap. Give the editable field a visible border and a name, and focus it when editing begins. Return focus to the edit action after saving or canceling. Announce save results and conflicts. The service list's note icon includes a text label for screen readers.

## Responsive verification

In My account → Notifications, verify the opt-in, denied permission, unsupported browser and device management states. The Overview invitation appears in an installed app when push can be enabled. **Maybe later** hides it while keeping the account controls available. Check that status messages announce the result of enabling, removing or testing a device. Tapping a schedule alert opens the dated service details, including when Gather first needs to prompt for sign-in.

Push alert preferences use labeled on/off switches, including Assignment reminders, and save on change. Verify keyboard operation and that save failures restore the last saved choice and announce the error.

Turning on **Assignment reminders** expands **Reminder times** directly below its switch. Check that the switch has a visible keyboard focus outline and that its thumb position shows the state in forced-colors mode. The **Add reminder** button uses the secondary button style and a decorative plus icon. The editor joins the amount and unit fields and shows **before** after them. Verify that the editor focuses the amount first and Tab moves to the unit selector. Both fields retain accessible names. Changing the unit moves an out-of-range number to the nearest limit. Switching to minutes rounds to the nearest multiple of five within the allowed range and fills an empty amount with five. Check validation for each unit, duplicate-time errors, save feedback and retention of saved times after pausing or reopening My account. Tap a reminder to verify it opens the affected service.

On Android and iOS, verify the install card at narrow widths, including its expanded instructions. **Maybe later** hides the Overview card on that browser. **My account → Personal details** keeps the installation option available. Check standalone launch hides both cards, the status bar clears the header and the bottom navigation clears the home indicator in portrait and landscape. Some browsers cannot detect installation from a separate browser tab.

The responsive directory uses cards through 1050px and tables at larger widths. Expanded serving details use the same list layout in both views, with the team badge and recurrence wrapping below each segment name. The sidebar changes to icon navigation at 790px and bottom navigation at 590px. Verify each breakpoint just above and below it. Test widths of 320px, 390px, 600px, 791px and 1280px, including long service names, email addresses and multiple team badges. Upcoming schedule rows should preserve the service title, time and assignment count. In the service details dialog, assigned people appear one per line in the right column with 0.75rem of extra spacing from the details column. At 590px and narrower, the names move below the segment details and align with the details column. The time stays beside the segment title and **Edit assignments** stays below the staffing count at both widths. Check both layouts with staffed and empty segments.

## Release verification

The [global stylesheet test](../../apps/web/app/globals.test.ts) compiles the stylesheet with Tailwind and catches formatting changes that break arbitrary utility values in `@apply` rules.

Use the [accessibility regressions](../../apps/web/app/accessibility.test.tsx), existing web tests, TypeScript and lint checks for changes to these conventions. Use keyboard-only browser testing, 200% zoom and narrow viewport reflow checks, contrast measurement, and screen-reader testing of both member and admin flows. WCAG conformance requires evaluating all applicable criteria across real account flows and assistive technologies. The regression suite covers specific behaviors and is part of that evaluation.

See the [W3C WCAG 2.2 recommendation](https://www.w3.org/TR/WCAG22/) and [ADA web accessibility guidance](https://www.ada.gov/resources/web-guidance/).
