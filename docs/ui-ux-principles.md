# UI/UX Principles and Usability Standards

**Status:** Product-wide design and implementation standard  
**Applies to:** Responsive web dashboard and future desktop/mobile clients  
**Design intent:** Preserve the product's own visual identity while using familiar, accessible interaction patterns.

## 1. Core principles

### Jakob's Law — familiarity
People bring expectations from products they already use. Prefer established patterns for navigation, forms, tables, search, filters, settings, dialogs and account controls. Do not introduce novelty where it makes routine work harder.

This is a usability principle, not permission to copy another product's branding, pixel-for-pixel layouts, illustrations or proprietary assets.

### Consistency and standards
- Use the same labels, icons, spacing, button hierarchy and interaction rules across modules.
- Keep global navigation stable and preserve the meaning of common actions.
- Use familiar labels such as **Overview**, **Websites**, **Analytics**, **Settings**, **Search**, **Save**, **Cancel** and **Delete** where accurate.
- Reuse shared components instead of creating module-specific versions of the same control.

### Recognition over recall
- Keep available actions visible and label icon-only controls accessibly.
- Show the active workspace, website and section clearly.
- Preserve entered form data when validation fails or a non-destructive refresh occurs.
- Explain unfamiliar concepts inline; do not require users to remember setup instructions from another screen.

### Progressive disclosure
- Show the common path first.
- Place advanced configuration, provider-specific options and technical details behind clearly labelled expandable sections.
- Do not hide security-critical information or permission boundaries merely to simplify the interface.

### Feedback, control and error prevention
- Every action must provide a clear loading, success, empty or error state.
- Disable duplicate submissions while an operation is pending.
- Confirm destructive or difficult-to-reverse actions and identify the affected website/resource.
- Offer a safe recovery path for recoverable failures; never imply a write succeeded before the server confirms it.
- Use plain language and actionable validation messages.

## 2. Dashboard interaction conventions

### Navigation and page structure
- Keep primary navigation stable and use descriptive text labels alongside familiar icons.
- Visually distinguish the active destination and provide keyboard-visible focus.
- Use a consistent page header: page title, concise contextual description and a small number of relevant actions.
- Add breadcrumbs when users enter nested settings, resource details or multi-step configuration; avoid redundant breadcrumbs on top-level pages.
- Make the current workspace and selected website explicit when multi-workspace/site switching is introduced.
- On narrow screens, use a deliberate mobile navigation pattern with accessible controls; do not rely on an undiscoverable hover interaction.

### Tables and data lists
- Use recognisable column headers, row actions, sorting indicators, search/filter controls and pagination where needed.
- Keep row actions predictable and avoid making an entire row clickable when it contains independent controls.
- Provide empty, loading and error states with a clear next action.
- Preserve horizontal scrolling for genuinely wide datasets, but ensure important information and actions remain usable on small screens.
- Use readable dates, status text and number formatting; never rely on colour alone to communicate status.

### Forms and settings
- Put a visible label next to every input; placeholders are examples, not labels.
- Group related settings under descriptive headings and explain consequential options.
- Mark required fields and describe validation errors next to the relevant input.
- Keep Save and Cancel placement consistent. Warn before discarding meaningful unsaved changes.
- For sensitive settings, explain impact and require explicit confirmation.

### Permissions and team access
- Use familiar role/access language, but do not imply that a role alone describes all effective permissions.
- Present website scope, module visibility, allowed actions and sensitive administrative privileges as distinct concepts.
- Clearly distinguish **No access**, **Read-only** and **Can edit**; show the specific actions included in custom access.
- Provide a human-readable permission summary before saving invitations or access changes.
- The interface is never the security boundary: every operation must still be authorized server-side.

### Dialogs and notifications
- Use dialogs for focused tasks that need context, not as a substitute for ordinary page navigation.
- Dialogs must have an accessible name, sensible initial focus, keyboard focus containment, Escape behavior when safe, and focus restoration.
- Use notifications for concise outcomes; persistent problems belong in the relevant page with recovery guidance.
- Destructive confirmation must name the target and consequence.

## 3. Accessibility and responsive behavior

- Target WCAG 2.2 AA for contrast, keyboard operation, labels, focus visibility and status announcements.
- Aim for at least 44×44 CSS-pixel touch targets for primary touch controls; never make essential controls difficult to tap.
- Support keyboard-only use and visible focus states.
- Respect `prefers-reduced-motion`; motion must not be required to understand state.
- Do not use colour as the only status signal.
- Ensure layouts reflow without loss of content or functionality at narrow viewport widths and browser zoom.
- Use semantic landmarks, headings, tables, labels and buttons; use links for navigation and buttons for actions.

## 4. Laws to apply alongside Jakob's Law

- **Fitts's Law:** make frequent and important controls easy to target, with adequate size and spacing.
- **Hick's Law:** reduce simultaneous choices by grouping related actions and revealing advanced options progressively.
- **Nielsen's usability heuristics:** provide system-status feedback, consistency, error prevention, user control, recognition and clear recovery.
- **WCAG 2.2:** use as the accessibility acceptance baseline, not as an optional polish pass.

These are design aids, not rigid formulas. Validate decisions with real tasks and users.

## 5. Current prototype audit (source inspection only)

The current frontend already uses several familiar patterns:
- A persistent desktop sidebar with text labels and icons.
- A page header with title, supporting description and refresh action.
- A generic workspace Overview with resource cards and loading/ready/error states.
- Searchable/sortable table patterns, pagination, labelled form fields and status text.
- Modal accessibility support and responsive CSS breakpoints.

The following are gaps or items to verify before claiming the experience meets this standard:
- The narrow-screen navigation currently becomes a horizontally scrolling navigation row; validate discoverability, keyboard access and touch use on real devices before deciding whether a menu/drawer pattern is better.
- Top-level page headers do not yet provide a consistent breadcrumb model for nested views.
- A clear global workspace/site switcher is not yet present in the shell.
- Navigation and Analytics are not yet driven by live adapter capability discovery; local preview configuration is not equivalent.
- Real browser keyboard, screen-reader, zoom, mobile viewport and touch tests remain outstanding.
- Do not connect the UI to production write operations until the backend/security exit gates in the product plan pass.

This audit is based on source inspection, not a visual browser audit or user testing.

## 6. Implementation and review checklist

For every new screen or meaningful UI change:
1. Identify the user's primary task and keep the common path obvious.
2. Reuse existing components and familiar interaction conventions.
3. Show current context (workspace, website, section) where it affects the task.
4. Include loading, empty, success and failure states as applicable.
5. Check keyboard navigation, focus, labels, contrast and touch target size.
6. Check narrow and wide layouts, including browser zoom.
7. Confirm permissions are enforced by the server independently of UI visibility.
8. Add or update automated interaction/accessibility tests where feasible.
9. Record what was tested and what remains unverified; never claim visual or device testing from code inspection alone.

## 7. Design decision rule

When choosing between a novel interaction and a familiar one, choose the familiar one unless there is a demonstrated user benefit, and test that benefit. Keep the dashboard's own brand, visual hierarchy and product character.
