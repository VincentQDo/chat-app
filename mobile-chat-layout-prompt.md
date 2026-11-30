# Mobile Chat Layout Fix Prompt

Fix the mobile Safari chat layout so the composer/input is visible on initial load and when focusing the textarea, without requiring the user to manually scroll.

Implement the chat page as a single viewport-height flex column, not a body-scrolling page and not a fixed-bottom composer.

Required layout pattern:

- Outer chat shell:
  - `display: flex`
  - `flex-direction: column`
  - `height: 100dvh`
  - `overflow: hidden`
  - `min-height: 0`
- Header:
  - `flex-shrink: 0`
- Messages pane:
  - `flex: 1 1 auto`
  - `min-height: 0`
  - `overflow-y: auto`
  - `-webkit-overflow-scrolling: touch`
  - `overscroll-behavior: contain`
- Composer/footer:
  - `flex-shrink: 0`
  - background matching the page
  - padding-bottom should include `env(safe-area-inset-bottom)`
  - do not use `position: fixed` unless absolutely necessary
- Textarea/input:
  - font size must be at least `16px` to prevent iOS Safari zoom on focus
  - line-height around `1.4`
  - min-height around `44px`
  - `resize: none`
  - max-height around `8rem`
  - `overflow-y: auto` when expanded
  - on mobile, start with one row / compact height

If `100dvh` alone is not enough on iOS Safari, add a `VisualViewport` fallback:

- On mount, set a CSS variable like `--chat-vh` to `${window.visualViewport.height}px`.
- Update it on `visualViewport` `resize` and `scroll`.
- Use `height: var(--chat-vh, 100dvh)` on the chat shell.
- Clean up listeners on destroy.

Also implement sticky-to-bottom behavior:

- Keep a `shouldStickToBottom` boolean based on whether the user is near the bottom of the messages pane.
- After messages change, if `shouldStickToBottom` is true, scroll the messages pane to `scrollHeight`.
- Do not scroll the document/body; scroll only the messages pane.

Avoid:

- Body/page scrolling for the chat route
- `height: 100vh` as the only viewport rule
- Inputs smaller than `16px` font size
- Fixed-position composer hidden behind Safari address bar / home indicator
- Missing `min-height: 0` on flex children

Svelte-friendly CSS skeleton:

```css
.chat-shell {
  height: var(--chat-vh, 100dvh);
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.chat-header {
  flex-shrink: 0;
}

.messages {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
}

.composer {
  flex-shrink: 0;
  padding: 0.75rem;
  padding-bottom: max(0.75rem, env(safe-area-inset-bottom));
  background: var(--background);
}

.composer textarea {
  width: 100%;
  font-size: 16px;
  line-height: 1.4;
  min-height: 44px;
  max-height: 8rem;
  resize: none;
  overflow-y: auto;
}
```

Svelte action/lifecycle sketch for the `VisualViewport` fallback:

```svelte
<script lang="ts">
  import { onMount } from "svelte";

  onMount(() => {
    const setViewportHeight = () => {
      const height = window.visualViewport?.height ?? window.innerHeight;
      document.documentElement.style.setProperty("--chat-vh", `${height}px`);
    };

    setViewportHeight();

    window.visualViewport?.addEventListener("resize", setViewportHeight);
    window.visualViewport?.addEventListener("scroll", setViewportHeight);
    window.addEventListener("resize", setViewportHeight);

    return () => {
      window.visualViewport?.removeEventListener("resize", setViewportHeight);
      window.visualViewport?.removeEventListener("scroll", setViewportHeight);
      window.removeEventListener("resize", setViewportHeight);
    };
  });
</script>
```

The most important fixes are:

1. Use `100dvh` or a `VisualViewport` CSS variable for the chat shell height.
2. Make the messages pane the only scroll container with `flex: 1` and `min-height: 0`.
3. Keep the composer in normal flex flow with `flex-shrink: 0`.
4. Set the textarea/input font size to at least `16px` so iPhone Safari does not zoom into it on focus.
