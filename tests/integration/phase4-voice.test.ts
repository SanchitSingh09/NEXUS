import { getAudioLimits, validateUploadedFile } from "@/lib/submissions/types";

describe("Phase 4 Voice & Audio Validation", () => {
  it("exposes centralized audio limits", () => {
    const limits = getAudioLimits();
    expect(limits.maxAudioSeconds).toBeGreaterThanOrEqual(60);
    expect(limits.maxAudioAttachments).toBeGreaterThanOrEqual(1);
    expect(limits.maxFileBytes).toBeGreaterThanOrEqual(1024 * 1024);
  });

  it("accepts valid WAV, MP3, OGG, WEBM, M4A, FLAC, AAC, and AIFF signatures", () => {
    const wav = Buffer.from("RIFF\x24\x00\x00\x00WAVEfmt ");
    expect(validateUploadedFile(wav, "audio/wav", "voice.wav", "voice").ok).toBe(true);
    expect(validateUploadedFile(wav, "audio/x-wav", "voice.wav", "voice").ok).toBe(true);

    const mp3 = Buffer.concat([Buffer.from("ID3"), Buffer.from([0x03, 0x00])]);
    expect(validateUploadedFile(mp3, "audio/mpeg", "note.mp3", "voice").ok).toBe(true);
    expect(validateUploadedFile(mp3, "audio/mp3", "note.mp3", "voice").ok).toBe(true);

    const ogg = Buffer.from("OggS\x00\x02");
    expect(validateUploadedFile(ogg, "audio/ogg", "note.ogg", "voice").ok).toBe(true);

    const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42]);
    expect(validateUploadedFile(webm, "audio/webm;codecs=opus", "rec.webm", "voice").ok).toBe(true);

    const m4a = Buffer.from("\x00\x00\x00\x20ftypM4A ");
    expect(validateUploadedFile(m4a, "audio/x-m4a", "note.m4a", "voice").ok).toBe(true);

    const flac = Buffer.from("fLaC\x00\x00");
    expect(validateUploadedFile(flac, "audio/flac", "note.flac", "voice").ok).toBe(true);

    const aac = Buffer.from([0xff, 0xf1, 0x50, 0x80]);
    expect(validateUploadedFile(aac, "audio/aac", "note.aac", "voice").ok).toBe(true);

    const aiff = Buffer.from("FORM\x00\x00\x00\x10AIFF");
    expect(validateUploadedFile(aiff, "audio/aiff", "note.aiff", "voice").ok).toBe(true);
  });

  it("rejects mismatched audio signatures and empty files", () => {
    const fakeWav = Buffer.from("NOT_A_WAV_FILE");
    expect(validateUploadedFile(fakeWav, "audio/wav", "fake.wav", "voice").ok).toBe(false);
    expect(validateUploadedFile(Buffer.alloc(0), "audio/wav", "empty.wav", "voice").ok).toBe(false);
  });
});
