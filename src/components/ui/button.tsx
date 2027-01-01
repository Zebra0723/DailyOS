import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold transition-all duration-200 ease-out-expo active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 disabled:shadow-none disabled:hover:translate-y-0 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        // The signature button: violet→blue gradient, glossy inset edge, a glow
        // that blooms on hover, a lift, and a shine that sweeps across.
        default:
          "btn-sheen bg-gradient-primary text-white shadow-glow ring-1 ring-inset ring-white/20 hover:-translate-y-0.5 hover:shadow-glow-lg",
        gradient:
          "btn-sheen bg-gradient-primary text-white shadow-glow ring-1 ring-inset ring-white/20 hover:-translate-y-0.5 hover:shadow-glow-lg",
        destructive:
          "btn-sheen bg-destructive text-destructive-foreground shadow-glow-destructive ring-1 ring-inset ring-white/20 hover:-translate-y-0.5 hover:shadow-glow-destructive-lg",
        outline:
          "border border-input bg-card/70 backdrop-blur-sm hover:border-primary/45 hover:bg-accent hover:text-accent-foreground hover:-translate-y-0.5 hover:shadow-card",
        secondary:
          "bg-secondary text-secondary-foreground ring-1 ring-inset ring-border/60 hover:bg-secondary/70 hover:-translate-y-0.5",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 rounded-lg px-3.5 text-xs",
        lg: "h-12 rounded-xl px-6 text-base",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  /** Show a spinner and disable the button — instant "it's working" feedback. */
  loading?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, loading, disabled, children, asChild, ...props }, ref) => {
    const classes = cn(buttonVariants({ variant, size, className }));

    // asChild: render the child element (e.g. a <Link>) styled as a button,
    // instead of a <button> wrapping it — so the whole control is the link and
    // actually navigates.
    if (asChild && React.isValidElement(children)) {
      const child = children as React.ReactElement;
      return React.cloneElement(child, {
        className: cn(classes, child.props.className),
        ref,
        ...props,
      });
    }

    return (
      <button
        className={classes}
        ref={ref}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        {...props}
      >
        {loading && <Loader2 className="animate-spin" />}
        {children}
      </button>
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
