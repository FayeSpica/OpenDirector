class InputFrames extends AudioWorkletProcessor {
  frame = new Int16Array(960);
  offset = 0;
  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    for (const sample of channel) {
      this.frame[this.offset++] = Math.round(
        Math.max(-1, Math.min(1, sample)) * 32767,
      );
      if (this.offset === this.frame.length) {
        this.port.postMessage(this.frame);
        this.offset = 0;
      }
    }
    return true;
  }
}
registerProcessor("od-input", InputFrames);
