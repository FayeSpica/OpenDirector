export function voiceDemo() {
  return (
    import.meta.env.DEV && import.meta.env.OD_VOICE &&
    new URLSearchParams(window.location.search).get("setup") === "voice"
  );
}
