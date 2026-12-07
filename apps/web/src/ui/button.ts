/** Button styles, the same classes the React `buttonVariants` produced. */

const BASE =
  "relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border text-sm font-medium outline-none transition-[background-color,color,scale,opacity] duration-150 select-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 pointer-coarse:after:absolute pointer-coarse:after:min-h-11 pointer-coarse:after:min-w-11"

const VARIANT = {
  primary: "border-transparent bg-foreground text-background hover:opacity-90",
  brand: "border-transparent bg-brand font-semibold text-brand-ink hover:opacity-90",
  outline: "border-input bg-transparent text-foreground hover:bg-accent",
  ghost:
    "border-transparent text-muted-foreground hover:bg-accent hover:text-foreground data-[popup-open]:bg-accent data-[popup-open]:text-foreground",
  destructive: "border-transparent bg-destructive/15 text-destructive hover:bg-destructive/25",
} as const

const SIZE = {
  default: "h-9 px-3",
  sm: "h-8 px-2.5 text-[13px]",
  icon: "size-9",
  "icon-sm": "size-8",
  "icon-lg": "size-11 rounded-full [&_svg:not([class*='size-'])]:size-5",
} as const

/** Optical 2px reduction on the icon side, for text buttons with a leading or trailing icon. */
const ICON_SIDE = {
  default: { left: "h-9 pl-2.5 pr-3", right: "h-9 pl-3 pr-2.5" },
  sm: { left: "h-8 pl-2 pr-2.5 text-[13px]", right: "h-8 pl-2.5 pr-2 text-[13px]" },
} as const

export const buttonClass = (
  options: {
    variant?: keyof typeof VARIANT
    size?: keyof typeof SIZE
    iconSide?: "left" | "right"
  } = {},
  ...extra: ReadonlyArray<string | false | undefined>
): string => {
  const size = options.size ?? "default"
  const sizeClass =
    options.iconSide !== undefined && (size === "default" || size === "sm")
      ? ICON_SIDE[size][options.iconSide]
      : SIZE[size]
  return [BASE, VARIANT[options.variant ?? "ghost"], sizeClass, ...extra].filter(Boolean).join(" ")
}

/** Elevation card: transparent border plus a shadow ring, as better-ui draws it. */
export const cardClass = (...extra: ReadonlyArray<string | false | null | undefined>): string =>
  cx(
    "rounded-2xl border border-transparent bg-surface shadow-[var(--shadow-border)] transition-[box-shadow,background-color] duration-150",
    ...extra,
  )

/** Joins class names, skipping false and empty values. */
export const cx = (...names: ReadonlyArray<string | false | null | undefined>): string =>
  names.filter(Boolean).join(" ")
