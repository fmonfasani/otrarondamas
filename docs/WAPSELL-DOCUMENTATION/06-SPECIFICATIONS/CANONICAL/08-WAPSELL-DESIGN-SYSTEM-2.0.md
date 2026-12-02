# Wapsell Design System 2.0

**Document ID:** DS-WAPSELL-002  
**Version:** 2.0.0  
**Status:** OWNER-APPROVED DESIGN DIRECTION — IMPLEMENTATION CONTRACT PENDING  
**Approval scope:** Visual direction, color roles, hierarchy, component principles and design-system architecture  
**Repository:** `fmonfasani/otrarondamas`  
**Canonical path:** `docs/WAPSELL-DOCUMENTATION/06-SPECIFICATIONS/CANONICAL/08-WAPSELL-DESIGN-SYSTEM-2.0.md`

> **Authority and limits.** This document records the owner's approval of the Wapsell Design System 2.0 visual and architectural direction. It is the canonical design direction for new UI work and for subsequent reconciliation of existing tokens. It does not claim that the system is implemented, that all color ramps have passed accessibility validation, or that the open CON-012 governance record and related implementation gates are automatically closed. No database schema, API, tenant persistence model, deployment or application migration is authorized by this document.

## 1. Product direction

Wapsell 2.0 uses a **light, warm, matte and neutral interface**, with a controlled set of expressive identity colors.

The interface must remain calm and readable during long operational sessions. Color expresses hierarchy, action and status; it must not become decorative noise.

### 1.1 Non-negotiable visual rule

- **Application/page backgrounds are light.** Use warm off-whites and matte neutral surfaces.
- **Cards and working surfaces are light.** Separate them through subtle borders, restrained elevation and spacing.
- **Text is primarily neutral.** Main text is near-black; secondary text is a readable neutral gray; tertiary text is used sparingly.
- **Dark backgrounds are reserved for visual assets** such as logos, icons, illustrations, image treatments and brand artwork. They are not the default page, dashboard, form, table or card background.
- **Identity colors are accents.** Terracotta, blue, green, yellow and red are applied according to semantic roles and controlled intensity scales.
- **No arbitrary color use.** Components consume semantic tokens, never choose unrelated HEX values locally.

## 2. Color system

### 2.1 Core identity palette

The following values establish the initial identity anchors. Existing values are retained where they are already present in the current Wapsell stylesheet; proposed values are explicitly marked.

| Palette | Anchor | Primary role | Status |
|---|---|---|---|
| Black / ink | `#141413` | Primary text, strong iconography, selected high-contrast artwork | Approved direction; exact neutral ramp to validate |
| Terracotta | `#D97757` | Primary action, brand accent, selected emphasis | Existing Wapsell CSS anchor |
| Blue | `#6A9BCC` | Secondary action, selected filters, informational emphasis | Existing Wapsell CSS anchor |
| Green | `#A8DB85` | Positive state, success, completed/available indicators | Existing Wapsell CSS anchor |
| Yellow | `#F5E07A` | Attention, highlights, pending/notice indicators | Existing Wapsell CSS anchor |
| Red | `#D96760` | Error, destructive action and critical alert | Proposed anchor; validate before production |
| Warm background | `#FAF9F5` | Main application canvas | Existing Wapsell CSS anchor |
| White surface | `#FFFEFD` | Cards, inputs and elevated content surfaces | Existing Wapsell CSS anchor |
| Secondary text | `#77746D` | Descriptions, metadata and supporting labels | Proposed semantic anchor |
| Neutral border | `#E8E4DC` | Default borders and separators | Proposed semantic anchor |

The values above are anchor values, not permission to hard-code them in components. Final foreground/background pairings must pass WCAG contrast checks. Where a pairing fails, use a darker/lighter tone from the same ramp; do not weaken text contrast to preserve a decorative color.

### 2.2 Neutral palette and surfaces

Neutral colors carry most of the interface.

| Semantic token | Intended use |
|---|---|
| `color.background.canvas` | Main page background; warm, light matte neutral |
| `color.background.subtle` | Secondary page regions and grouped sections |
| `color.surface.default` | Cards, panels and standard content surfaces |
| `color.surface.raised` | Dialogs, popovers and surfaces elevated above cards |
| `color.surface.sunken` | Inputs or recessed grouping only where useful |
| `color.text.primary` | Titles, values and main content; near-black |
| `color.text.secondary` | Descriptions, labels and metadata; neutral gray |
| `color.text.tertiary` | Low-priority supporting content; must remain readable |
| `color.text.disabled` | Disabled content; must remain distinguishable |
| `color.border.subtle` | Low-emphasis card boundaries |
| `color.border.default` | Standard component boundaries |
| `color.border.strong` | Emphasized boundaries and selected controls |
| `color.border.focus` | Visible keyboard focus indicator |

