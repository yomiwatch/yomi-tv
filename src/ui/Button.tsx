import type { JSX } from "solid-js";
import { FocusNode, useFocused } from "../nav/solid";
import "./Button.css";

export interface ButtonProps {
  /** Focus id of the button's leaf. */
  id: string;
  index: number;
  /** primary: white with dark text; secondary: translucent white. */
  variant?: "primary" | "secondary";
  /** Focus ring (white 5 px, 5 px offset). Off for the primary button in heroes. Default true. */
  ring?: boolean;
  /** Round icon button (72 px); give it a `label`. */
  round?: boolean;
  /** Accessible name, for a button without text. */
  label?: string;
  onOk?: () => void;
  onFocus?: () => void;
  children?: JSX.Element;
}

/** A focusable button: a focus-tree leaf that renders its focused state as a class. */
export function Button(props: ButtonProps): JSX.Element {
  return (
    <FocusNode id={props.id} kind="leaf" index={props.index} onOk={() => props.onOk?.()} onFocus={() => props.onFocus?.()}>
      <ButtonView {...props} />
    </FocusNode>
  );
}

function ButtonView(props: ButtonProps): JSX.Element {
  const focused = useFocused(props.id);
  return (
    <button
      type="button"
      tabIndex={-1}
      class={`btn btn--${props.variant ?? "primary"}`}
      classList={{ "btn--focused": focused(), "btn--ring": props.ring !== false, "btn--round": !!props.round }}
      aria-label={props.label}
      onClick={() => props.onOk?.()}
    >
      {props.children}
    </button>
  );
}
