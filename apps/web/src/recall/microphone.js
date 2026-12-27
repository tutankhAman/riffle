// AudioWorklet runs off the main thread and hands off 40ms of mono PCM at a time.
class Microphone extends AudioWorkletProcessor {
	buffer = new Int16Array(640);
	offset = 0;
	process(inputs) {
		const samples = inputs[0]?.[0];
		if (!samples) return true;
		for (const value of samples) {
			this.buffer[this.offset++] = Math.max(
				-32768,
				Math.min(32767, Math.round(value * 32768)),
			);
			if (this.offset === this.buffer.length) {
				this.port.postMessage(this.buffer.buffer, [this.buffer.buffer]);
				this.buffer = new Int16Array(640);
				this.offset = 0;
			}
		}
		return true;
	}
}
registerProcessor("reading-microphone", Microphone);
