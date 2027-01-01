import { useLayoutEffect, useRef, useState } from "react";

/**
 * Which way the docked details are sliding, from the render that toggles them until their
 * transition ends. Switching threads or losing the dock never slides. Without panel animations
 * there is no transition to wait for, so it ends before paint.
 */
export function useDetailsSlide<T extends HTMLElement>(input: {
  readonly threadKey: string | null;
  readonly open: boolean;
  /** Whether the details fit beside the chat. */
  readonly docked: boolean;
}) {
  const { threadKey, open, docked } = input;
  const ref = useRef<T | null>(null);
  const [state, setState] = useState({
    threadKey,
    open,
    slide: null as "opening" | "closing" | null,
  });
  if (state.threadKey !== threadKey || state.open !== open || (!docked && state.slide !== null)) {
    const toggled = state.threadKey === threadKey && state.open !== open;
    setState({
      threadKey,
      open,
      slide: toggled && docked ? (open ? "opening" : "closing") : null,
    });
  }
  const { slide } = state;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- waits for the element's own CSS transitions, which only the DOM knows
  useLayoutEffect(() => {
    if (slide === null) return;
    let current = true;
    const finish = () => {
      if (current) setState((state) => ({ ...state, slide: null }));
    };
    const transitions = ref.current?.getAnimations() ?? [];
    if (transitions.length === 0) finish();
    else void Promise.allSettled(transitions.map(({ finished }) => finished)).then(finish);
    return () => {
      current = false;
    };
  }, [slide]);
  return { ref, slide };
}