Do not use a colored background where a neutral surface and a semantic icon/badge provide the same information more clearly.

### 2.3 Color ramps and scale of use

Each identity color and the neutral palette has a controlled tonal ramp with these slots:

| Ramp slot | Usage |
|---|---|
| 50 | Very subtle tinted surface; large-area backgrounds only when contrast remains appropriate |
| 100 | Soft supporting surface, hover background or selected container |
| 200 | Soft border, separator or low-emphasis graphic |
| 300 | Decorative illustration and secondary graphic |
| 400 | Supporting icon or non-critical emphasis |
| 500 | Canonical identity anchor |
| 600 | Interactive/action tone when contrast requires a darker tone |
| 700 | Active, pressed or strong emphasis |
| 800 | High-contrast icon/text treatment |
| 900 | Dark visual asset or strongest tone in the family |

The ramp slots describe **intended intensity**, not a rule that every color must be used in every slot. The implementation must derive coherent ramps from the approved anchors using a perceptual color space (prefer OKLCH), then validate contrast for actual semantic pairings. Do not invent intermediate HEX values independently in individual applications.

### 2.4 Semantic color roles

- **Terracotta:** primary action, primary CTA and brand emphasis. Avoid using it for every link, badge and decorative detail.
- **Blue:** secondary actions, selected filter chips, informational states and navigation emphasis.
- **Green:** success, available/open/completed states. Green must not be the only signal; include text or icon semantics.
- **Yellow:** warning, pending attention and highlights. Use dark foreground text where needed.
- **Red:** errors, destructive actions and critical alerts. Reserve it for actual risk or failure.
- **Black/ink:** primary typography, high-contrast controls and visual assets.

Status semantics belong to the Core. Business-specific branding may not recolor success, warning, error, payment, order or stock states in a way that changes or obscures their meaning.

## 3. Typography and content hierarchy

Typography must be clear, neutral and operationally readable. Use the existing Inter/system font direction unless a later approved font evaluation replaces it. Do not allow tenant branding to reduce admin readability.

| Token | Initial size | Typical use |
|---|---:|---|
| `type.display` | 32 px | Rare hero/overview display |
| `type.heading.1` | 28 px | Page title |
| `type.heading.2` | 24 px | Main section title |
| `type.heading.3` | 20 px | Card/section heading |
| `type.body` | 16 px | Default content |
| `type.label` | 14 px | Labels and controls |
| `type.small` | 12 px | Metadata and helper text |
| `type.tiny` | 11 px | Exceptional dense metadata; never critical instructions |

Primary text uses the ink token. Secondary text uses the neutral secondary token. Tertiary text is limited to low-priority metadata. Weight, size and spacing establish hierarchy before introducing additional colors.

## 4. Spacing, shape, borders and elevation

### 4.1 Spacing scale

Use a 4 px base grid. Initial spacing tokens: 4, 8, 12, 16, 24, 32, 48 and 64 px. Components must use tokens rather than arbitrary one-off spacing.

### 4.2 Shape and radius

Use a restrained radius family: 6, 10, 14, 20, 28 and pill. Apply consistently:
- small radius for compact controls and inputs;
- medium radius for standard cards and panels;
- larger radius for prominent grouped surfaces where the visual reference calls for it;
- pill radius for chips, filter tabs and compact status badges.

Avoid rounding every nested element. Radius communicates component grouping and hierarchy.

### 4.3 Borders and elevation

- Prefer subtle neutral borders over heavy shadows.
- Use borders to define cards, inputs, tables and grouped toolbars.
- Use elevation only when a surface genuinely overlays another surface.
- Keep shadows soft and low-contrast.
- Focus indicators must be clearly visible and must not depend solely on a subtle border.

## 5. Component and interaction principles

All applications must consume the same Core component contracts. Components must expose semantic variants and interaction states, not arbitrary color props.

### 5.1 Foundation

Color tokens, typography, spacing, sizing, radius, borders, elevation, motion, breakpoints, focus and layering.

### 5.2 Reusable components

