## Overview

Claude.com is the warmest, most editorial interface in the AI-product category. The base atmosphere is a **tinted cream canvas** (`{colors.canvas}` — #faf9f5) — distinctly warm, deliberately not the cool gray-white that every other AI brand uses. Headlines run a **slab-serif display** ("Copernicus" / Tiempos Headline) at weight 400 with negative letter-spacing, paired with **StyreneB / Inter** body sans. The combination feels like a literary publication, not a SaaS marketing page.

Brand voltage comes from the **cream + coral pairing** — coral (`{colors.primary}` — #cc785c) is the signature Anthropic accent, used on every primary CTA, on the brand wordmark, and on full-bleed callout cards. The coral is warm, slightly muted, never cyan/blue — a deliberate counter-positioning against OpenAI's cool slate, Google's saturated blue, and Microsoft's corporate cyan.

The system has three surface modes that alternate page-by-page:
1. **Cream canvas** (`{colors.canvas}`) — default body floor
2. **Light cream cards** (`{colors.surface-card}`) — feature card backgrounds
3. **Dark navy product surfaces** (`{colors.surface-dark}`) — code editor mockups, model showcase cards, pre-footer CTAs, footer itself

The dark surfaces are where Claude shows its product chrome — code blocks, terminal output, model comparison tables, agentic-flow diagrams. The cream-to-dark contrast is the page's pacing rhythm.

**Key Characteristics:**
- Warm cream canvas (`{colors.canvas}` — #faf9f5) with dark warm-ink text (`{colors.ink}` — #141413). The brand's defining color choice.
- Coral primary CTA (`{colors.primary}` — #cc785c). Used scarcely on individual buttons, generously on full-bleed coral callout cards.
- Slab-serif display headlines via Copernicus / Tiempos Headline at weight 400 with negative letter-spacing. Pairs with humanist sans body for a literary editorial voice.
- Dark navy product mockup cards (`{colors.surface-dark}` — #181715) carrying code blocks, terminal panels, model comparison data — the brand shows the product chrome at scale rather than abstract marketing illustrations.
- Light cream feature cards (`{colors.surface-card}` — #efe9de) — slightly darker than canvas, used for content-driven feature explanations.
- Anthropic radial-spike mark — a small black asterisk-like glyph (4-spoke radial) — appears as the brand wordmark prefix and as a content marker.
- Border radius is hierarchical: `{rounded.md}` (8px) for buttons + inputs, `{rounded.lg}` (12px) for content + product cards, `{rounded.xl}` (16px) for the hero illustration container, `{rounded.pill}` for badges.
- Section rhythm `{spacing.section}` (96px) — modern-SaaS standard. Internal card padding stays generous at `{spacing.xl}` (32px).

## Colors

### Brand & Accent
- **Coral / Primary** (`{colors.primary}` — #cc785c): The signature Anthropic warm coral. Used on every primary CTA background, on full-bleed coral callout cards, on the brand wordmark accent. The most-recognized Anthropic color outside of the spike-mark logo.
- **Coral Active** (`{colors.primary-active}` — #a9583e): The press / hover-darker variant.
- **Coral Disabled** (`{colors.primary-disabled}` — #e6dfd8): A desaturated cream-tinted disabled state.
- **Accent Teal** (`{colors.accent-teal}` — #5db8a6): Used sparingly on secondary product surfaces (terminal status indicators, "active connection" dots in connectors page).
- **Accent Amber** (`{colors.accent-amber}` — #e8a55a): A small companion warm-tone used on category badges and inline highlights.

### Surface
- **Canvas** (`{colors.canvas}` — #faf9f5): The default page floor. Tinted cream — warm, deliberately not pure white.
- **Surface Soft** (`{colors.surface-soft}` — #f5f0e8): Section dividers, very-soft band backgrounds.
- **Surface Card** (`{colors.surface-card}` — #efe9de): Feature cards, content cards. One step darker than canvas.
- **Surface Cream Strong** (`{colors.surface-cream-strong}` — #e8e0d2): A strongest-cream variant used on selected category tabs and emphasized section bands.
- **Surface Dark** (`{colors.surface-dark}` — #181715): Code editor mockups, model showcase cards, footer. The dominant dark surface.
- **Surface Dark Elevated** (`{colors.surface-dark-elevated}` — #252320): Elevated cards inside dark bands (settings panels in mockups).
- **Surface Dark Soft** (`{colors.surface-dark-soft}` — #1f1e1b): Slightly lighter dark, used for code block backgrounds inside larger dark cards.
- **Hairline** (`{colors.hairline}` — #e6dfd8): The 1px border tone on cream surfaces. Same hex as `{colors.primary-disabled}` — borders feel like one elevation step rather than ink lines.
- **Hairline Soft** (`{colors.hairline-soft}` — #ebe6df): Barely-visible divider used inside the same band.

### Text
- **Ink** (`{colors.ink}` — #141413): All headlines and primary text. Warm dark, slightly off-pure-black.
- **Body Strong** (`{colors.body-strong}` — #252523): Emphasized paragraphs, lead text.
- **Body** (`{colors.body}` — #3d3d3a): Default running-text color.
- **Muted** (`{colors.muted}` — #6c6a64): Sub-headings, breadcrumbs, footer-adjacent secondary text.
- **Muted Soft** (`{colors.muted-soft}` — #8e8b82): Captions, fine-print, copyright lines.
- **On Primary** (`{colors.on-primary}` — #ffffff): Text on coral buttons.
- **On Dark** (`{colors.on-dark}` — #faf9f5): Cream-tinted white used on dark surfaces (echoes the canvas tone).
- **On Dark Soft** (`{colors.on-dark-soft}` — #a09d96): Footer body text, secondary labels in dark mockups.

### Semantic
- **Success** (`{colors.success}` — #5db872): Green status dots, "available" indicators.
- **Warning** (`{colors.warning}` — #d4a017): Warning callouts (rare on marketing surfaces).
- **Error** (`{colors.error}` — #c64545): Validation errors.

## Typography

### Font Family
The system runs **Copernicus** (or **Tiempos Headline** as substitute) as the slab-serif display face for headlines, and **StyreneB** (or **Inter** as substitute) as the humanist sans for body, navigation, and UI labels. **JetBrains Mono** handles code blocks. The fallback stack walks `Tiempos Headline, Garamond, "Times New Roman", serif` for display and `Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif` for body.

The display/body split is editorial:
- Copernicus serif (weight 400, negative tracking) → h1, h2, h3, hero display
- StyreneB sans (weight 400-500) → body, navigation, buttons, captions, labels
- JetBrains Mono → all code blocks and terminal text

### Hierarchy

| Token                            | Size | Weight | Line Height | Letter Spacing | Use                                                          |
| -------------------------------- | ---- | ------ | ----------- | -------------- | ------------------------------------------------------------ |
| `{typography.display-xl}`        | 64px | 400    | 1.05        | -1.5px         | Homepage h1 ("Meet your thinking partner") — Copernicus serif |
| `{typography.display-lg}`        | 48px | 400    | 1.1         | -1px           | Section heads — Copernicus                                   |
| `{typography.display-md}`        | 36px | 400    | 1.15        | -0.5px         | Sub-section heads, model names — Copernicus                  |
| `{typography.display-sm}`        | 28px | 400    | 1.2         | -0.3px         | Pricing tier names, callout headlines — Copernicus           |
| `{typography.title-lg}`          | 22px | 500    | 1.3         | 0              | Pricing plan size labels — StyreneB                          |
| `{typography.title-md}`          | 18px | 500    | 1.4         | 0              | Feature card titles, intro paragraphs                        |
| `{typography.title-sm}`          | 16px | 500    | 1.4         | 0              | Connector tile titles, list labels                           |
| `{typography.body-md}`           | 16px | 400    | 1.55        | 0              | Default running-text — StyreneB                              |
| `{typography.body-sm}`           | 14px | 400    | 1.55        | 0              | Footer body, fine-print                                      |
| `{typography.caption}`           | 13px | 500    | 1.4         | 0              | Badge labels, captions                                       |
| `{typography.caption-uppercase}` | 12px | 500    | 1.4         | 1.5px          | Category tags, "NEW" badges                                  |
| `{typography.code}`              | 14px | 400    | 1.6         | 0              | Code blocks — JetBrains Mono                                 |
| `{typography.button}`            | 14px | 500    | 1.0         | 0              | Standard button labels                                       |
| `{typography.nav-link}`          | 14px | 500    | 1.4         | 0              | Top-nav menu items                                           |

### Principles
Display sizes use weight 400 (regular), never bold. Negative letter-spacing (-0.3 to -1.5px) is essential — Copernicus without it reads as off-brand. The serif character is what gives Anthropic its literary, considered voice; switching to a sans-serif display would make Claude feel like every other AI tool.

Body type stays at weight 400 for paragraphs, weight 500 for labels and emphasized phrases. The sans body is humanist (StyreneB) — never geometric. Inter is an acceptable substitute because of its similar humanist proportions; Helvetica or Arial would be too neutral and break the warm-editorial feel.

### Note on Font Substitutes
If Copernicus / Tiempos Headline is unavailable, **Cormorant Garamond** at weight 500 with -0.02em letter-spacing is the closest open-source approximation. **EB Garamond** is a fallback. For StyreneB, **Inter** is the closest match — both are humanist sans designed for screen reading. **Söhne** is another close alternative if licensed.

## Layout

### Spacing System
- **Base unit:** 4px.
- **Tokens:** `{spacing.xxs}` 4px · `{spacing.xs}` 8px · `{spacing.sm}` 12px · `{spacing.md}` 16px · `{spacing.lg}` 24px · `{spacing.xl}` 32px · `{spacing.xxl}` 48px · `{spacing.section}` 96px.
- **Section padding:** `{spacing.section}` (96px) — modern-SaaS rhythm.
- **Card internal padding:** `{spacing.xl}` (32px) for feature cards, pricing tier cards, model comparison cards; `{spacing.lg}` (24px) for code-window cards and connector tiles.
- **Callout / CTA bands:** `{spacing.xxl}` (48px) inside coral callout cards; 64px inside the larger dark CTA band.

### Grid & Container
- **Max content width:** ~1200px centered.
- **Editorial body:** Single 12-column grid; hero often uses 6/6 split (h1 left, illustration right).
- **Feature card grids:** 3-up at desktop, 2-up at tablet, 1-up at mobile.
- **Connector tile grids:** 4-up or 6-up at desktop, 2-up at tablet, 1-up at mobile.
- **Pricing grid:** 3-up at desktop (Free / Pro / Team / Enterprise often), 1-up at mobile.

### Whitespace Philosophy
The cream canvas + serif display + generous internal padding create an editorial pacing — Claude reads like a long-form magazine column rather than a marketing template. Whitespace between bands stays uniform at 96px; whitespace inside cards is generous (32px), letting type breathe.

## Elevation & Depth

| Level              | Treatment                                      | Use                                                          |
| ------------------ | ---------------------------------------------- | ------------------------------------------------------------ |
| Flat               | No shadow, no border                           | Body sections, top nav, hero bands                           |
| Soft hairline      | 1px `{colors.hairline}` border                 | Inputs, sub-nav, occasionally on cards                       |
| Cream card         | `{colors.surface-card}` background — no shadow | Feature cards, content cards                                 |
| Dark surface card  | `{colors.surface-dark}` background — no shadow | Code editor mockups, model showcase cards                    |
| Subtle drop shadow | Faint shadow at low alpha                      | Hover-elevated states (the system uses `0 1px 3px rgba(20,20,19,0.08)` rarely) |

The elevation philosophy is **color-block first, shadow rare**. Most depth comes from the cream-vs-dark surface contrast. Shadows are minimal. The dark surface mockups have their own internal product chrome (code editor scrollbars, line numbers, syntax highlighting) which adds detail without needing external shadows.

### Decorative Depth
- The Anthropic spike-mark glyph (4-spoke radial asterisk) appears as a small black mark in the brand wordmark and inline as a content marker.
- Code editor mockups carry their own internal depth: syntax-highlighted text in muted blues / oranges / grays, line numbers in `{colors.muted-soft}`, status bars at the bottom in `{colors.surface-dark-elevated}`.
- Some hero illustrations use simple line-art with coral and dark-navy strokes on cream — minimal, hand-drawn-feeling, never photorealistic.

## Shapes

### Border Radius Scale

| Token            | Value        | Use                                                          |
| ---------------- | ------------ | ------------------------------------------------------------ |
| `{rounded.xs}`   | 4px          | Reserved for badge accents and tiny dropdowns                |
| `{rounded.sm}`   | 6px          | Small inline buttons, dropdown items                         |
| `{rounded.md}`   | 8px          | Standard CTA buttons, text inputs, category tabs             |
| `{rounded.lg}`   | 12px         | Content cards (feature, pricing, code-window, model-comparison) |
| `{rounded.xl}`   | 16px         | Hero illustration container, the larger marquee components   |
| `{rounded.pill}` | 9999px       | Badge pills, "NEW" tags                                      |
| `{rounded.full}` | 9999px / 50% | Avatar substitutes, icon buttons                             |

### Photography & Illustrations
Claude's hero rarely uses photography. Instead it uses:
- Simple line-art illustrations with coral + dark-navy strokes on the cream canvas
- Code editor mockups (the dominant "hero" treatment on developer-focused pages)
- Terminal output mockups with monospace text on dark
- Model comparison cards (Opus / Sonnet / Haiku) with abstract geometric thumbnails

When photography is used (rare — mostly testimonials), avatars crop to perfect circles at 40px diameter.

## Components

### Top Navigation

**`top-nav`** — Cream nav bar pinned to the top of every page. 64px tall, `{colors.canvas}` background. Carries the Anthropic spike-mark + "Claude" wordmark at left, primary horizontal menu (Product, Solutions, Use Cases, Pricing, Research, Company) center-left, right-side cluster with "Sign in" text-link, "Try Claude" `{component.button-primary}` (coral). Menu items in `{typography.nav-link}` (StyreneB 14px / 500).

### Buttons

**`button-primary`** — The signature coral CTA. Background `{colors.primary}` (#cc785c), text `{colors.on-primary}` (white), type `{typography.button}` (StyreneB 14px / 500), padding 12px × 20px, height 40px, rounded `{rounded.md}` (8px). Active state `button-primary-active` darkens to `{colors.primary-active}` (#a9583e).

**`button-secondary`** — Cream button with hairline outline. Background `{colors.canvas}`, text `{colors.ink}`, 1px hairline border, same padding + height + radius as primary.

**`button-secondary-on-dark`** — Used over `{colors.surface-dark}` cards. Background `{colors.surface-dark-elevated}` (#252320), text `{colors.on-dark}`. Stays dark — the system never inverts to a light secondary on dark surfaces.

**`button-text-link`** — Inline text button, no background. Used for "Sign in" in the top nav and inline CTA links.

**`button-icon-circular`** — 36px circular icon button. Background `{colors.canvas}`, hairline border, ink-color icon. Used for carousel arrows, share, "view more".

**`text-link`** — Inline body links in `{colors.primary}` (the coral). Underlined on press; the coral inline link is one of the system's most distinctive small details.

### Cards & Containers

**`hero-band`** — Cream-canvas hero with a 6-6 grid: h1 + sub-headline + button row on the left, hero illustration card or product mockup card on the right. Vertical padding `{spacing.section}` (96px).

**`hero-illustration-card`** — A larger card holding the hero's right-side artifact — sometimes a coral-stroke line illustration on cream background, sometimes a dark code editor mockup. Background `{colors.canvas}` or `{colors.surface-dark}` depending on context, rounded `{rounded.xl}` (16px).

**`feature-card`** — Used in 3-up feature grids. Background `{colors.surface-card}` (#efe9de — slightly darker cream), rounded `{rounded.lg}` (12px), internal padding `{spacing.xl}` (32px). Carries a small icon at top, an `{typography.title-md}` headline, and a body description in `{typography.body-md}`.

**`product-mockup-card-dark`** — Dark navy card showing actual Claude product chrome (chat interface, code editor, agent controls). Background `{colors.surface-dark}`, rounded `{rounded.lg}`, internal padding `{spacing.xl}` (32px). Carries text labels in `{colors.on-dark}` and product UI fragments below.

**`code-window-card`** — A specialized dark card showing a code editor with line numbers, syntax-highlighted code in `{typography.code}` (JetBrains Mono), and sometimes a "Run" button or terminal output panel below. Background `{colors.surface-dark}` with `{colors.surface-dark-soft}` for the inner code block, rounded `{rounded.lg}`, padding `{spacing.lg}` (24px). The signature visual element of Claude Code product pages.

**`model-comparison-card`** — Used on the homepage's "Which problem are you up against?" section comparing Opus / Sonnet / Haiku. Background `{colors.canvas}` with hairline border, rounded `{rounded.lg}`, internal padding `{spacing.xl}` (32px). Carries the model name, a short capability blurb, and a `{component.text-link}` to learn more.

**`pricing-tier-card`** — Standard tier card. Background `{colors.canvas}` with hairline border, rounded `{rounded.lg}`, padding `{spacing.xl}` (32px). Carries the plan name in `{typography.title-lg}` (StyreneB), price in `{typography.display-sm}` (Copernicus serif!), feature checklist in `{typography.body-md}`, and a `{component.button-primary}` at the bottom.

**`pricing-tier-card-featured`** — The featured tier (typically "Pro" or "Team"). Background flips to `{colors.surface-dark}`, text inverts to `{colors.on-dark}`. The dark surface IS the featured-tier signal.

**`callout-card-coral`** — A full-bleed coral card carrying a major call-to-action. Background `{colors.primary}` (#cc785c), text `{colors.on-primary}` (white), rounded `{rounded.lg}`, padding `{spacing.xxl}` (48px). The coral surface IS the voltage; the CTA inside uses an inverted button style (cream/canvas button on coral).

**`connector-tile`** — Used on the connectors page's integration grid. Background `{colors.canvas}` with hairline border, rounded `{rounded.lg}`, padding 20px. Each tile carries a logo at top, a `{typography.title-sm}` connector name, and a short description.

### Inputs & Forms

**`text-input`** — Standard text input. Background `{colors.canvas}`, text `{colors.ink}`, type `{typography.body-md}`, rounded `{rounded.md}` (8px), padding 10px × 14px, height 40px. 1px hairline border in `{colors.hairline}`.

**`text-input-focused`** — Focus state. Border thickens or shifts to `{colors.primary}` (coral) for emphasis. Carries a 3px coral-at-15%-alpha outer ring.

**`cookie-consent-card`** — Bottom-right floating dark cookie banner. Background `{colors.surface-dark}`, text `{colors.on-dark}`, rounded `{rounded.lg}`, padding `{spacing.lg}` (24px). One of the few places dark surface appears at small scale on cream pages.

### Tags / Badges

**`badge-pill`** — Small pill label used for category tags. Background `{colors.surface-card}`, text `{colors.ink}`, type `{typography.caption}` (13px / 500), rounded `{rounded.pill}`, padding 4px × 12px.

**`badge-coral`** — Coral-fill badge for "NEW", "BETA", featured highlights. Background `{colors.primary}`, text `{colors.on-primary}`, type `{typography.caption-uppercase}` (12px / 500 / 1.5px tracking), rounded `{rounded.pill}`, padding 4px × 12px.

### Tab / Filter

**`category-tab`** + **`category-tab-active`** — Used in sub-nav rows on solutions / connectors pages. Inactive: transparent background, `{colors.muted}` text. Active: `{colors.surface-card}` background, `{colors.ink}` text. Padding 8px × 14px, rounded `{rounded.md}`.

### CTA / Footer

**`cta-band-coral`** — A pre-footer "Try Claude" CTA card. Full-width coral fill, white type, rounded `{rounded.lg}`, padding 64px. Carries an h2 in `{typography.display-sm}` (still serif!), a sub-line, and a cream-button CTA.

**`cta-band-dark`** — Alternative pre-footer band on developer-focused pages. Background `{colors.surface-dark}`, text `{colors.on-dark}`, rounded `{rounded.lg}`, padding 64px. Often pairs with a code-window card.

**`footer`** — Dark navy footer that closes every page. Background `{colors.surface-dark}` (#181715), text `{colors.on-dark-soft}`. 4-column link list at desktop covering Product / Company / Resources / Legal. Vertical padding 64px. The Anthropic spike-mark + "Anthropic" wordmark sits at the top in `{colors.on-dark}`. The footer never inverts.

## Do's and Don'ts

### Do
- Anchor every page on the cream canvas. Pure white reads as "any other AI tool"; the warm tint is the brand differentiator.
- Use Copernicus serif for every display headline. Pair with StyreneB sans body. Negative letter-spacing on display sizes is non-negotiable.
- Reserve `{colors.primary}` (coral) for primary CTAs and full-bleed `{component.callout-card-coral}` moments. Don't paint accent moments coral elsewhere.
- Use `{component.product-mockup-card-dark}` and `{component.code-window-card}` to show actual Claude product chrome. Don't paint marketing illustrations of code when you can show real code.
- Pair `{component.feature-card}` (cream) with `{component.product-mockup-card-dark}` (navy) in alternating bands. The cream-to-dark rhythm is the brand's pacing mechanism.
- Use the Anthropic spike-mark glyph as the brand wordmark prefix. Never invert the mark to white-on-dark within the wordmark itself.
- Apply `{spacing.section}` (96px) between major bands.

### Don't
- Don't use cool grays or pure white for canvas. Cream is the brand.
- Don't bold serif display weight. Copernicus at 700 reads as bombastic; the system stays at 400.
- Don't use cool blue or saturated cyan as a brand accent. The coral is the brand voltage.
- Don't put coral everywhere. The coral is scarce on individual elements and generous only on full-bleed coral callout cards.
- Don't use Inter for display headlines. The serif character is the brand voice.
- Don't repeat the same surface mode in two consecutive bands. The pacing alternates: cream → cream-card → dark-mockup → cream → coral-callout → dark-footer.
- Don't add hover state styling beyond what the system already encodes — primary darkens on press; nothing else changes.

## Responsive Behavior

### Breakpoints

| Name    | Width       | Key Changes                                                  |
| ------- | ----------- | ------------------------------------------------------------ |
| Mobile  | < 768px     | Hamburger nav; hero h1 64→32px; hero-illustration-card stacks below content; feature grids 1-up; connector tiles 2-up; pricing 1-up; footer 4 cols → 1 |
| Tablet  | 768–1024px  | Top nav stays horizontal but tightens; feature cards 2-up; connector tiles 3-up; pricing 2-up |
| Desktop | 1024–1440px | Full top-nav with all menu items; 3-up feature cards; 4-up or 6-up connector tiles; 3-up pricing tiers |
| Wide    | > 1440px    | Same as desktop with more outer breathing room; max content width caps at 1200px |

### Touch Targets
- `{component.button-primary}` at minimum 40 × 40px.
- `{component.button-icon-circular}` at exactly 36 × 36 — slightly under WCAG 44 but visually centered.
- `{component.text-input}` height is 40px.
- Connector tile entire card area is tappable; effective tap area >> 44px.

### Collapsing Strategy
- Top nav collapses to hamburger at < 768px; menu opens as a full-screen cream sheet.
- Hero band's 6-6 grid collapses to single-column on mobile — h1 + sub-head + buttons first, then the illustration / mockup card below.
- Feature grids reduce columns rather than scaling cards down.
- Pricing tier cards collapse 4 → 2 → 1; featured-tier dark surface stays visually distinct at every breakpoint.
- Code-window cards retain code legibility at every breakpoint by allowing horizontal scroll within the card rather than wrapping code lines.

### Image Behavior
- Code blocks inside dark mockups stay at fixed font-size; horizontal scroll on mobile rather than wrapping.
- Hero illustrations scale proportionally; line-art strokes thin slightly on mobile.
- Avatar photos in testimonials crop to circles at every breakpoint.

## Iteration Guide

1. Focus on ONE component at a time. Reference its YAML key (`{component.feature-card}`, `{component.code-window-card}`).
2. Variants of an existing component (`-active`, `-disabled`, `-focused`) live as separate entries in `components:`.
3. Use `{token.refs}` everywhere — never inline hex.
4. Never document hover. Default and Active/Pressed states only.
5. Display headlines stay Copernicus serif 400 with negative tracking. Body stays StyreneB / Inter 400. The split is unbreakable.
6. Cream + coral + dark navy is the trinity. Don't introduce a fourth surface tone (no purple cards, no green sections).
7. When in doubt about emphasis: bigger Copernicus serif before bolder weight.

## Desktop Workspace Pointer Feedback

For the knowledge-work client, this section supersedes the marketing-surface restriction on hover styles above.

- Clickable navigation rows, result cards, options and neutral controls share background-only pointer feedback. Do not apply it to non-interactive prose or badges.
- Use `interaction_hover` (#F2EDE4 light, #221F1B dark) for neutral hover, weaker than persistent selection. Selected targets retain their existing selection background. Pressed neutral targets use `surface_cream_strong`.
- Enter and leave over 100 ms with EaseOut. No scaling, elevation, added shadow, border-width changes or text reflow. Content transitions remain separate.
- For transparent resting backgrounds, use `interaction_hover_clear` (the hover RGB with zero alpha), not transparent black; otherwise color interpolation can darken the surface before highlighting it.
- Disabled controls have no hover/press feedback. Keyboard focus remains independent and visible. Nested actions keep their own hit targets and must not activate the surrounding card.
- Touch-only input must not leave a hover state behind; pointer hover applies wherever a mouse or trackpad is connected, including tablets.
- System-owned editor context menus retain native row layout, shortcut labels and pointer feedback, including secure paste; do not mix custom row highlights or overlays into them.

## 公共界面实现

Web 的公共入口在 `study-log-web/packages/ui`。组件与交互从 `@study-log/ui` 导入，全局样式在应用根布局引入一次 `@study-log/ui/styles/ui.css`。桌面启动页也读取这里的主题和控件样式。公共包只处理界面状态，业务数据、权限与请求留在应用层。

在 `study-log-web` 执行 `npm run ui:preview` 可在本机查看开发用组件页。安装 Playwright 的 Chromium 和 WebKit 后运行 `npm run test:ui`，检查不同窗口下的键盘焦点、弹窗边界和反馈。组件页不随应用发布。

需要在其他构建中使用时，运行 `npm run pack:ui -- <输出目录>`。压缩包包含 TSX 源码、样式、图标、字体和许可，使用方需编译 TSX 并提供对应的静态资源。固定包版本和完整性，升级时同步更新锁文件。变动包内文件需递增版本，在 `scripts/ui-integrity.json` 追加构建输出的 SHA-512。旧版本的校验值保留，验收时重新打包核对。

鸿蒙两种窗口模式从 `@study-log/arkui` 引用同一套原生实现。系统内容区默认避让顶部状态栏，只有背景允许延伸。窗口监听、桌面标题栏、底部手势区和键盘状态由 `WorkspaceWindow` 管理。底部固定控件、滚动区和弹窗分别使用共享的面板、滚动和弹窗组件。页面不再设置单独的系统边距，也不重复监听窗口变化。

## 工作台弹窗

Web 页面按任务选用公共组件。确认操作使用 `ConfirmDialog`，底部操作使用 `Sheet`，设置使用 `SettingsWindow`。普通窗口通过 `Dialog` 声明用途。只有业务需要异步关闭或自定义标题栏时才直接使用 `DialogFrame`。正文在 `ui-dialog-content` 内滚动，固定操作放入 `ui-dialog-actions`。外层的定位、可用视口、滚动锁、焦点恢复和关闭动画由公共包维护。

| 用途 | 适用场景 | 尺寸依据 |
|---|---|---|
| compact | 单一输入 | 窗口宽度的 31%，常规范围 420 至 488 px |
| form | 普通表单 | 窗口宽度的 37%，常规范围 480 至 576 px |
| detail | 详情 | 窗口宽度的 42%，常规范围 540 至 680 px |
| picker | 搜索和选择 | 按 56% 宽度和 70% 高度分配选择区 |
| reading | 帮助和说明 | 限制行宽，正文滚动 |
| work | 版本对比和差异预览 | 优先给对比内容留空间，宽屏支持最大化和还原，手机利用可见窗口 |

以上尺寸都受实际可用空间约束。只展示列表时采用详情窗口，选择版本后才展开对比。未保存表单使用相同的退出检查处理 Esc、遮罩和关闭按钮。取消确认后焦点回到表单，确认关闭后回到原入口。

- 宽窄屏按应用窗口的可用宽度切换。窄屏使用底部快捷面板。主题在顶部合为一组，常用入口使用带图标的整行列表，点击区域高度至少为 44 vp 或 44 CSS px。「使用帮助」与「关于」单独成组，依次排列。退出登录独立置于底部。窗口较矮时，标题与关闭按钮保持可见，列表可滚动。弹窗居中，外缘留出系统安全区。宽屏设置在居中弹窗内使用左侧导航，默认选中首项，从具体功能进入时选中对应项。
- 窄屏短页按标题栏、内容和内边距确定高度，例如「关于」的版本和操作列表。阅读设置和使用帮助等长页使用有上限的正文滚动区，标题和操作留在视口内。鸿蒙窄屏设置弹窗宽度为可用窗口的 94%，上限 540 vp。高度上限为可用高度的 90% 且至多 640 vp。Web 与 Windows 的快捷弹窗上限为 540 CSS px，并根据可见视口保留外边距。Web 和 Windows 在窗口宽度达到 1024 CSS px 时使用双栏设置窗。宽度取窗口的 62%，限制在 840 至 920 px，侧栏 208 px，正文最多 600 px。高度取可见窗口的 63%，常规范围 520 至 620 px，短窗口优先保证上下各有 40 px 边距且占高不超过 74%。快捷面板打开的设置窗按内容定高，最大高度 640 px，并保留安全边距。独立帮助窗采用阅读宽度，宽度上限为 760。
- 同类弹窗沿用工作台的遮罩、圆角、标题栏和进出动效。设置窗内切换分区时保留窗口，窄屏子页用现有的层级切换动效。宽屏分区在同一个窗口内切换，窗口保持稳定。
- 从快捷面板打开的弹窗，在返回、关闭、按 Esc 或轻触遮罩后回到快捷面板。使用帮助从快捷面板或桌面帮助入口打开独立弹窗。设置内的诊断日志在原窗打开，页内返回回到「关于」，关闭弹窗回到最初打开它的入口。有未保存内容时沿用确认流程，确认后才返回入口。
- 登录页不提供「诊断日志」入口。登录失败时，只提示本次失败的原因和处理建议。登录后从「关于」进入「诊断日志」。读取、导出和清空前确认登录状态，退出登录或切换工作台时取消仍在等待的操作。


## Known Gaps

### Application Logo

- The launcher retains its layered icon. In-app logos share the same foreground asset through `AppLogo`, with a white backing in the light theme and the existing dark icon backing in the dark theme, plus a 1 vp `hairline` border. This small brand surface is an intentional exception to the cream canvas rule.
- Login, desktop menu bar, workspace entry and About use this bordered variant at their existing sizes; do not redraw the mark or substitute the legacy PNG.

- Copernicus and StyreneB are licensed Anthropic typefaces and not available as public web fonts. Substitutes (Tiempos Headline / Cormorant Garamond / EB Garamond for serif; Inter / Söhne for sans) are documented in the typography section.
- The Anthropic radial-spike-mark is a brand glyph rendered as inline SVG; it's not formalized as a system token here. Treat it as a logo asset.
- Animation and transition timings (chat message reveal, code block typewriter effect on the homepage, agentic-flow diagram animations) are not in scope.
- Form validation states beyond `{component.text-input-focused}` are not extracted — error / success states would need a sign-up or feedback flow to confirm.
- The actual Claude product surface (claude.ai chat interface) shares some tokens with the marketing site but adds many product-specific components (chat bubbles, message tools, file upload chips, conversation history sidebar) that are out of scope for this marketing-surface document.
- The "agent" / "computer use" demo cards on certain pages display animated Claude controlling a browser — the static screenshot doesn't fully capture the animation chrome.

## 工作台首次使用与空状态

新实例沿用日常工作台，不另设欢迎页、教学弹窗或营销插画。复用 `WorkspaceState`，图标来自现有线性图标库，颜色取主题变量。

- 侧栏／筛选／搜索列表：`compact`，16px 图标与 14px 中等字重文字同排，72px 最小高度、12px 内边距。空月份、日期、问答历史使用同一密度；“全部 0”等仍有筛选含义的行保留，不叠加重复提示。
- 模块正文：`module`，20px 图标、14px 标题、13px 说明，间距 8px；内容高度统一为 `clamp(340px, 48vh, 540px)`。桌面正文上方留 28px，窄屏使用原模块容器；不以整个长页面的中心定位空提示。
- 文案分别表达：尚无资料、已有资料但未选择、筛选无结果。标题说明状态，正文只补充用途或一个可行操作；不使用口号、训导语气和“日块”等实现词，不把加载失败、未配置模型当作无资料。
- 日志指向“今天”，随记指向“新建随记”，收藏说明目录星标，问答说明日志与回答的关联，统计说明保存后出现日期／数量／主题分布。正文中央不复制侧栏／工具栏已有按钮。
- 无资料时保留工作台导航与工具栏位置；保存、删除、备份当前日志、内容导出遵从真实可用性。模型可选，缺失配置在既有可折叠说明中解释，不用红色错误制造首次使用告警。
- AI 面板未选日期时使用同一紧凑状态和深色表面文字变量，保留材料整理能力；配置引导区分 Windows 启动页与服务器维护者。
- 当前模块的桌面顶栏和移动导航均有选中样式及 `aria-current`；沿用现有珊瑚色混合底色和边框，不另创视觉语义。

首次使用验收从空实例出发，覆盖五模块、侧栏、搜索及 AI 前置状态，并验证创建首篇记录后转入正常工作台；加载失败／重试与筛选无结果单列，不冒充空实例成功。

### Windows 本机启动页

启动页沿用工作台颜色、字体、圆角与品牌标记。最大内容宽度 1200px；宽屏并排呈现资料目录与运行面板，800px 以下纵排，模型配置和备份恢复收于下方折叠区。路径状态紧邻输入框，只有可新建的目录显示密码和新建操作，只有未打开的有效实例显示打开操作。运行状态只在运行面板展示一次；启动／停止使用同一按钮，未就绪时禁用，运行后切换为停止，停止后恢复启动。操作期间在原按钮显示进度；错误与配置／备份结果显示在对应区域，不在页面顶部重复播报。不另设停止或退出按钮；运行面板保留打开工作台的链接。
