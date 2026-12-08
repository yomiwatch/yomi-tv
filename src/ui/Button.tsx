import type { JSX } from "solid-js";
import { FocusNode, useFocused } from "../nav/solid";
import "./Button.css";

export interface ButtonProps {
  /** Focus id of the button's leaf. */
  id: string;
  index: number;
  /** Icon button: square, as tall as a text button; give it a `label`. */
  icon?: boolean;
  /** Accessible name, for a button without text. */
  label?: string;
  onOk?: () => void;
  onFocus?: () => void;
  children?: JSX.Element;
}

/** A focusable button: a focus-tree leaf that renders its focused state as a class (white fill, see Button.css). */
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
      class="btn"
      classList={{ "btn--focused": focused(), "btn--icon": !!props.icon }}
      aria-label={props.label}
      onClick={() => props.onOk?.()}
    >
      {props.children}
    </button>
  );
}