- Actions: Button, IconButton, Link, SplitButton.
- Forms: Input, SearchField, Select, Checkbox, Radio, Switch, DatePicker, Textarea.
- Navigation: Tabs, FilterTabs, Breadcrumbs, Sidebar, Pagination.
- Data display: Card, MetricCard, Table, List, Avatar, IconContainer.
- Feedback: Badge, StatusBadge, Alert, Toast, Tooltip, Skeleton, EmptyState.
- Commerce and operations: ProductCard, PriceDisplay, StockIndicator, OrderStatus, CashSummary and other domain components only when their contracts are established.

Each component defines default, hover, focus-visible, active/pressed, disabled, loading, selected, error and responsive behavior as applicable. Keyboard access and accessible names are mandatory.


### 5.4 Matte action treatments — practical examples

Action hierarchy must remain clear without using highly saturated fills across large button surfaces. Preserve the approved identity anchors; reduce visual intensity through semantic tints for secondary and destructive treatments.

| Action | Surface | Text / icon | Border | Behavior |
|---|---|---|---|---|
| Primary action | Terracotta anchor `#D97757` where contrast is validated; otherwise a contrast-safe tone from its ramp | High-contrast foreground | Transparent or matching tone | Main task completion or primary CTA |
| Informational / consult | Soft blue tint, illustrative value `#E8EEF2` | Muted blue, illustrative value `#49677E` | Subtle blue-neutral | Secondary action such as “Consultar información” |
| Destructive | Soft red tint, illustrative value `#F1E5E2` | Muted red, illustrative value `#89564E` | Subtle red-neutral | Destructive action such as “Eliminar producto”; pair with confirmation when impact warrants it |
| Neutral secondary | Warm neutral surface | Primary or secondary neutral text | Neutral border | Cancel, back, close or low-priority action |

The blue and red values in this table are **component-treatment examples**, not replacements for the approved blue and red identity anchors. They must be validated for contrast and should be represented as semantic component tokens (for example, `action.info.subtle` and `action.danger.subtle`), not hard-coded per screen.

Do not make every button terracotta. Do not use bright saturated blue or red fills for routine secondary/destructive actions. The button surface should be matte and restrained; reserve stronger tones for focus, pressed states, icons, borders or cases where contrast requires them.

**Example dashboard composition:** use a warm canvas (`#FAF9F5`), white-matte cards (`#FFFEFD`), near-black values (`#141413`), a terracotta primary CTA, soft-blue consultation action, soft-red destructive action, and small tinted icon containers for status/metrics. Keep the remaining interface neutral.

### 5.3 Dashboard reference pattern

The supplied inventory/dashboard screenshot is an approved **visual reference**, not a claim that its metrics or behaviors are implemented.

Its reusable pattern is:
1. top action area with quiet pill actions;
2. search field and filter tabs;
3. bulk-action toolbar with one terracotta primary action and a neutral secondary action;
4. light metric cards with subtle neutral borders;
5. compact colored icon containers using yellow, green, terracotta/red and blue;
6. large black metric values, clear labels and muted supporting descriptions.

The pattern should be reusable across catalog, orders, customers, cash and other operational modules. Domain-specific data, calculations, permissions and actions must come from their own approved contracts; visual reference values are illustrative only.


### 5.5 Visual reference board

A consolidated visual board was generated for Design System 2.0 to make the approved direction directly inspectable rather than relying only on written descriptions. It shows the identity palette and neutral tokens alongside five applied interface areas: Business Admin dashboard, product catalog/inventory, orders management, product form, and reusable components (buttons, badges, inputs, cards and alerts).

The board is a visual communication artifact and reference for composition, hierarchy, density, spacing and semantic color application. It is not a production screenshot, a pixel-perfect implementation contract, or evidence that the represented workflows/data are implemented. All sample names, amounts, counts, products and order states are illustrative. The written semantic tokens, accessibility requirements and domain contracts in this specification remain authoritative where the image is ambiguous or visually inconsistent.

**Visual reference asset:** generated board, 1536 × 1024. The board is attached to the conversation deliverable; the repository Markdown records its scope and interpretation. The binary image itself is not yet committed to the repository.

### 5.6 Applied interface examples

The following examples define how the visual direction should be composed in real operational screens. They are illustrative UI specifications, not implemented screens or approved business rules. Data, permissions, calculations and available actions must come from the relevant product contracts.

