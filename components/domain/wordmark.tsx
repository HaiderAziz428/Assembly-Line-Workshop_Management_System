import Image from "next/image";

import { WORKSHOP_NAME, WORKSHOP_TAGLINE } from "@/lib/navigation";
import { cn } from "@/lib/utils";

/**
 * The workshop's existing mark and wordmark, as printed on the standee:
 * gear-and-wrench, "ASSEMBLY LINE" in Anton, and the letterspaced eyebrow.
 *
 * The mark is the one place gold appears that is not an action — it is
 * identity, not an affordance.
 */
export function Wordmark({
  size = "md",
  className,
}: {
  size?: "sm" | "md";
  className?: string;
}) {
  const sm = size === "sm";

  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <Image
        src="/logo-mark.webp"
        alt=""
        width={120}
        height={112}
        priority
        className={cn("w-auto shrink-0", sm ? "h-5" : "h-7")}
      />
      <span className="min-w-0">
        <span
          className={cn(
            "block font-display leading-none tracking-wide",
            sm ? "text-base" : "text-xl",
          )}
        >
          {WORKSHOP_NAME.toUpperCase()}
        </span>
        <span
          className={cn(
            "mt-1 block font-condensed font-medium uppercase leading-none opacity-55",
            sm ? "text-[9px] tracking-[0.2em]" : "text-[10px] tracking-[0.22em]",
          )}
        >
          {WORKSHOP_TAGLINE}
        </span>
      </span>
    </span>
  );
}
