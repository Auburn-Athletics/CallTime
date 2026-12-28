# CallTime design spec

One set of rules for every screen. Apple's Human Interface Guidelines are the base: usability and accessibility win when sources disagree. CallTime is a web app, so it follows Apple's principles (readable text, 44 by 44 targets, clear hierarchy, user text size), not iOS chrome.

## Sources

| Source | What CallTime takes from it |
| --- | --- |
| [Apple HIG](https://developer.apple.com/design/human-interface-guidelines/accessibility) | 44pt touch targets, 4.5:1 text contrast, text that scales, 13pt footnote step, one clear primary action |
| [Fluent 2](https://fluent2.microsoft.design/layout) | 4px base unit, design tokens, breakpoints at 640 and 1024 |
| [Ant Design](https://ant.design/docs/spec/layout) | 24-column grid for dashboards |
| [Material 3](https://m3.material.io/foundations/layout/breakpoints) | Window classes that change layout, 16px margins on compact screens |
| [Atlassian](https://atlassian.design/foundations/spacing) | 8px rhythm for layout, small values inside parts, large values between them |
| [Carbon](https://carbondesignsystem.com/elements/spacing/overview/) | Spacing tokens, stacks spaced by the parent (`gap`), no off-scale values |

## Spacing

One scale, on a 4px grid. Tailwind's number times 4 is the pixel value.

| px | 2 | 4 | 8 | 12 | 16 | 24 | 32 | 40 | 48 | 64 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| class | 0.5 | 1 | 2 | 3 | 4 | 6 | 8 | 10 | 12 | 16 |

- 2px is only for hairline gaps inside one part (icon over a label, a switcher's inner edge).
- Inside a part (button, chip, row): 4, 8, 12.
- Inside a card: 16 on a phone, 24 from 640px up (`p-4 sm:p-6`).
- Between cards and sections: 24 or 32. Page title to content: 24.
- Not used: 6, 10, 14, 20, 28px (`1.5`, `2.5`, `3.5`, `5`, `7`). Clearances for fixed bars are the one exception.

## Type

System font for text, Barlow Condensed for page titles and big numbers, IBM Plex Mono for times and money.

| Token | px | Use |
| --- | --- | --- |
| `text-xs` | 12 | Labels, chips, badges. The smallest size anywhere |
| `text-footnote` | 13 | Small text in tables and all-caps labels |
| `text-sm` | 14 | Body text, buttons, tables |
| `text-base` | 16 | Text fields on phones, long reading (policy pages) |
| `text-lg` | 18 | Section heading |
| `text-xl`, `text-2xl` | 20, 24 | Card numbers, name titles |
| `text-3xl`, `text-4xl` | 30, 36 | Page titles |

- Page title: `page-title` (all caps). A person's or game's name, and plain message pages: `page-title-plain`.
- Weights: 400, 500 (controls), 600 (headings), 700 and up only in the display face.

## Shape

| Corner | px | Use |
| --- | --- | --- |
| `rounded` | 4 | Tags and tiny marks |
| `rounded-md`, `rounded-lg` | 8 | Buttons, fields, menus |
| `rounded-xl` | 12 | Boxes inside a card |
| `rounded-2xl` | 16 | Cards, pop-ups |
| `rounded-full` | | Pills, avatars |

The event pass keeps its own shape: it is modeled on the printed credential.

## Controls

| Size | Class | Mouse | Touch or phone |
| --- | --- | --- | --- |
| Small | `btn-sm` | 32px | 44px |
| Regular | `btn-*`, `input` | 40px | 44px (fields 48px) |
| Large | `btn-lg` | 48px | 48px |

- One primary button per area. `btn-cta` (burnt orange) only for a student's main action.
- Section switchers use `SegmentTabs` (or its look).
- Every control has a visible keyboard focus and a name a screen reader can say.

## Layout and responsive rules

| Window | Width | Page margin | Layout |
| --- | --- | --- | --- |
| Compact | under 640px | 16px | One column, bottom-sheet pop-ups |
| Medium | 640 to 1023px | 24px | One or two columns |
| Expanded | 1024px and up | 32px | Dashboard on 24 columns (`lg:grid-cols-24`) |

- The side menu replaces the phone's tab bar from 768px.
- Two page widths: full (1152px) for schedules, tables and dashboards, and reading width (`max-w-3xl`, 768px) for forms and single lists.
- Tables scroll sideways inside their own box. The page itself never does.

## Color and accessibility

- Department color for the main actions, burnt orange accent `#bb4e00`, tally colors for status, the colored tab icons.
- WCAG 2.2 AA in light and dark: 4.5:1 for text, 3:1 for large text and control edges.
- Color never carries meaning alone: status has a word beside the light. Use `Tally` (add `pill` for a chip in a table or heading) instead of a hand-made colored span.
- One accent, one job: burnt orange (`btn-cta`) marks the single main action of a region (a student's Clock In, Pick Up, Request Shift). The department color carries navigation and bars; tally colors carry status only. Do not use one color for two of these jobs on the same screen.
- People's own Text Size, High Contrast, Reduced Motion and Dark Mode choices are honored.

## Checking a change

1. No class from the "not used" list.
2. Look at it at 390px and 1280px, light and dark.
3. `npm run test:screens` (axe runs on every screen).

## Do and Don't

Short rules that keep new screens from drifting. Each came from a real review of CallTime or from the reference design systems on styles.refero.design.

Do
- Give one primary button per area. Everything else is secondary or a link.
- Use `Tally` for every status (Approved, Released, Late, Disabled). A word and a light together.
- Use the spacing, type and corner tables above. Check at 390px and 1280px, light and dark.
- Left-align body text, with lines no wider than reading width (`max-w-3xl`).
- Give a blank list one sentence and one action ("No shifts this week" and a button to Availability).

Don't
- Don't use orange for body links or decoration, only for a main action.
- Don't mix corner sizes inside one group of controls (all buttons 8, all cards 16, all tags 4).
- Don't stack a shadow on top of a border on the same card. Pick one.
- Don't make a status chip out of a plain colored `span`. Use `Tally`.
- Don't center body paragraphs. Page titles and empty states may be centered.
- Don't add a fourth accent color. Department color, burnt orange and the tally colors are the whole set.