#### Example A — Business Admin dashboard

**Composition**
1. A light warm canvas using the semantic canvas background, with a persistent light sidebar and compact top bar.
2. Page heading “Resumen”, a short secondary description and one primary action aligned right.
3. Search field and period/filter controls below the heading.
4. Metric cards: “Ventas del día”, “Pedidos pendientes”, “Productos con bajo stock” and “Clientes activos”.
5. Each card uses a neutral white surface, thin border, near-black value, muted label and one small tinted icon container. Do not color the entire card.
6. A lower content area with a recent-orders table and stock/attention panel.
7. One terracotta primary CTA; secondary actions remain neutral or use soft semantic tints.

**Visual hierarchy**
- Page title: 28 px, near-black.
- Metric value: 24–28 px, semibold, near-black.
- Metric label: 14 px, secondary neutral.
- Supporting delta/help: 12 px, neutral; green/red only when the delta meaning is explicitly positive/negative.
- Cards: default surface, subtle border, medium radius, no heavy shadow.

| Dashboard element | Treatment |
|---|---|
| Main canvas | Warm light neutral #FAF9F5 |
| Metric card | White-matte #FFFEFD, subtle neutral border |
| Sales metric icon | Soft terracotta tint; not a terracotta full-card fill |
| Pending orders icon | Soft yellow tint with readable dark icon |
| Low stock icon | Soft red tint; pair with “Revisar stock” label |
| Active customers icon | Soft blue tint |
| Primary action | Terracotta CTA, contrast-validated |
| Secondary action | Neutral outline or soft blue informational treatment |

#### Example B — Product catalog / inventory

**Composition**
1. Header “Productos” with supporting text and a terracotta “Agregar producto” primary action.
2. Search field; category, status and stock filters appear as compact filter controls.
3. Toolbar displays selected-item count and contextual bulk actions only after selection.
4. Product list/table uses a neutral surface, thin separators and clear column alignment.
5. Product identity combines a small thumbnail, product name and muted SKU/category metadata.
6. Price and stock quantities remain near-black; stock state uses a semantic badge plus text.
7. Row actions are quiet icon buttons or a contextual menu, not multiple saturated buttons.

| Element | Example treatment |
|---|---|
| Product thumbnail | Small image on neutral background; consistent aspect ratio |
| Product name | 14–16 px, semibold, near-black |
| SKU/category | 12 px, secondary neutral |
| Price | 14 px, semibold, near-black; aligned consistently |
| Stock available | Soft green badge + “Disponible” |
| Low stock | Soft yellow/red badge according to severity + explicit text |
| Row actions | Neutral icon buttons; destructive action in menu or soft red treatment |
| Empty catalog | Neutral EmptyState with concise explanation and one primary CTA |

#### Example C — Orders table

**Composition**
- Page title “Pedidos”, period selector and search.
- Filter tabs: “Todos”, “Pendientes”, “En preparación”, “Enviados” and “Cancelados”.
- Table columns: order number, customer, date, total, payment status, fulfillment status and actions.
- Statuses use compact badges with text and optional icon; color alone never conveys state.
- Row hover uses a subtle neutral surface. Selected rows use restrained neutral/blue tint and a visible indicator.
- Destructive/cancel actions are separated from routine navigation and require confirmation when consequential.

| State | Visual treatment | Label example |
|---|---|---|
| Paid / completed | Soft green tint | “Pagado” / “Entregado” |
| Pending | Soft yellow tint | “Pendiente” |
| In process | Soft blue tint | “En preparación” |
| Failed / canceled | Soft red tint | “Fallido” / “Cancelado” |

The exact order-state model must be defined by the Orders domain contract. Labels above are presentation examples only.

#### Example D — Forms and data entry

**Composition**
- Form content sits on a light surface with a clear title, short instruction and grouped fields.
- Labels are visible above controls; placeholders are examples, not substitutes for labels.
- Required fields are indicated consistently. Helper text sits below the input in secondary neutral text.
- Inputs use white-matte backgrounds, subtle neutral borders and a clear focus ring.
- Validation errors use a soft red surface or red text/icon next to the field, with an explicit message.
- Primary submit is terracotta; cancel/back is neutral. Destructive actions are separated from the main submit action.

