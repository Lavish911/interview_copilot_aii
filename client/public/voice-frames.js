// Batch mono audio into 100 ms frames. Output channels stay silent.
class VoiceFrames extends AudioWorkletProcessor {
    constructor() {
        super();
        this.frame = new Int16Array(1600);
        this.index = 0;
    }
    process([channels]) {
        if (channels.length) for (let i = 0; i < channels[0].length; i++) {
            const sample = channels.reduce((sum, channel) => sum + channel[i], 0) / channels.length;
            this.frame[this.index++] = Math.max(-1, Math.min(1, sample)) * 32767;
            if (this.index === this.frame.length) {
                this.port.postMessage(this.frame);
                this.index = 0;
            }
        }
        return true;
    }
}
registerProcessor('voice-frames', VoiceFrames);