| Form state | Border / surface | Supporting behavior |
|---|---|---|
| Default | Neutral border, white surface | Label and optional helper text |
| Focus | Visible focus token; stronger border | Keyboard focus must be obvious |
| Error | Red semantic border/tint | Specific message explains how to fix it |
| Disabled | Neutral muted surface and text | Legible; not confused with read-only |
| Success | Neutral surface with concise green confirmation | Do not rely on green alone |

#### Example E — Button system

| Variant | Appearance | Appropriate use | Avoid |
|---|---|---|---|
| Primary | Terracotta fill with validated foreground contrast | Main action in a view or dialog | Multiple competing primary CTAs |
| Secondary | Neutral surface, neutral border and dark text | Cancel, back, low-priority actions | Bright saturated fill |
| Informational | Soft blue surface (#E8EEF2) and muted blue text (#49677E), illustrative | “Consultar información”, “Ver detalle” | Using blue for destructive or success actions |
| Destructive | Soft red surface (#F1E5E2) and muted red text (#89564E), illustrative | “Eliminar producto”, irreversible operations | Strong red fill for routine actions |
| Ghost / icon | Transparent or neutral hover surface | Inline actions and toolbar icons | Hiding accessible names/tooltips |

Button examples:
- **Primary:** “Guardar cambios” — terracotta CTA.
- **Secondary:** “Cancelar” — neutral outline.
- **Informational:** “Consultar información” — matte soft blue.
- **Destructive:** “Eliminar producto” — matte soft red; confirmation dialog when impact warrants it.
- **Disabled:** readable and visibly unavailable; do not communicate disabled state through opacity alone.

#### Example F — Cards, badges and icon containers

- **Metric card:** white-matte surface, thin border, one icon container, one dominant value, one concise label and optional supporting delta.
- **Product card:** neutral surface, product image, name, category, price and stock badge; actions remain visually subordinate.
- **Status badge:** compact pill with semantic tint, readable text and optional icon. Badge colors never replace the status label.
- **Icon container:** small tinted square/circle around a line icon. Tint is a supporting cue; icon and adjacent label carry meaning.
- **Alert:** neutral container with semantic icon and concise title/body. Use a stronger colored border or tint only for warning/error severity.

#### Example G — Responsive behavior

- Desktop Admin: persistent sidebar, full table columns, metric cards in a four-column grid when space permits.
- Tablet: sidebar may collapse to compact navigation; metric cards reflow to two columns; filters wrap without clipping.
- Mobile: navigation becomes a compact menu; metric cards stack or use two columns only when legible; tables become designed row cards or horizontally scrollable regions with clear affordance.
- Touch targets, focus visibility, text zoom and content order remain usable at every breakpoint.

## 6. Dark surfaces and visual assets

Dark backgrounds may be used for:
- logo lockups and brand marks;
- icon tiles or icon artwork where a dark treatment improves legibility;
- illustrations, promotional images and graphic compositions;
- approved branded assets.

Dark backgrounds are **not** the default for:
- page/application canvas;
- operational dashboards;
- cards, tables, forms or navigation surfaces;
- large reading areas or text-heavy documents.

When a logo or icon is placed on a dark visual tile, the asset must use a deliberate contrast-safe foreground. Do not invert the whole application theme to achieve this treatment.

## 7. Design System architecture and token ownership

The architecture is:

1. **Primitive tokens:** raw color ramps, typography families, spacing, dimensions, radii, borders, shadows and motion values.
2. **Semantic tokens:** background, surface, text primary/secondary/tertiary, border, focus, action, information and status roles.
3. **Component tokens/contracts:** component-specific sizing, spacing, states and semantic variants.
4. **Experience patterns:** reusable customer and admin compositions built from Core components.
5. **Business Brand Theme:** constrained customer-facing configuration that maps approved Business values onto supported Core semantic slots.

The Core owns structure, accessibility, responsive behavior, interaction semantics and critical status meanings. A Business Brand may configure its customer-facing logo/assets, approved palette, curated typography and allow-listed variants. It cannot inject CSS/HTML/JavaScript, replace Core components, alter operational semantics or reduce accessibility.

There must be one canonical token registry. CSS variables, TypeScript exports and any framework-specific theme configuration must be generated from or kept mechanically aligned with that registry. A manually duplicated CSS and TypeScript palette is not an acceptable long-term source-of-truth arrangement.

### 7.1 Application boundaries

- Admin is clarity-forward and uses the neutral Wapsell operational shell.
- Customer storefronts may express the published Business Brand more prominently.
- Shared components and tokens remain common; navigation and experience patterns remain purpose-specific.
- The current repository implementation must be inventoried before choosing which existing package becomes the canonical owner. This specification does not assume that a historical package or component library is actively consumed.

## 8. Accessibility and quality gates

Before any palette or component release:
- validate WCAG 2.2 AA contrast for text, controls, focus and meaningful graphics;
- validate all semantic foreground/background pairings, including hover, selected, disabled and error states;
- never communicate status using color alone;
- preserve keyboard navigation, visible focus, semantic markup, accessible names and reduced-motion preferences;
- verify responsive behavior, zoom and touch target usability;
- run visual regression checks on representative light surfaces and colored states.

The palette anchor values are approved as direction; derived shades and final pairings remain subject to these gates.

## 9. Migration and adoption rules

1. Inventory all existing token sources and their consumers before changing code.
2. Treat this document as the target visual direction; do not silently mix the old yellow/brown package palette with the current terracotta/blue/green/yellow Wapsell CSS palette.
3. Establish the canonical token registry and generate application-specific outputs from it.
4. Migrate shared primitives and components before migrating individual screens.
5. Migrate Admin patterns first where operational reuse is highest, then customer-facing patterns with the Brand Theme boundary.
6. Preserve current behavior and domain contracts during visual migration. A design-system task must not change business logic, APIs, authorization, schema or persistence.
7. Add token, component, accessibility and visual regression tests.
8. Remove obsolete duplicate tokens only after repository-wide usage checks prove they are unused.

No bulk replacement of HEX values is permitted as a migration strategy.

## 10. Decisions and remaining work

### Approved by this document

- Light, warm, matte, neutral interface surfaces.
- Dark backgrounds reserved for visual assets and selected icon treatments, not general application surfaces.
- Near-black primary text and neutral secondary/tertiary text hierarchy.
- Identity palette direction: black, terracotta, blue, green, yellow and red.
- Semantic color roles and controlled tonal ramp usage.
- Reusable Core components and experience patterns.
- Separation between Wapsell Design System Core and constrained Business Brand Theme.
- Supplied dashboard screenshot as a visual reference pattern.

### Still requiring verification or separate approval

- Final derived HEX values for all ramp slots and contrast-tested pairings.
- Exact canonical package/file ownership after current dependency and usage inspection.
- Final font licensing and curated font catalogue for Business Brand.
- Dark mode support, if any; this document does not require a dark application theme.
- Brand asset storage, AI generation providers, routing, consent, cost controls and lifecycle.
- Brand persistence, revision/publication storage and API contracts.
- Mapping of this decision into the project decision register and formal CON-012 closure evidence.

## 11. Acceptance criteria for Design System 2.0

- **DS20-AC-01:** Admin page, dashboard, forms, tables and cards use light matte neutral surfaces by default.
- **DS20-AC-02:** Dark surfaces are limited to approved visual assets/icon treatments and do not become general page/card backgrounds.
- **DS20-AC-03:** Primary text is near-black; secondary and tertiary text use defined neutral semantic roles.
- **DS20-AC-04:** Terracotta, blue, green, yellow and red have documented semantic roles and controlled tonal ramps.
- **DS20-AC-05:** All component color usage resolves through semantic tokens; no arbitrary component-level HEX values.
- **DS20-AC-06:** Shared components implement consistent borders, radius, spacing, typography and interaction states.
- **DS20-AC-07:** All final semantic pairings pass WCAG 2.2 AA contrast requirements.
- **DS20-AC-08:** Customer Brand configuration cannot override Core accessibility, status semantics or interaction behavior.
- **DS20-AC-09:** The dashboard reference pattern can be composed from reusable Core components.
- **DS20-AC-10:** Token sources are mechanically aligned and do not drift between CSS, TypeScript and framework configuration.

## 12. Related canonical documents

- [Branding & Customer Experience Specification](06-BRANDING-AND-EXPERIENCE-SPEC.md) — Business Brand behavior, assets and customer-facing experience.
- [Experience Platform & Interface System Specification](07-EXPERIENCE-PLATFORM-AND-INTERFACE-SYSTEM-SPEC.md) — customer/admin boundaries, navigation and cross-interface experience.
- [Figma Design Traceability Register](../../10-TRACEABILITY/10-FIGMA-DESIGN-TRACEABILITY.md) — evidence mapping for Figma frames.
- Decision D-004 / conflict CON-012 — formal reconciliation and closure remain tracked in project governance artifacts.
